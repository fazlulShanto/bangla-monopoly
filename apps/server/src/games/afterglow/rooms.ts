import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AI, recover, settleTicks, tickAt } from '@deshi/game/afterglow/constants.mjs';
import { NITRO, PULSE } from '@deshi/game/afterglow/powers.mjs';
import type { RaceCommand, RaceEvent, RaceView } from '@deshi/game/afterglow/protocol.ts';
import { createRace } from '@deshi/game/afterglow/simulation.mjs';
import type { RoomPublisher } from '../../rooms';

const wasm = new Uint8Array(readFileSync(new URL('../../../../../packages/game/src/afterglow/afterglow.wasm', import.meta.url)));
const oneShot = recover | NITRO | PULSE;
const names = ['Sol', 'Vega', 'Nico', 'Jules', 'Kai', 'Lena'];
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const invite = () => Array.from(randomBytes(6), n => alphabet[n % alphabet.length]).join('');
const identity = (token: string) => createHash('sha256').update(token).digest('hex');
const channel = (code: string) => 'private-afterglow-' + code;
const lifetime = 30 * 60_000;
type Driver = {
  name: string; id: string | null; seen: number; away: boolean;
  keys: number; seq: number; last: number; done: boolean;
};
const driver = (name: string, id: string | null, seen: number): Driver =>
  ({ name, id, seen, away: false, keys: 0, seq: 0, last: 0, done: false });
const bot = (i: number) => driver(names[i], null, 0);
type Room = {
  course: RaceView['course']; vehicle: RaceView['vehicle'];
  code: string; players: Driver[]; fill: boolean; revision: number; expires: number;
  round: number; start: number; humans: number; events: RaceEvent[]; judge?: RaceJudge;
};
const host = (room: Room) => room.players.findIndex(p => p.id !== null);
export class RaceError extends Error {}

// The server runs the same Blood simulation behind the input correction window.
// Once a tick has been scored, no later submission can alter it.
class RaceJudge {
  private race = createRace(wasm);
  private controls: number[];
  private queued = new Map<number, RaceEvent[]>();
  private cursor = 0;

  constructor({ players, course, vehicle, humans }: Room) {
    this.race.reset(players.length, course, vehicle, humans);
    this.controls = players.map(player => player.id ? 0 : AI);
  }

  advance(room: Room, tick: number) {
    while (this.cursor < room.events.length) {
      const event = room.events[this.cursor++];
      const batch = this.queued.get(event[0]) ?? [];
      batch.push(event);
      this.queued.set(event[0], batch);
    }
    // Limit catch-up work on the request path after a long suspension.
    const until = Math.min(tick - settleTicks, this.race.ticks + 1200);
    while (this.race.ticks < until) {
      const at = this.race.ticks;
      const batch = this.queued.get(at);
      if (batch) for (const [, seat, keys] of batch) this.controls[seat] = keys | (this.controls[seat] & oneShot);
      this.race.tick(this.controls);
      if (batch) {
        for (const [, seat] of batch) this.controls[seat] &= ~oneShot;
        this.queued.delete(at);
      }
    }
    for (const [i, car] of this.race.cars.entries()) {
      if (car.finish && !room.players[i].done) {
        room.players[i].done = true;
        room.revision++;
      }
    }
  }
}

function replace(room: Room, seat: number, tick: number) {
  if (room.start) {
    room.events.push([Math.max(tick, room.players[seat].last), seat, AI]);
    room.players[seat] = bot(seat);
  } else room.players.splice(seat, 1);
  room.revision++;
}

function drive(room: Room, player: Driver, seat: number, cmd: Extract<RaceCommand, { op: 'drive' }>, tick: number) {
  if (!room.start) return;
  const fresh = cmd.inputs.filter(([seq]) => seq > player.seq);
  if (fresh.some(([seq], i) => seq !== player.seq + i + 1)) throw new RaceError('Invalid input sequence.');
  for (const [seq, at, keys] of fresh) {
    player.last = Math.max(0, player.last, tick - settleTicks, Math.min(tick + 6, at));
    room.events.push([player.last, seat, keys, seq]);
    player.seq = seq;
    player.keys = keys & ~oneShot;
    room.revision++;
  }
}

export class RaceRooms {
  private rooms = new Map<string, Room>();
  private sweep = setInterval(() => {
    for (const [code, room] of this.rooms) if (room.expires <= this.clock()) this.rooms.delete(code);
  }, 60_000).unref();

  constructor(private publisher: RoomPublisher, private clock = Date.now) {}

  close() {
    clearInterval(this.sweep);
    this.rooms.clear();
  }

  authorize(token: string, requested: string) {
    const room = this.rooms.get(requested.slice('private-afterglow-'.length));
    return !!room && requested === channel(room.code) && room.expires > this.clock()
      && room.players.some(p => p.id === identity(token));
  }

