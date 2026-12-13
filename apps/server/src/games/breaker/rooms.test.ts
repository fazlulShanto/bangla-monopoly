import { describe, expect, spyOn, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  BREAKER_BOARD, DEFAULT_BREAKER_SETTINGS, type BreakerInput, type BreakerSettings, type CreateRoom, type EnterReply,
  type Failure, type RoomCommand,
} from '@deshi/game';
import { createApp } from '../../index';
import { RoomService, type Credentials, type RoomEvent, type RoomPublisher } from '../../rooms';
import { createSchema, roomSchema, type RoomDocument } from '../../schema';
import { MemoryRoomStore } from '../../store';

type Entry = Extract<EnterReply, { ok: true }>;
const publisher: RoomPublisher = { async publish() {} };
const settings: BreakerSettings = { speed: 'turbo', lives: 3, drops: 'rare', boosts: ['twin', 'wide'] };
const token = () => randomBytes(32).toString('base64url');
const credentials = (entry: Entry): Credentials => ({ resumeToken: entry.resumeToken, connectionId: entry.connectionId });
const create = (kind: CreateRoom['kind'] = 'practice'): CreateRoom => ({
  gameType: 'breaker', kind, name: 'Asha', token: 'cat', requestId: randomUUID(), resumeToken: token(),
});
const guest = (host: Entry, name = 'Bashir') => ({
  gameType: 'breaker' as const, code: host.view.code, name, token: 'tiger' as const, requestId: randomUUID(), resumeToken: token(),
});
const move = (entry: Entry, seq: number, x: number, launch = false): BreakerInput => ({
  code: entry.view.code, gameId: entry.view.breakerGame!.id, seq, x, launch,
});
function success<T extends { ok: true }>(reply: T | Failure): T {
  if (!reply.ok) throw new Error(reply.message);
  return reply;
}
async function view(service: RoomService, entry: Entry, heartbeat = false) {
  return success(await service.snapshot(credentials(entry), heartbeat)).view;
}
async function command(service: RoomService, entry: Entry, command: RoomCommand) {
  const { revision } = await view(service, entry);
  return service.command(credentials(entry), { command, expectedRevision: revision, requestId: randomUUID() });
}
async function waitFor(check: () => boolean | Promise<boolean>, timeout = 1500) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    if (await check()) return;
    await Bun.sleep(10);
  }
  throw new Error('Timed out waiting for Brick Breaker');
}

class GameStore extends MemoryRoomStore {
  reads = 0;
  writes = 0;
  override async get(code: string) { this.reads++; return super.get(code); }
  override async findSession(hash: string) { this.reads++; return super.findSession(hash); }
  override async save(room: RoomDocument, previousRevision: number | null) {
    this.writes++;
    await super.save(roomSchema.parse(JSON.parse(JSON.stringify(room))), previousRevision);
  }
  async saved(code: string) {
    const saved = await super.get(code);
    if (!saved?.breakerGame) throw new Error('Expected a saved board');
    return { ...saved, breakerGame: saved.breakerGame };
  }
}

async function placeLastBallsBelowThePaddles(store: GameStore, host: Entry) {
  const room = await store.saved(host.view.code);
  for (const player of room.breakerGame.players) {
    player.lives = 1;
    player.serveMs = null;
    player.score = player.id === host.playerId ? 200 : 100;
    Object.assign(player.balls[0]!, { y: BREAKER_BOARD.height + BREAKER_BOARD.radius, vy: 200 });
  }
  await store.save(room, room.revision);
}

