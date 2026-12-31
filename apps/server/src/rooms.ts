import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { BreakerGameView, BreakerInput, BreakerInputReply, CommandReply, CreateRoom, EnterReply, Failure, JoinRoom, RoomCommand, RoomView, SnapshotReply, TokenId } from '@deshi/game';
import { BREAKER_FRAME_MS, DEFAULT_BREAKER_SETTINGS, GAME_CONFIG, STARTING_CASH, TOKENS } from '@deshi/game';
import { z } from 'zod';
import { applyAction, applyTradeAction, chooseBotAction, chooseBotTradeAction, createGame, gameView, RuleError, type GameState } from './game';
import { roomCommandSchema, type PrivateSeat, type RoomDocument } from './schema';
import { StorageConflict, type RoomStore } from './store';
import { breakerGameView, controlBreaker, createBreakerGame, resignBreaker, stepBreaker } from './games/breaker/engine';
import { applyUnoAction, chooseUnoBotAction, createUnoGame, unoGameView } from './games/uno/engine';

export type Credentials = { resumeToken: string; connectionId: string };
export type RoomEvent = { event: 'room:updated'; data: { revision: number } }
  | { event: 'room:closed'; data: { reason: 'expired' | 'replaced' | 'left' } }
  | { event: 'breaker:frame'; data: BreakerGameView };