  handle(token: string, cmd: RaceCommand): RaceView | null {
    if (!/^[a-f0-9]{32}$/.test(token)) throw new RaceError('Invalid driver session.');
    const id = identity(token);
    const now = this.clock();
    let room: Room;
    if (cmd.op === 'create') {
      let code = invite();
      while (this.rooms.has(code)) code = invite();
      room = { code, course: cmd.course ?? 'coast', vehicle: cmd.vehicle ?? 'gt',
        fill: true, players: [driver(cmd.name, id, now)], revision: 1, expires: now + lifetime,
        round: 0, start: 0, humans: 0, events: [] };
      this.rooms.set(code, room);
    } else {
      const found = this.rooms.get(cmd.code);
      if (!found || found.expires <= now) throw new RaceError('Race lobby not found. Check the code.');
      room = found;
    }
    const before = room.revision;
    const tick = room.start ? tickAt(now - room.start) : 0;
    if (cmd.op !== 'join' && !room.players.some(p => p.id === id)) throw new RaceError('You are no longer in this race.');
    for (let i = room.players.length - 1; i >= 0; i--) {
      const p = room.players[i];
      if (!p.id || p.id === id) continue;
      if (now - p.seen > 30_000) replace(room, i, tick);
      else if (room.start && !p.done && !p.away && now - p.seen > 4500) {
        p.away = true;
        p.last = tick;
        room.events.push([tick, i, AI]);
        room.revision++;
      }
    }
    let seat = room.players.findIndex(p => p.id === id);
    if (cmd.op === 'join' && seat < 0) {
      if (cmd.rejoin) throw new RaceError('You are no longer in this race.');
      if (room.start) throw new RaceError('The race has already started.');
      if (room.players.length >= 6) throw new RaceError('All six seats are taken.');
      seat = room.players.push(driver(cmd.name, id, now)) - 1;
      room.revision++;
    }
    const current = room.players[seat];
    current.seen = now;
    room.expires = now + lifetime;
    if (current.away) {
      current.away = false;
      current.last = tick;
      room.events.push([tick, seat, current.keys]);
      room.revision++;
    }
    if (cmd.op === 'leave') {
      replace(room, seat, tick);
      if (host(room) < 0) this.rooms.delete(room.code);
    } else if ('round' in cmd && cmd.round === room.round) {
      if (cmd.op === 'drive') drive(room, current, seat, cmd, tick);
      if (cmd.op === 'setup' || cmd.op === 'start' || cmd.op === 'fill' || cmd.op === 'again') {
        if (seat !== host(room)) throw new RaceError('Only the host can change the race.');
        if (cmd.op === 'again') {
          if (!room.start || room.players.some(p => p.id && !p.done)) throw new RaceError('Wait for the other drivers to finish.');
          room.players = room.players.filter(p => p.id).map(p => driver(p.name, p.id, p.seen));
          room.start = room.humans = 0;
          room.events = [];
          room.judge = undefined;
        } else {
          if (room.start) throw new RaceError('The race has already started.');
          if (cmd.op === 'setup') {
            room.course = cmd.course;
            room.vehicle = cmd.vehicle;
          } else if (cmd.op === 'fill') room.fill = cmd.fill;
          else {
            if (!room.fill && room.players.length < 2) throw new RaceError('Invite another driver or enable AI.');
            room.round++;
            room.start = now + 4000;
            room.humans = room.players.length;
            if (room.fill) while (room.players.length < 6) room.players.push(bot(room.players.length));
            room.judge = new RaceJudge(room);
          }
        }
        room.revision++;
      }
    }
    room.judge?.advance(room, tick);
    if (room.revision !== before && host(room) >= 0) {
      // Private channels carry only a wake-up hint. Clients fetch their own deltas.
      void this.publisher.publish([channel(room.code)], { event: 'room:updated', data: { revision: room.revision } }).catch(() => {});
    }
    if (cmd.op === 'leave') return null;
    const players = room.players.map(p => ({ name: p.name, bot: !p.id, done: p.done }));
    if (!room.start && room.fill) while (players.length < 6) players.push({ name: names[players.length], bot: true, done: false });
    const cursor = 'round' in cmd && cmd.round === room.round && cmd.cursor <= room.events.length ? cmd.cursor : 0;
    const local = room.players.findIndex(p => p.id === id);
    return { code: room.code, course: room.course, vehicle: room.vehicle,
      round: room.round, start: room.start, now, seat: local, host: host(room), players,
      revision: room.revision, fill: room.fill, humans: room.humans, cursor: room.events.length,
      events: room.events.slice(cursor), ack: room.players[local].seq };
  }
}