describe('Brick Breaker in private rooms', () => {
  test('friends can start alone or with two ready guests, with no bots or fourth player', async () => {
    const store = new GameStore();
    const deliveries: { channels: string[]; event: RoomEvent }[] = [];
    const service = new RoomService(store, { async publish(channels, event) { deliveries.push({ channels, event }); } });
    try {
      const host = success(await service.create({ ...create('friends'), breakerSettings: settings }));
      expect(host.view).toMatchObject({ breakerSettings: settings, breakerGame: null });
      expect(await command(service, host, { type: 'addBot' })).toMatchObject({ code: 'RULE' });
      expect(await command(service, host, { type: 'setStartingCash', startingCash: 2000 })).toMatchObject({ code: 'RULE' });
      expect(await service.join({ ...guest(host), gameType: 'uno' })).toMatchObject({ code: 'RULE' });
      const second = success(await service.join(guest(host)));
      const third = success(await service.join(guest(host, 'Mira')));
      expect(second.view.breakerSettings).toEqual(settings);
      expect(await service.join(guest(host, 'Fourth'))).toMatchObject({ code: 'RULE' });
      expect(await command(service, host, { type: 'start' })).toMatchObject({ code: 'RULE' });
      success(await command(service, second, { type: 'ready', ready: true }));
      success(await command(service, third, { type: 'ready', ready: true }));
      expect(await command(service, third, { type: 'start' })).toMatchObject({ code: 'RULE' });
      success(await service.disconnect(credentials(second)));
      expect(await command(service, host, { type: 'start' })).toMatchObject({ code: 'RULE' });
      await view(service, second, true);
      const started = success(await command(service, host, { type: 'start' })).view;
      expect(started).toMatchObject({ game: null, unoGame: null, turnTimer: null, breakerGame: { status: 'playing' } });
      expect(started.breakerGame?.players.map(player => player.lives)).toEqual([3, 3, 3]);
      expect(await command(service, host, { type: 'breakerPause', paused: true })).toMatchObject({ code: 'RULE' });
      expect(await command(service, second, { type: 'ready', ready: false })).toMatchObject({ code: 'RULE' });
      expect(await command(service, host, { type: 'rematch' })).toMatchObject({ code: 'RULE' });
      expect(await command(service, host, { type: 'uno', action: { type: 'draw' } })).toMatchObject({ code: 'RULE' });
      expect(await command(service, host, { type: 'play', action: { type: 'roll' } })).toMatchObject({ code: 'RULE' });

      success(await service.breakerInput(credentials(second), move({ ...second, view: started }, 1, 77)));
      await waitFor(() => deliveries.some(({ event }) => event.event === 'breaker:frame' && event.data.players[1]?.paddleX === 77));
      const frame = deliveries.at(-1)!;
      if (frame.event.event !== 'breaker:frame') throw new Error('Expected a game frame');
      expect(frame.channels).toEqual([host.channel, second.channel, third.channel]);
      expect(frame.event.data.players.map(player => player.paddleX)).toEqual([180, 77, 180]);
      expect(frame.event.data).not.toHaveProperty('seed');
      expect(frame.event.data).not.toHaveProperty('settings');
      expect(frame.event.data).not.toHaveProperty('seats');
      expect(frame.event.data.players[0]).not.toHaveProperty('nextBallId');
      expect(JSON.stringify(frame.event.data)).not.toContain(host.connectionId);
      const snapshot = await view(service, host);
      expect(snapshot.revision).toBe(started.revision);
      expect(snapshot.breakerGame?.players[1]?.paddleX).toBe(77);

      const left = success(await command(service, host, { type: 'leave' }));
      expect(left.view.hostId).toBe(second.playerId);
      expect(left.view.breakerGame?.players[0]?.status).toBe('resigned');
      expect(await service.resume(host.resumeToken)).toMatchObject({ code: 'INVALID_SESSION' });
      expect(await service.breakerInput(credentials(host), move({ ...host, view: started }, 2, 180))).toMatchObject({ code: 'INVALID_SESSION' });
      await waitFor(() => deliveries.some(item => item.event.event === 'breaker:frame' && item.channels.length === 2));
      expect(deliveries.at(-1)?.channels).toEqual([second.channel, third.channel]);

      const solo = success(await service.create(create('friends')));
      const result = success(await command(service, solo, { type: 'start' }));
      expect(result.view.breakerGame?.players).toHaveLength(1);
      expect(await service.join(guest(solo))).toMatchObject({ code: 'RULE' });
      expect(success(await command(service, solo, { type: 'breakerPause', paused: true })).view.breakerGame?.paused).toBe(true);
    } finally { await service.close(); }
  });

  test('input authenticates the seat, skips old packets across heartbeats, and never reads storage', async () => {
    const store = new GameStore();
    const service = new RoomService(store, publisher);
    try {
      const request = create();
      const host = success(await service.create(request));
      expect(host.view.breakerSettings).toEqual(DEFAULT_BREAKER_SETTINGS);
      expect(host.view.seats).toHaveLength(1);
      expect(await service.join(guest(host))).toMatchObject({ code: 'RULE' });
      const auth = credentials(host);
      const current = move(host, 70, 105);
      const { reads, writes } = store;
      expect(await service.breakerInput({ ...auth, resumeToken: token() }, current)).toMatchObject({ code: 'INVALID_SESSION' });
      expect(await service.breakerInput({ ...auth, connectionId: randomUUID() }, current)).toMatchObject({ code: 'SESSION_REPLACED' });
      expect(await service.breakerInput(auth, { ...current, gameId: randomUUID() })).toMatchObject({ code: 'RULE' });
      success(await service.breakerInput(auth, current));
      success(await service.breakerInput(auth, move(host, 69, 222, true)));
      expect([store.reads, store.writes]).toEqual([reads, writes]);
      await view(service, host, true);
      success(await service.breakerInput(auth, move(host, 70, 233, true)));
      const replayed = success(await service.create(request));
      expect(replayed.view.breakerGame?.players[0]).toMatchObject({ paddleX: 105, serveMs: 0 });
      const resumed = success(await service.resume(host.resumeToken));
      expect(resumed.connectionId).not.toBe(auth.connectionId);
      expect(await service.breakerInput(auth, move(host, 71, 232))).toMatchObject({ code: 'SESSION_REPLACED' });
      success(await service.breakerInput(credentials(resumed), move(resumed, 1, 251, true)));
      expect((await view(service, resumed)).breakerGame?.players[0]).toMatchObject({ paddleX: 251, serveMs: null });
      expect((await store.saved(host.view.code)).requests).toHaveLength(0);
    } finally { await service.close(); }
  });

  test('solo pause, disconnect, and shutdown freeze the latest board across restarts', async () => {
    const store = new GameStore();
    let service = new RoomService(store, publisher);
    try {
      const host = success(await service.create({ ...create(), breakerSettings: settings }));
      success(await service.breakerInput(credentials(host), move(host, 1, 100, true)));
      await waitFor(async () => (await view(service, host)).breakerGame!.tick > 0);
      const paused = success(await command(service, host, { type: 'breakerPause', paused: true })).view;
      success(await service.breakerInput(credentials(host), move(host, 2, 270)));
      await Bun.sleep(110);
      expect((await view(service, host)).breakerGame).toEqual(paused.breakerGame);
      await service.close();
      service = new RoomService(store, publisher);
      const resumed = success(await service.resume(host.resumeToken));
      expect(resumed.view.breakerGame).toEqual(paused.breakerGame);
      expect(resumed.view.breakerSettings).toEqual(settings);
      success(await command(service, resumed, { type: 'breakerPause', paused: false }));
      await waitFor(async () => (await view(service, resumed)).breakerGame!.tick > paused.breakerGame!.tick);
      const offline = success(await service.disconnect(credentials(resumed))).view;
      expect((await store.saved(host.view.code)).breakerGame.tick).toBe(offline.breakerGame!.tick);
      expect(await service.breakerInput(credentials(resumed), move(resumed, 3, 80))).toMatchObject({ code: 'INACTIVE_SEAT' });
      await Bun.sleep(130);
      expect((await view(service, resumed)).breakerGame).toEqual(offline.breakerGame);
      await view(service, resumed, true);
      await waitFor(async () => (await view(service, resumed)).breakerGame!.tick > offline.breakerGame!.tick);
      await service.close();
      const final = await store.saved(host.view.code);
      expect(final.breakerGame.tick).toBeGreaterThan(offline.breakerGame!.tick);
      service = new RoomService(store, publisher);
      expect(await service.breakerInput(credentials(resumed), move(resumed, 4, 200))).toMatchObject({ code: 'INACTIVE_SEAT' });
      expect((await view(service, resumed, true)).breakerGame?.tick).toBe(final.breakerGame.tick);
      success(await service.breakerInput(credentials(resumed), move(resumed, 5, 201)));
    } finally { await service.close(); }
  });
});

