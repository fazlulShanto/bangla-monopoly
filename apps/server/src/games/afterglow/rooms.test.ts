import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AI, sensitivityBits } from '@deshi/game/afterglow/constants.mjs';
import { createRace } from '@deshi/game/afterglow/simulation.mjs';
import type { RaceView } from '@deshi/game/afterglow/protocol.ts';
import { MemoryRoomStore } from '../../store';
import { createApp } from '../../index';
import { RaceRooms } from './rooms';

const identity = () => randomBytes(16).toString('hex');

test('private race channels, invitations, driver inputs and host transfer through HTTP', async () => {
  const updates: string[] = [];
  const app = await createApp({ store: new MemoryRoomStore(), port: 0, host: '127.0.0.1', realtime: {
    key: 'test', async ping() { return true; }, async publish(channels) { updates.push(...channels); },
    authorize(socketId, channel) { return { auth: socketId + ':' + channel }; },
  } });
  const api = 'http://127.0.0.1:' + app.port + '/api/';
  const host = identity(), guest = identity();
  function send(token: string, data: object) {
    return fetch(api + 'afterglow', { method: 'POST', headers: {
      Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
    }, body: JSON.stringify(data) });
  }
  async function ok(token: string, data: object): Promise<RaceView> {
    const response = await send(token, data);
    expect(response.status).toBe(200);
    return (await response.json() as { room: RaceView }).room;
  }
  try {
    const lobby = await ok(host, { op: 'create', name: 'Host' });
    const { code } = lobby;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const channel = 'private-afterglow-' + code;
    const authorize = (token: string) => fetch(api + 'pusher/auth', { method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body: new URLSearchParams({ socket_id: '123.456', channel_name: channel }) });
    expect((await authorize(guest)).status).toBe(403);
    const view = await ok(guest, { op: 'join', code, name: 'Guest', rejoin: false });
    expect(view.players.filter(p => p.bot)).toHaveLength(4);
    expect(JSON.stringify(view)).not.toContain(host);
    expect(view.seat).toBe(1);
    expect((await authorize(guest)).status).toBe(200);
    expect(updates).toContain(channel);
    const start = { op: 'start', code, round: 0, cursor: 0 };
    expect((await send(guest, start)).status).toBe(400);
    expect(view.course).toBe('coast');
    expect(view.vehicle).toBe('gt');
    const setup = { ...start, op: 'setup', course: 'harbor', vehicle: 'bike' };
    expect((await send(guest, setup)).status).toBe(400);
    expect((await send(host, { ...setup, course: 'unknown' })).status).toBe(400);
    expect((await send(host, { ...setup, vehicle: 'unknown' })).status).toBe(400);
    await ok(host, { ...setup, course: 'jungle' });
    expect((await ok(guest, { ...start, op: 'sync' })).course).toBe('jungle');
    await ok(host, setup);
    const synced = await ok(guest, { ...start, op: 'sync' });
    expect(synced.course).toBe('harbor');
    expect(synced.vehicle).toBe('bike');
    const grid = await ok(host, start);
    expect(grid.vehicle).toBe('bike');
    expect((await send(host, { ...setup, course: 'summit', round: grid.round })).status).toBe(400);
    const drive = { op: 'drive', code, round: grid.round, cursor: 0, inputs: [[1, 0, 37]] };
    expect((await send(guest, { ...drive, done: true })).status).toBe(400);
    expect((await send(guest, { ...drive, inputs: [[1, 0, 37], [4, 1, 41]] })).status).toBe(400);
    for (const keys of [128 | 256, 1024, 2048, 4096, 9 << 12, (2 << 12) | 2048]) {
      expect((await send(guest, { ...drive, inputs: [[1, 0, keys]] })).status).toBe(400);
    }
    expect((await ok(guest, drive)).start).toBe(grid.start);
    expect((await ok(guest, drive)).cursor).toBe(1);
    expect((await ok(host, { ...drive, inputs: [] })).events).toEqual([[0, 1, 37, 1]]);
    const powers = 33 | 256 | 512 | sensitivityBits(2);
    const item = await ok(guest, { ...drive, cursor: 1, inputs: [[2, 0, powers]] });
    expect(item.events).toEqual([[0, 1, powers, 2]]);
    await ok(host, { op: 'leave', code });
    const next = await ok(guest, { ...drive, cursor: 2, inputs: [] });
    expect(next.host).toBe(1);
    expect(next.players[0].bot).toBe(true);
    expect(next.events[0][2]).toBe(AI);
    await ok(guest, { op: 'leave', code });
    expect((await send(guest, drive)).status).toBe(400);
  } finally { await app.close(); }
});

test('the server scores two laps before permitting a rematch and rejects expired rooms', () => {
  let now = 1000;
  const rooms = new RaceRooms({ async publish() {} }, () => now);
  const token = identity();
  try {
    const { code } = rooms.handle(token, { op: 'create', name: 'Host', course: 'summit', vehicle: 'bike' })!;
    const base = { code, cursor: 0, round: 0 };
    const { start } = rooms.handle(token, { op: 'start', ...base })!;
    const race = { ...base, round: 1 };
    expect(() => rooms.handle(token, { op: 'again', ...race })).toThrow(/finish/);
    now = start;
    rooms.handle(token, { op: 'drive', inputs: [[1, 0, AI]], ...race });
    for (let seconds = 1; seconds <= 220; seconds++) {
      now = start + seconds * 1000;
      const view = rooms.handle(token, { op: 'sync', ...race })!;
      if (seconds < 100) expect(view.players[0].done).toBe(false);
      if (view.players[0].done) break;
    }
    const lobby = rooms.handle(token, { op: 'again', ...race })!;
    expect(lobby.start).toBe(0);
    expect(lobby.course).toBe('summit');
    expect(lobby.vehicle).toBe('bike');
    rooms.handle(token, { op: 'setup', ...race, course: 'coast', vehicle: 'gt' });
    expect(lobby.cursor).toBe(0);
    rooms.handle(token, { op: 'fill', ...race, fill: false });
    expect(() => rooms.handle(token, { op: 'start', ...race })).toThrow(/another driver/);
    rooms.handle(identity(), { op: 'join', code, name: 'Guest', rejoin: false });
    expect(rooms.handle(token, { op: 'start', ...race })!.players).toHaveLength(2);
    now += 31 * 60_000;
    expect(() => rooms.handle(token, { op: 'sync', ...race })).toThrow(/not found/);
  } finally { rooms.close(); }
});

test('the bundled Blood engine turns left and right on throttle without manual braking', () => {
  const wasm = new Uint8Array(readFileSync(new URL('../../../../../packages/game/src/afterglow/afterglow.wasm', import.meta.url)));
  const race = createRace(wasm, true);
  for (const turn of [4, 8]) {
    race.reset();
    const state = race.cars[0].state;
    state[0] = 38;
    state[3] = 45;
    state[10] = 4;
    for (let i = 0; i < 60; i++) race.tick(33 | turn);
    expect(state[13]).toBe(0);
    expect(state[1] * (turn === 4 ? -1 : 1)).toBeGreaterThan(0.62);
    for (let i = 0; i < 240; i++) race.tick(33);
    expect(Math.abs(state[1])).toBeLessThan(5);
    expect(Math.abs(state[2])).toBeLessThan(0.01);
  }
});