export interface RoomPublisher { publish(channels: string[], message: RoomEvent): Promise<void> }
type Session = { room: RoomDocument; seat: PrivateSeat };
type Lease = { code: string; connectionId: string; expires: number; breaker?: { gameId: string; seq: number } };
type BreakerClock = {
  timer: ReturnType<typeof setInterval>;
  lastStep: number;
  lastSave: number;
  busy: boolean;
  publishing: number;
  waitingPaddle?: number;
};
const CHECKPOINT_MS = 2000;
const COLORS = ['#de714a', '#458e9a', '#8c75b7', '#5a966d', '#c29336', '#c5648b'];
const BOT_NAMES = ['Shapla', 'Bengal Bot', 'Meghna', 'Padma', 'Jamuna'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const channel = (seat: PrivateSeat) => `private-seat-${seat.id}-${seat.connectionId}`;
const roomCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

class SessionError extends Error {
  constructor(readonly code: 'INVALID_SESSION' | 'SESSION_REPLACED') {
    super(code === 'INVALID_SESSION' ? 'This saved seat is no longer available.' : 'This seat was opened in another connection.');
  }
}

export class RoomService {
  private readonly rooms = new Map<string, RoomDocument>();
  private readonly queues = new Map<string, Promise<void>>();
  private readonly leases = new Map<string, Lease>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly automationFailures = new Map<string, number>();
  private readonly breakerClocks = new Map<string, BreakerClock>();
  private readonly breakerWrites = new Map<string, Promise<void>>();
  private readonly leaseTimer: ReturnType<typeof setInterval>;
  private closing = false;

  constructor(readonly store: RoomStore, private readonly publisher: RoomPublisher, private readonly botDelay = 900, private readonly leaseDuration = 35_000, private readonly turnTimeoutMs = GAME_CONFIG.turnTimeoutMs) {
    this.leaseTimer = setInterval(() => { void this.expireLeases(); }, Math.min(1000, leaseDuration));
    this.leaseTimer.unref();
  }

  private failure(error: unknown, session?: Session): Failure {
    const view = session ? this.view(session.room, session.seat.id) : undefined;
    if (error instanceof SessionError) return { ok: false, code: error.code, message: error.message };
    if (error instanceof RuleError) return { ok: false, code: 'RULE', message: error.message, ...(view ? { view } : {}) };
    if (error instanceof StorageConflict) return { ok: false, code: 'CONFLICT', message: error.message, ...(view ? { view } : {}) };
    console.error(JSON.stringify({ event: 'room_operation_failed', error: error instanceof Error ? error.name : 'UnknownError', code: session?.room._id }));
    return { ok: false, code: 'STORAGE_UNAVAILABLE', message: 'The game could not be saved. Your last saved state is safe. Try again.', ...(view ? { view } : {}) };
  }

  private async queued<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const result = (this.queues.get(key) ?? Promise.resolve()).then(operation);
    const settled = result.then(() => undefined, () => undefined);
    this.queues.set(key, settled);
    try { return await result; }
    finally { if (this.queues.get(key) === settled) this.queues.delete(key); }
  }

  private async room(code: string, reload = false): Promise<RoomDocument> {
    const cached = this.rooms.get(code);
    if (cached && !reload) return cached;
    const saved = await this.store.get(code);
    if (!saved || saved.seats.length === 0) throw new RuleError('That room does not exist. Check the invite code.');
    this.rooms.set(code, saved);
    if (this.refreshTurnTimer(saved)) {
      const initialized = await this.commit(saved, saved.revision);
      await this.broadcast(initialized);
      this.schedule(initialized);
      return initialized;
    }
    return saved;
  }

  private active(seat: PrivateSeat): boolean {
    const lease = this.leases.get(seat.id);
    return !seat.left && (seat.kind === 'bot' || (lease?.connectionId === seat.connectionId && lease.expires > Date.now()));
  }

  private async touch(room: RoomDocument, seat: PrivateSeat): Promise<void> {
    const wasActive = this.active(seat);
    if (!seat.connectionId) throw new SessionError('SESSION_REPLACED');
    const lease = this.leases.get(seat.id);
    const expires = Date.now() + this.leaseDuration;
    if (lease?.connectionId === seat.connectionId) lease.expires = expires;
    else this.leases.set(seat.id, { code: room._id, connectionId: seat.connectionId, expires });
    if (!wasActive) await this.broadcast(room);
    this.schedule(room);
  }

  private authenticatedSeat(room: RoomDocument, hash: string, connectionId: string): PrivateSeat {
    const seat = room.seats.find(candidate => candidate.resumeHash === hash && !candidate.left);
    if (!seat) throw new SessionError('INVALID_SESSION');
    if (!connectionId || seat.connectionId !== connectionId) throw new SessionError('SESSION_REPLACED');
    return seat;
  }

  private async withSeat<T>(credentials: Credentials, operation: (session: Session) => Promise<T>): Promise<T | Failure> {
    let session: Session | undefined;
    try {
      if (!/^[A-Za-z0-9_-]{43}$/.test(credentials.resumeToken)) throw new SessionError('INVALID_SESSION');
      const hash = hashToken(credentials.resumeToken);
      const found = await this.store.findSession(hash);
      if (!found) throw new SessionError('INVALID_SESSION');
      return await this.queued(found._id, async () => {
        const room = await this.room(found._id);
        const seat = this.authenticatedSeat(room, hash, credentials.connectionId);
        session = { room, seat };
        return operation(session);
      });
    } catch (error) {
      if (session) session = { ...session, room: this.rooms.get(session.room._id) ?? session.room };
      return this.failure(error, session);
    }
  }

  private newSeat(room: RoomDocument, input: { name: string; token: TokenId; kind: 'human' | 'bot'; resumeHash: string | null; ready: boolean; entryRequestId?: string; entryKind?: 'create' | 'join' }): PrivateSeat {
    if (room.gameType === 'breaker' && room.seats.length >= 3) throw new RuleError('This room already has three players.');
    if (room.seats.length >= 6) throw new RuleError('This room already has six players.');
    if (room.seats.some(seat => seat.token === input.token)) throw new RuleError('That token is taken. Choose another token.');
    const color = COLORS.find(candidate => !room.seats.some(seat => seat.color === candidate)) ?? '#de714a';
    return { id: randomUUID(), name: input.name, token: input.token, kind: input.kind, ready: input.ready, color, resumeHash: input.resumeHash, left: false, connectionId: input.kind === 'human' ? randomUUID() : null, entryRequestId: input.entryRequestId ?? null, entryKind: input.entryKind ?? null };
  }

  private addBot(room: RoomDocument): void {
    if (room.gameType === 'breaker') throw new RuleError('Brick Breaker is for human players only.');
    const token = TOKENS.find(candidate => !room.seats.some(seat => seat.token === candidate.id));
    if (!token) throw new RuleError('This room already has six players.');
    const name = BOT_NAMES.find(candidate => !room.seats.some(seat => seat.name === candidate)) ?? 'Bot';
    room.seats.push(this.newSeat(room, { name, token: token.id, kind: 'bot', resumeHash: null, ready: true }));
  }

  private async entered(room: RoomDocument, seat: PrivateSeat, resumeToken: string): Promise<EnterReply> {
    if (!seat.connectionId) throw new SessionError('SESSION_REPLACED');
    await this.touch(room, seat);
    await this.broadcast(room);
    return { ok: true, playerId: seat.id, resumeToken, connectionId: seat.connectionId, channel: channel(seat), view: this.view(room, seat.id) };
  }

  private async recoverEntry(input: CreateRoom | JoinRoom, kind: 'create' | 'join'): Promise<EnterReply | null> {
    const found = await this.store.findSession(hashToken(input.resumeToken));
    if (!found) return null;
    return this.queued(found._id, async () => {
      // A running board may have advanced since the last durable checkpoint.
      const room = await this.room(found._id, found.gameType !== 'breaker');
      const seat = room.seats.find(candidate => candidate.resumeHash === hashToken(input.resumeToken) && !candidate.left);
      if (!seat || seat.entryRequestId !== input.requestId || seat.entryKind !== kind || ('code' in input && room._id !== input.code)) throw new RuleError('This entry credential already belongs to another request.');
      if (input.gameType !== undefined && input.gameType !== room.gameType) throw new RuleError('That invite code belongs to a different game.');
      return this.entered(room, seat, input.resumeToken);
    });
  }

  async create(input: CreateRoom): Promise<EnterReply> {
    try {
      return await this.queued(`entry:${hashToken(input.resumeToken)}`, async () => {
        const recovered = await this.recoverEntry(input, 'create');
        if (recovered) return recovered;
        const now = Date.now();
        const room: RoomDocument = { _id: roomCode(), kind: input.kind, gameType: input.gameType ?? 'tycoon', revision: 0, hostId: '', startingCash: input.startingCash ?? STARTING_CASH, seats: [], game: null, unoGame: null, turnTimer: null, requests: [], createdAt: now, updatedAt: now, writeId: '' };
        if (room.gameType === 'uno') room.unoStackDrawTwo = input.unoStackDrawTwo ?? false;
        if (room.gameType === 'breaker') {
          if (input.botCount !== undefined) throw new RuleError('Brick Breaker is for human players only.');
          room.breakerSettings = structuredClone(input.breakerSettings ?? DEFAULT_BREAKER_SETTINGS);
          room.breakerGame = null;
        }
        const host = this.newSeat(room, { ...input, kind: 'human', resumeHash: hashToken(input.resumeToken), ready: true, entryRequestId: input.requestId, entryKind: 'create' });
        room.seats.push(host);
        room.hostId = host.id;
        if (input.kind === 'practice') {
          if (room.gameType !== 'breaker') {
            for (let index = 0; index < (input.botCount ?? 3); index += 1) this.addBot(room);
          }
          this.startGame(room);
        }
        const saved = await this.commit(room, null);
        return this.entered(saved, host, input.resumeToken);
      });
    } catch (error) { return this.failure(error); }
  }

  async join(input: JoinRoom): Promise<EnterReply> {
    try {
      return await this.queued(`entry:${hashToken(input.resumeToken)}`, async () => {
        const recovered = await this.recoverEntry(input, 'join');
        if (recovered) return recovered;
        return this.queued(input.code, async () => {
          const current = await this.room(input.code);
          if (input.gameType !== undefined && input.gameType !== current.gameType) throw new RuleError('That invite code belongs to a different game.');
          if (current.kind !== 'friends') throw new RuleError('Practice games are private. Create a friends room to invite someone.');
          if (current.game || current.unoGame || current.breakerGame) throw new RuleError('This game has already started. You can only rejoin with your saved seat.');
          const token = current.seats.some(seat => seat.token === input.token)
            ? TOKENS.find(candidate => !current.seats.some(seat => seat.token === candidate.id))?.id
            : input.token;
          if (!token) throw new RuleError('This room already has six players.');
          const next = structuredClone(current);
          const seat = this.newSeat(next, { ...input, token, kind: 'human', resumeHash: hashToken(input.resumeToken), ready: false, entryRequestId: input.requestId, entryKind: 'join' });
          next.seats.push(seat);
          if (!next.seats.some(candidate => candidate.id === next.hostId && candidate.kind === 'human')) next.hostId = seat.id;
          const saved = await this.commit(next, current.revision);
          return this.entered(saved, seat, input.resumeToken);
        });
      });
    } catch (error) { return this.failure(error); }
  }

  async resume(resumeToken: string): Promise<EnterReply> {
    try {
      return await this.queued(`entry:${hashToken(resumeToken)}`, async () => {
        const hash = hashToken(resumeToken);
        const found = await this.store.findSession(hash);
        if (!found) throw new SessionError('INVALID_SESSION');
        return this.queued(found._id, async () => {
          const current = await this.room(found._id);
          const seat = current.seats.find(candidate => candidate.resumeHash === hash && !candidate.left);
          if (!seat) throw new SessionError('INVALID_SESSION');
          const oldChannel = seat.connectionId ? channel(seat) : null;
          const next = structuredClone(current);
          const replacement = next.seats.find(candidate => candidate.id === seat.id);
          if (!replacement) throw new SessionError('INVALID_SESSION');
          replacement.connectionId = randomUUID();
          const saved = await this.commit(next, current.revision);
          this.leases.delete(seat.id);
          if (oldChannel) await this.publish([oldChannel], { event: 'room:closed', data: { reason: 'replaced' } });
          return this.entered(saved, replacement, resumeToken);
        });
      });
    } catch (error) { return this.failure(error); }
  }

  async snapshot(credentials: Credentials, heartbeat = false): Promise<SnapshotReply> {
    return this.withSeat(credentials, async ({ room, seat }) => {
      if (heartbeat) await this.touch(room, seat);
      return { ok: true, playerId: seat.id, view: this.view(room, seat.id), channel: channel(seat) };
    });
  }

  async authorize(credentials: Credentials): Promise<Failure | { ok: true; channel: string }> {
    return this.withSeat(credentials, async ({ seat }) => ({ ok: true, channel: channel(seat) }));
  }

  async breakerInput(credentials: Credentials, input: BreakerInput): Promise<BreakerInputReply> {
    try {
      if (!/^[A-Za-z0-9_-]{43}$/.test(credentials.resumeToken)) throw new SessionError('INVALID_SESSION');
      const hash = hashToken(credentials.resumeToken);
      return await this.queued<BreakerInputReply>(input.code, async () => {
        // A heartbeat restores the cached room and lease after a server restart.
        const room = this.rooms.get(input.code);
        const seat = room && this.authenticatedSeat(room, hash, credentials.connectionId);
        const lease = seat && this.leases.get(seat.id);
        if (!room || !seat || !lease || !this.active(seat)) {
          return { ok: false, code: 'INACTIVE_SEAT', message: 'Reconnect to the room to move the paddle.' };
        }
        const game = room.breakerGame;
        if (!game || game.id !== input.gameId) throw new RuleError('This round is no longer active.');
        if (lease.breaker?.gameId === game.id && lease.breaker.seq >= input.seq) return { ok: true };
        controlBreaker(game, seat.id, input.x, input.launch, input.seenTick);
        lease.breaker = { gameId: game.id, seq: input.seq };
        lease.expires = Date.now() + this.leaseDuration;
        return { ok: true };
      });
    } catch (error) { return this.failure(error); }
  }

  async command(credentials: Credentials, input: z.infer<typeof roomCommandSchema>): Promise<CommandReply> {
    return this.withSeat(credentials, async ({ room, seat }) => {
      let current: RoomDocument;
      try { current = await this.expireTurn(room); }
      catch (error) { this.retryAutomation(room._id, error); throw error; }
      const previous = current.requests.find(request => request.playerId === seat.id && request.requestId === input.requestId && request.kind === 'command');
      if (previous) return { ok: true, revision: previous.revision, view: this.view(current, seat.id) };
      if (current.revision !== input.expectedRevision) return { ok: false, code: 'STALE_REVISION', message: 'The room changed. Your game has been refreshed. Try that action again.', view: this.view(current, seat.id) };
      const next = structuredClone(current);
      const actor = next.seats.find(candidate => candidate.id === seat.id);
      if (!actor) throw new SessionError('INVALID_SESSION');
      this.applyCommand(next, actor, input.command);
      this.refreshTurnTimer(next, current.turnTimer?.playerId === actor.id);
      next.requests.push({ playerId: actor.id, requestId: input.requestId, revision: current.revision + 1, kind: 'command' });
      next.requests = next.requests.slice(-512);
      const saved = await this.commit(next, current.revision);
      if (input.command.type === 'leave') {
        this.leases.delete(actor.id);
        await this.publish([channel(seat)], { event: 'room:closed', data: { reason: 'left' } });
      }
      await this.broadcast(saved);
      this.schedule(saved);
      return { ok: true, revision: saved.revision, view: this.view(saved, seat.id) };
    });
  }

  private applyCommand(room: RoomDocument, actor: PrivateSeat, command: RoomCommand): void {
    if (command.type === 'leave') {
      if (room.game || room.unoGame || room.breakerGame) {
        if (room.breakerGame?.status === 'playing') resignBreaker(room.breakerGame, actor.id);
        if (room.game?.status === 'playing' && room.game.players.find(player => player.id === actor.id)?.status === 'active') room.game = applyAction(room.game, actor.id, { type: 'resign' });
        if (room.unoGame?.status === 'playing' && room.unoGame.players.find(player => player.id === actor.id)?.status === 'active') room.unoGame = applyUnoAction(room.unoGame, actor.id, { type: 'resign' });
        actor.left = true;
        actor.resumeHash = null;
      } else room.seats = room.seats.filter(seat => seat.id !== actor.id);
      if (room.hostId === actor.id) room.hostId = room.seats.find(seat => seat.kind === 'human' && !seat.left)?.id ?? room.seats[0]?.id ?? '';
      return;
    }
    if (command.type === 'play') {
      if (room.gameType !== 'tycoon') throw new RuleError('This action is only available in Deshi Tycoon.');
      if (!room.game) throw new RuleError('The host has not started the game yet.');
      room.game = applyAction(room.game, actor.id, command.action);
      return;
    }
    if (command.type === 'trade') {
      if (room.gameType !== 'tycoon') throw new RuleError('Trading is only available in Deshi Tycoon.');
      if (!room.game) throw new RuleError('The host has not started the game yet.');
      room.game = applyTradeAction(room.game, actor.id, command.action);
      return;
    }
    if (command.type === 'uno') {
      if (room.gameType !== 'uno') throw new RuleError('This action is only available in UNO.');
      if (!room.unoGame) throw new RuleError('The host has not started the game yet.');
      room.unoGame = applyUnoAction(room.unoGame, actor.id, command.action);
      return;
    }
    if (command.type === 'breakerPause') {
      if (room.breakerGame?.status !== 'playing' || room.seats.length !== 1) throw new RuleError('Only a solo Brick Breaker game can be paused.');
      room.breakerGame.paused = command.paused;
      return;
    }
    if (command.type === 'rematch') {
      if (actor.id !== room.hostId) throw new RuleError('Only the host can manage this room.');
      if (room.gameType === 'breaker') {
        if (room.breakerGame?.status !== 'finished') throw new RuleError('Finish the round before starting a rematch.');
        if (room.kind === 'practice') { this.startGame(room); return; }
        room.breakerGame = null;
      } else {
        if (room.gameType !== 'uno' || room.unoGame?.status !== 'finished') throw new RuleError('Finish the UNO game before starting a rematch.');
        room.unoGame = null;
      }
      room.seats = room.seats.filter(seat => !seat.left);
      for (const seat of room.seats) seat.ready = seat.kind === 'bot' || seat.id === room.hostId;
      return;
    }
    if (room.game || room.unoGame || room.breakerGame) throw new RuleError('The lobby is closed because the game has started.');
    if (command.type === 'ready') { actor.ready = command.ready; return; }
    if (actor.id !== room.hostId) throw new RuleError('Only the host can manage this room.');
    switch (command.type) {
      case 'setUnoStackDrawTwo':
        if (room.gameType !== 'uno') throw new RuleError('Only UNO supports +2 stacking.');
        room.unoStackDrawTwo = command.enabled;
        break;
      case 'setStartingCash':
        if (room.gameType !== 'tycoon') throw new RuleError('Starting cash is only available in Deshi Tycoon.');
        room.startingCash = command.startingCash;
        break;
      case 'addBot': this.addBot(room); break;
      case 'removeBot': {
        const target = room.seats.find(seat => seat.id === command.playerId && seat.kind === 'bot');
        if (!target) throw new RuleError('That bot is not in this room.');
        room.seats = room.seats.filter(seat => seat.id !== target.id);
        break;
      }
      case 'start':
        if (room.gameType !== 'breaker' && room.seats.length < 2) throw new RuleError('Invite a friend or add a bot first.');
        if (room.seats.some(seat => seat.kind === 'human' && (!seat.ready || !this.active(seat)))) throw new RuleError('Every human player must be connected and ready.');
        this.startGame(room);
        break;
    }
  }

  private startGame(room: RoomDocument): void {
    const seed = randomInt(1, 0x100000000);
    if (room.gameType === 'breaker') room.breakerGame = createBreakerGame(room.seats, room.breakerSettings ?? DEFAULT_BREAKER_SETTINGS, seed);
    else if (room.gameType === 'uno') room.unoGame = createUnoGame({ players: room.seats, seed, stackDrawTwo: room.unoStackDrawTwo });
    else room.game = createGame({ players: room.seats, seed, startingCash: room.startingCash });
  }

  async disconnect(credentials: Credentials): Promise<SnapshotReply> {
    return this.withSeat(credentials, async ({ room, seat }) => {
      this.leases.delete(seat.id);
      await this.presenceChanged(room);
      return { ok: true, playerId: seat.id, view: this.view(room, seat.id), channel: channel(seat) };
    });
  }

  private async presenceChanged(room: RoomDocument): Promise<void> {
    this.schedule(room);
    if (room.breakerGame?.status === 'playing' && !room.breakerGame.paused && !this.breakerClocks.has(room._id)) {
      await this.checkpointBreaker(room);
    }
    await this.broadcast(room);
  }

  private async commit(next: RoomDocument, previousRevision: number | null): Promise<RoomDocument> {
    this.refreshTurnTimer(next);
    next.revision = (previousRevision ?? 0) + 1;
    next.updatedAt = Date.now();
    next.writeId = randomUUID();
    try { await this.store.save(next, previousRevision); }
    catch (error) {
      const live = this.rooms.get(next._id);
      this.rooms.delete(next._id);
      const saved = await this.store.get(next._id);
      // Keep physics progress when the failed command left the durable revision untouched.
      if (saved) this.rooms.set(saved._id, live?.breakerGame && live.writeId === saved.writeId ? live : saved);
      if (saved?.writeId === next.writeId) return saved;
      throw error;
    }
    this.rooms.set(next._id, next);
    return next;
  }

  private view(room: RoomDocument, playerId: string): RoomView {
    return { code: room._id, kind: room.kind, gameType: room.gameType, revision: room.revision, hostId: room.hostId, startingCash: room.startingCash,
      seats: room.seats.map(seat => ({ id: seat.id, name: seat.name, color: seat.color, token: seat.token, kind: seat.kind, ready: seat.ready, connected: this.active(seat) })),
      game: room.game ? gameView(room.game, playerId) : null,
      unoGame: room.unoGame ? unoGameView(room.unoGame, playerId) : null,
      ...(room.gameType === 'uno' ? { unoStackDrawTwo: room.unoStackDrawTwo ?? false } : {}),
      ...(room.gameType === 'breaker' ? {
        breakerSettings: room.breakerSettings,
        breakerGame: room.breakerGame ? breakerGameView(room.breakerGame) : null,
      } : {}),
      turnTimer: room.turnTimer, serverTime: Date.now() };
  }

  private async publish(channels: string[], message: RoomEvent): Promise<void> {
    if (!channels.length) return;
    try { await this.publisher.publish(channels, message); }
    catch (error) { console.error(JSON.stringify({ event: 'realtime_publish_failed', error: error instanceof Error ? error.name : 'UnknownError' })); }
  }

  private async broadcast(room: RoomDocument): Promise<void> {
    await this.publish(room.seats.filter(seat => seat.kind === 'human' && !seat.left && seat.connectionId).map(channel), { event: 'room:updated', data: { revision: room.revision } });
  }

  private turnPlayerId(room: RoomDocument): string | undefined {
    if (room.unoGame?.status === 'playing') return room.unoGame.turnPlayerId;
    if (room.game?.status === 'playing') return room.game.turn.playerId;
  }

  private refreshTurnTimer(room: RoomDocument, reset = false): boolean {
    const playerId = this.turnPlayerId(room);
    const actor = room.seats.find(seat => seat.id === playerId && !seat.left);
    if (!actor || actor.kind === 'bot') {
      const changed = room.turnTimer !== null;
      room.turnTimer = null;
      return changed;
    }
    if (!reset && room.turnTimer?.playerId === actor.id) return false;
    room.turnTimer = { playerId: actor.id, expiresAt: Date.now() + this.turnTimeoutMs, durationMs: this.turnTimeoutMs };
    return true;
  }

  private async expireTurn(current: RoomDocument): Promise<RoomDocument> {
    const timer = current.turnTimer;
    if (!timer || timer.expiresAt > Date.now() || timer.playerId !== this.turnPlayerId(current)) return current;
    const next = structuredClone(current);
    const actor = next.seats.find(seat => seat.id === timer.playerId && seat.kind === 'human' && !seat.left);
    if (!actor) return current;
    const game = next.unoGame ?? next.game;
    if (!game || game.status !== 'playing') return current;
    game.log.push({ id: (game.log.at(-1)?.id ?? 0) + 1, text: `${actor.name} ran out of time. Their turn was completed automatically.` });
    game.log = game.log.slice(-100);
    if (next.unoGame?.status === 'playing') {
      if (next.unoGame.drawnCardId === null) next.unoGame = applyUnoAction(next.unoGame, actor.id, { type: 'draw' });
      if (next.unoGame.status === 'playing' && next.unoGame.turnPlayerId === actor.id) next.unoGame = applyUnoAction(next.unoGame, actor.id, { type: 'pass' });
    } else {
      while (next.game?.status === 'playing' && next.game.turn.playerId === actor.id) {
        const type = next.game.turn.phase === 'roll' ? 'roll' : next.game.turn.phase === 'purchase' ? 'decline' : 'endTurn';
        next.game = applyAction(next.game, actor.id, { type });
      }
    }
    const saved = await this.commit(next, current.revision);
    this.automationFailures.delete(current._id);
    await this.broadcast(saved);
    this.schedule(saved);
    return saved;
  }

  private schedule(room: RoomDocument): void {
    if (room.gameType === 'breaker') { this.scheduleBreaker(room); return; }
    const previous = this.timers.get(room._id);
    if (previous) clearTimeout(previous);
    this.timers.delete(room._id);
    if (this.closing || !room.seats.some(seat => seat.kind === 'human' && this.active(seat))) return;
    const actor = room.seats.find(seat => seat.id === this.turnPlayerId(room));
    const hasBotTrade = room.game?.status === 'playing' && room.game.trades.some(trade => room.seats.some(seat => seat.id === trade.toPlayerId && seat.kind === 'bot'));
    const botWait = actor?.kind === 'bot' || hasBotTrade ? this.botDelay : Infinity;
    const turnWait = room.turnTimer ? Math.max(0, room.turnTimer.expiresAt - Date.now()) : Infinity;
    const delay = Math.min(botWait, turnWait);
    if (Number.isFinite(delay)) this.setAutomationTimer(room._id, delay);
  }

  private scheduleBreaker(room: RoomDocument): void {
    const code = room._id;
    const previous = this.breakerClocks.get(code);
    if (this.closing || room.breakerGame?.status !== 'playing' || room.breakerGame.paused || !room.seats.some(seat => this.active(seat))) {
      if (previous) clearInterval(previous.timer);
      this.breakerClocks.delete(code);
      return;
    }
    if (previous) return;

    const now = performance.now();
    const clock: BreakerClock = {
      lastStep: now, lastSave: now, busy: false, publishing: 0,
      timer: setInterval(() => {
        // Keep at most one frame in the room queue while a lifecycle command is saving.
        if (clock.busy) return;
        clock.busy = true;
        void this.queued(code, () => this.advanceBreaker(code, clock))
          .catch(async error => {
            console.error(JSON.stringify({ event: 'breaker_step_failed', code, error: error instanceof Error ? error.name : 'UnknownError' }));
            await Bun.sleep(500);
          })
          .finally(() => { clock.busy = false; });
      }, BREAKER_FRAME_MS),
    };
    clock.timer.unref();
    this.breakerClocks.set(code, clock);
  }

  private async advanceBreaker(code: string, clock: BreakerClock): Promise<void> {
    if (this.closing || this.breakerClocks.get(code) !== clock) return;
    const room = await this.room(code);
    if (room.breakerGame?.status !== 'playing' || room.breakerGame.paused) {
      // Recovery may have reloaded a successful write whose acknowledgment was lost.
      this.schedule(room);
      await this.broadcast(room);
      return;
    }
    const channels = room.seats.filter(seat => this.active(seat)).map(channel);
    if (!channels.length) return;
    const now = performance.now();
    const elapsed = Math.min(200, now - clock.lastStep);
    clock.lastStep = now;
    const solo = room.breakerGame.players.length === 1;
    const waiting = solo && room.breakerGame.players[0].serveMs === 0;
    // A manual serve can wait indefinitely. Keep time current without streaming a still board.
    if (waiting && room.breakerGame.players[0].paddleX === clock.waitingPaddle) return;
    // Keep the previous frame available for retry until the final result is durable.
    const game = structuredClone(room.breakerGame);
    stepBreaker(game, elapsed);
    if (game.status === 'finished') {
      const saved = await this.commit({ ...room, breakerGame: game }, room.revision);
      this.schedule(saved);
      await this.broadcast(saved);
      return;
    }
    room.breakerGame = game;
    const readyToServe = solo && game.players[0].serveMs === 0;
    if (clock.publishing < 4) {
      clock.waitingPaddle = readyToServe ? game.players[0].paddleX : undefined;
      clock.publishing++;
      void this.publish(channels, { event: 'breaker:frame', data: breakerGameView(game) })
        .finally(() => { clock.publishing--; });
    }
    if ((!waiting && readyToServe) || (now - clock.lastSave >= CHECKPOINT_MS && !this.breakerWrites.has(code))) {
      clock.lastSave = now;
      void this.checkpointBreaker(room);
    }
  }

  // A checkpoint keeps the command revision. A newer command always wins the store's
  // revision check, even when this background write arrives after that command.
  private async checkpointBreaker(room: RoomDocument): Promise<void> {
    const code = room._id;
    const snapshot = structuredClone(room);
    snapshot.updatedAt = Date.now();
    const previous = this.breakerWrites.get(code) ?? Promise.resolve();
    const saving = previous.then(() => this.store.save(snapshot, snapshot.revision)).catch(error => {
      if (error instanceof StorageConflict && this.rooms.get(code)?.revision !== snapshot.revision) return;
      console.error(JSON.stringify({ event: 'breaker_checkpoint_failed', code, error: error instanceof Error ? error.name : 'UnknownError' }));
    });
    this.breakerWrites.set(code, saving);
    await saving;
    if (this.breakerWrites.get(code) === saving) this.breakerWrites.delete(code);
  }

  private setAutomationTimer(code: string, delay: number, reload = false): void {
    if (this.closing) return;
    const previous = this.timers.get(code);
    if (previous) clearTimeout(previous);
    const timer = setTimeout(() => { this.timers.delete(code); void this.automatedTurn(code, reload); }, delay);
    this.timers.set(code, timer);
    timer.unref();
  }

  private async automatedTurn(code: string, reload: boolean): Promise<void> {
    try {
      await this.queued(code, async () => {
        const current = await this.room(code, reload);
        if (this.closing || !current.seats.some(seat => seat.kind === 'human' && this.active(seat))) return;
        if (await this.expireTurn(current) !== current) return;
        if (current.unoGame?.status === 'playing') {
          const actor = current.seats.find(seat => current.unoGame?.status === 'playing' && seat.id === current.unoGame.turnPlayerId && seat.kind === 'bot');
          if (!actor) { this.schedule(current); return; }
          const action = chooseUnoBotAction(current.unoGame, actor.id);
          if (!action) return;
          const next = structuredClone(current);
          next.unoGame = applyUnoAction(current.unoGame, actor.id, action);
          const saved = await this.commit(next, current.revision);
          this.automationFailures.delete(code);
          await this.broadcast(saved);
          this.schedule(saved);
          return;
        }
        if (current.game?.status !== 'playing') return;
        let game: GameState = current.game;
        const trade = current.game.trades.find(offer => current.seats.some(seat => seat.id === offer.toPlayerId && seat.kind === 'bot'));
        if (trade) {
          const action = chooseBotTradeAction(current.game, trade.toPlayerId);
          if (action) game = applyTradeAction(game, trade.toPlayerId, action);
        }
        const actor = current.seats.find(seat => game.status === 'playing' && seat.id === game.turn.playerId && seat.kind === 'bot');
        if (actor) {
          const action = chooseBotAction(game, actor.id);
          if (action) game = applyAction(game, actor.id, action);
        }
        if (game === current.game) { this.schedule(current); return; }
        const next = structuredClone(current);
        next.game = game;
        const saved = await this.commit(next, current.revision);
        this.automationFailures.delete(code);
        await this.broadcast(saved);
        this.schedule(saved);
      });
    } catch (error) { this.retryAutomation(code, error); }
  }

  private retryAutomation(code: string, error: unknown): void {
    console.error(JSON.stringify({ event: 'room_automation_failed', code, error: error instanceof Error ? error.name : 'UnknownError' }));
    this.rooms.delete(code);
    const failures = (this.automationFailures.get(code) ?? 0) + 1;
    this.automationFailures.set(code, failures);
    if ([...this.leases.values()].some(lease => lease.code === code && lease.expires > Date.now())) this.setAutomationTimer(code, Math.min(4000, 250 * 2 ** Math.min(failures - 1, 4)), true);
  }

  private async expireLeases(): Promise<void> {
    const codes = new Set<string>();
    for (const [playerId, lease] of this.leases) if (lease.expires <= Date.now()) { this.leases.delete(playerId); codes.add(lease.code); }
    for (const code of codes) {
      try { await this.queued(code, async () => this.presenceChanged(await this.room(code))); }
      catch (error) { console.error(JSON.stringify({ event: 'presence_refresh_failed', code, error: error instanceof Error ? error.name : 'UnknownError' })); }
    }
  }

  async close(): Promise<void> {
    this.closing = true;
    clearInterval(this.leaseTimer);
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    for (const clock of this.breakerClocks.values()) clearInterval(clock.timer);
    await Promise.all(this.queues.values());
    for (const code of this.breakerClocks.keys()) {
      const room = this.rooms.get(code);
      if (room?.breakerGame) void this.checkpointBreaker(room);
    }
    this.breakerClocks.clear();
    await Promise.all(this.breakerWrites.values());
  }
}