describe('Brick Breaker checkpoints and results', () => {
  test('a stationary solo board stops sending frames until the paddle moves or the player serves', async () => {
    const frames: Extract<RoomEvent, { event: 'breaker:frame' }>[] = [];
    const service = new RoomService(new GameStore(), {
      async publish(_channels, event) { if (event.event === 'breaker:frame') frames.push(event); },
    });
    try {
      const host = success(await service.create(create()));
      await waitFor(() => frames.length === 1);
      await Bun.sleep(140);
      expect(frames).toHaveLength(1);
      success(await service.breakerInput(credentials(host), move(host, 1, 99)));
      await waitFor(() => frames.length === 2);
      expect(frames[1]?.data.players[0]).toMatchObject({ paddleX: 99, serveMs: 0 });
      success(await service.breakerInput(credentials(host), move(host, 2, 99, true)));
      await waitFor(() => frames.length >= 4);
      expect(frames[2]?.data.players[0]?.serveMs).toBeNull();
    } finally { await service.close(); }
  });

  test('lease expiry stops simulation and checkpoints the last live frame', async () => {
    const store = new GameStore();
    const service = new RoomService(store, publisher, 900, 150);
    try {
      const host = success(await service.create(create()));
      success(await service.breakerInput(credentials(host), move(host, 1, 225, true)));
      await waitFor(() => store.writes >= 2);
      const saved = await store.saved(host.view.code);
      expect(saved.breakerGame.tick).toBeGreaterThan(0);
      expect(saved.breakerGame.players[0]?.paddleX).toBe(225);
      await Bun.sleep(110);
      const stopped = await view(service, host);
      expect(stopped.seats[0]?.connected).toBe(false);
      expect(stopped.breakerGame?.tick).toBe(saved.breakerGame.tick);
      expect(stopped.revision).toBe(host.view.revision);
    } finally { await service.close(); }
  });

  test('slow delivery and storage do not stall physics or overwrite a newer pause', async () => {
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    class SlowStore extends GameStore {
      pendingTick = 0;
      override async save(room: RoomDocument, previous: number | null) {
        if (room.revision === previous && room.breakerGame) {
          this.pendingTick = room.breakerGame.tick;
          await blocked;
        }
        await super.save(room, previous);
      }
    }
    const store = new SlowStore();
    let inFlight = 0;
    const service = new RoomService(store, {
      async publish(_channels, event) {
        if (event.event !== 'breaker:frame') return;
        inFlight++;
        await blocked;
        inFlight--;
      },
    });
    try {
      const host = success(await service.create(create()));
      success(await service.breakerInput(credentials(host), move(host, 1, 200, true)));
      await waitFor(() => store.pendingTick > 0, 3400);
      expect(inFlight).toBe(4);
      await waitFor(async () => (await view(service, host)).breakerGame!.tick > store.pendingTick);
      success(await service.breakerInput(credentials(host), move(host, 2, 230)));
      const result = success(await service.command(credentials(host), {
        command: { type: 'breakerPause', paused: true }, expectedRevision: host.view.revision, requestId: randomUUID(),
      }));
      expect(result.view.breakerGame?.players[0]?.paddleX).toBe(230);
      release();
      await service.close();
      const saved = await store.saved(host.view.code);
      expect(saved.revision).toBe(host.view.revision + 1);
      expect(saved.breakerGame.paused).toBe(true);
      expect(saved.breakerGame.tick).toBeGreaterThan(store.pendingTick);
    } finally { release(); await service.close(); }
  });

  test.each(['friends', 'practice'] as const)('a %s game saves the result and only the host can start a fresh round', async kind => {
    const events: RoomEvent[] = [];
    const store = new GameStore();
    let service = new RoomService(store, publisher);
    try {
      const host = success(await service.create({ ...create(kind), breakerSettings: settings }));
      const opponent = kind === 'friends' ? success(await service.join(guest(host))) : null;
      if (opponent) {
        success(await command(service, opponent, { type: 'ready', ready: true }));
        success(await command(service, host, { type: 'start' }));
      }
      await service.close();
      await placeLastBallsBelowThePaddles(store, host);

      service = new RoomService(store, { async publish(_channels, event) { events.push(event); } });
      const round = await view(service, host, true);
      await waitFor(async () => (await store.saved(host.view.code)).breakerGame.status === 'finished');
      const finished = await store.saved(host.view.code);
      expect(finished.breakerGame.winnerId).toBe(opponent ? host.playerId : null);
      expect(finished.revision).toBe(round.revision + 1);
      expect(events).toContainEqual({ event: 'room:updated', data: { revision: finished.revision } });
      if (opponent) expect(await command(service, opponent, { type: 'rematch' })).toMatchObject({ code: 'RULE' });
      const rematch = success(await command(service, host, { type: 'rematch' }));
      let restarted = rematch.view;
      if (opponent) {
        expect(restarted.breakerGame).toBeNull();
        expect(restarted.seats.map(seat => seat.ready)).toEqual([true, false]);
        await view(service, opponent, true);
        success(await command(service, opponent, { type: 'ready', ready: true }));
        restarted = success(await command(service, host, { type: 'start' })).view;
      }
      expect(restarted.breakerGame?.id).not.toBe(round.breakerGame?.id);
      expect(restarted.breakerGame?.status).toBe('playing');
      expect(restarted.breakerGame?.players[0]).toMatchObject({ lives: settings.lives, score: 0, level: 1 });
      expect(restarted.breakerSettings).toEqual(settings);
      expect(await service.breakerInput(credentials(host), move({ ...host, view: round }, 1000, 50))).toMatchObject({ code: 'RULE' });
      success(await service.breakerInput(credentials(host), move({ ...host, view: restarted }, 1, 130)));
      expect((await view(service, host)).breakerGame?.players[0]?.paddleX).toBe(130);
    } finally { await service.close(); }
  });

  test.each(['before', 'after'] as const)('a failure %s the result write still records exactly one finish', async fault => {
    class FaultStore extends GameStore {
      failed = false;
      failRead = false;
      override async get(code: string) {
        if (this.failRead) { this.failRead = false; throw new Error('Read interrupted'); }
        return super.get(code);
      }
      override async save(room: RoomDocument, previous: number | null) {
        if (this.failed || room.breakerGame?.status !== 'finished') return super.save(room, previous);
        this.failed = true;
        if (fault === 'before') throw new Error('Write interrupted');
        await super.save(room, previous);
        this.failRead = true;
        throw new Error('Acknowledgment lost');
      }
    }
    const store = new FaultStore();
    let service = new RoomService(store, publisher);
    const revisions: number[] = [];
    try {
      const host = success(await service.create(create()));
      await service.close();
      await placeLastBallsBelowThePaddles(store, host);
      service = new RoomService(store, {
        async publish(_channels, event) { if (event.event === 'room:updated') revisions.push(event.data.revision); },
      });
      const round = await view(service, host, true);
      await waitFor(() => store.failed);
      if (fault === 'before') expect((await view(service, host, true)).breakerGame?.status).toBe('playing');
      await waitFor(() => revisions.some(value => value > round.revision));
      const result = await store.saved(round.code);
      expect(result.breakerGame.status).toBe('finished');
      expect(result.revision).toBe(round.revision + 1);
    } finally { await service.close(); }
  });
});

test('HTTP validates room settings, authenticates input and rate-limits it separately from commands', async () => {
  const store = new GameStore();
  const app = await createApp({ store, host: '127.0.0.1', port: 0, realtime: {
    ...publisher, key: 'test-key', authorize() { return { auth: 'test' }; }, async ping() { return true; },
  } });
  const clock = spyOn(Date, 'now').mockReturnValue(Date.now());
  function post(path: string, data: object, auth?: Credentials) {
    return fetch(`http://127.0.0.1:${app.port}/api/${path}`, {
      method: 'POST', body: JSON.stringify(data), headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: `Bearer ${auth.resumeToken}`, 'X-Connection-Id': auth.connectionId } : {}),
      },
    });
  }
  try {
    const input = { ...create(), breakerSettings: settings };
    for (const invalid of [{ boosts: ['wide', 'wide'] }, { boosts: ['speed'] }, { lives: 0 }, { speed: 'fast' }, { drops: 1 }, { seed: 1 }]) {
      const result = await post('rooms', { ...input, breakerSettings: { ...settings, ...invalid } });
      expect(result.status).toBe(400);
    }
    for (const invalid of [{ gameType: 'tycoon' }, { gameType: 'uno' }, { botCount: 1 }, { startingCash: 2000 }]) {
      expect(createSchema.safeParse({ ...input, ...invalid }).success).toBe(false);
    }
    const entry = success<Entry>(await (await post('rooms', input)).json());
    const saved = await store.saved(entry.view.code);
    expect(roomSchema.safeParse({ ...saved, gameType: 'uno' }).success).toBe(false);
    expect(roomSchema.safeParse({ ...saved, seats: [] }).success).toBe(false);
    expect(roomSchema.safeParse({ ...saved, breakerSettings: DEFAULT_BREAKER_SETTINGS }).success).toBe(false);
    const auth = credentials(entry);
    const packet = { ...move(entry, 1, 132, true), seenTick: entry.view.breakerGame!.tick };
    expect((await post('breaker/input', packet)).status).toBe(401);
    expect((await post('breaker/input', packet, { ...auth, connectionId: randomUUID() })).status).toBe(409);
    for (const invalid of [{ x: -1 }, { x: 361 }, { seq: -1 }, { seq: 0.5 }, { seenTick: -1 }, { seenTick: 1.5 },
      { gameId: 'x' }, { code: 'z' }, { launch: 1 }, { playerId: randomUUID() }, { score: 999 }]) {
      const result = await post('breaker/input', { ...packet, ...invalid }, auth);
      expect(result.status).toBe(400);
      expect(await result.json()).toMatchObject({ code: 'INVALID_INPUT' });
    }
    clock.mockReturnValue(Date.now() + 1000);
    const reads = store.reads;
    for (let seq = 1; seq <= 90; seq++) {
      const result = await post('breaker/input', { ...packet, seq }, auth);
      expect(await result.json()).toEqual({ ok: true });
    }
    expect((await post('breaker/input', packet, auth)).status).toBe(429);
    expect(store.reads).toBe(reads);
    const paused = await post('commands', {
      expectedRevision: entry.view.revision, command: { type: 'breakerPause', paused: true }, requestId: randomUUID(),
    }, auth);
    expect(await paused.json()).toMatchObject({ ok: true, view: { breakerGame: { paused: true } } });
  } finally { clock.mockRestore(); await app.close(); }
});
