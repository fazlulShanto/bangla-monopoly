import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { SkyRoom } from '@deshi/game/skybreak/protocol.ts';
import { AI, keys } from '@deshi/game/skybreak/simulation.ts';
import { createApp } from '../../index';
import { MemoryRoomStore } from '../../store';
import { SkyRooms } from './rooms';

const identity = () => randomBytes(16).toString('hex');
const engines = new WebAssembly.Module(new Uint8Array(readFileSync(new URL('../../../../../packages/game/src/skybreak/skybreak.wasm', import.meta.url))));

test('Skybreak validates private requests and separates race channels', async () => {
  const updates: string[] = [];
  const app = await createApp({
    store: new MemoryRoomStore(), host: '127.0.0.1', port: 0,
    realtime: {
      key: 'test', async ping() { return true; }, async publish(channels) { updates.push(...channels); },
      authorize(socketId, channel) { return { auth: socketId + ':' + channel }; },
    },
  });
  const api = 'http://127.0.0.1:' + app.port + '/api/';
  const host = identity(), guest = identity();
  const send = (token: string, cmd: object) => fetch(api + 'skybreak', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  async function ok(token: string, cmd: object): Promise<SkyRoom> {
    const response = await send(token, cmd);
    expect(response.status).toBe(200);
    return (await response.json() as { room: SkyRoom }).room;
  }
  const authorize = (token: string, channel: string) => fetch(api + 'pusher/auth', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token },
    body: new URLSearchParams({ socket_id: '123.456', channel_name: channel }),
  });
  try {
    const create = { op: 'create', name: 'Host', course: 1, model: 0, fill: false };
    expect((await send('', create)).status).toBe(400);
    expect((await send(host, { ...create, course: 3 })).status).toBe(400);
    const { code } = await ok(host, create);
    const channel = 'private-skybreak-' + code;
    expect((await authorize(guest, channel)).status).toBe(403);
    expect((await send(guest, { op: 'sync', code })).status).toBe(400);
    const start = { op: 'start', round: 0, code };
    expect((await send(host, start)).status).toBe(400);
    const lobby = await ok(guest, { op: 'join', code, name: 'Guest', model: 2 });
    expect(lobby.seat).toBe(1);
    expect(lobby.players.map(p => p.model)).toEqual([0, 2]);
    expect(JSON.stringify(lobby)).not.toContain(host);
    expect((await authorize(guest, channel)).status).toBe(200);
    expect((await authorize(guest, 'private-afterglow-' + code)).status).toBe(403);
    expect(updates).toContain(channel);
    expect((await send(guest, start)).status).toBe(400);
    await ok(host, { op: 'setup', round: 0, code, course: 2, fill: true });
    const grid = await ok(host, start);
    expect(grid.players).toHaveLength(6);
    expect(grid.players.filter(p => p.bot)).toHaveLength(4);
    expect(grid.course).toBe(2);
    expect(grid.state?.tick).toBe(0);
    const flight = { op: 'fly', code, round: 1, keys: keys.thrust, seq: 1 };
    expect((await send(guest, { ...flight, finish: 123 })).status).toBe(400);
    expect((await send(guest, { ...flight, keys: AI | keys.thrust })).status).toBe(400);
    expect((await ok(guest, flight)).start).toBe(grid.start);
    await ok(host, { op: 'leave', code });
    const transferred = await ok(guest, { op: 'sync', code });
    expect(transferred.host).toBe(1);
    expect(transferred.players[0].bot).toBe(true);
    expect((await authorize(host, channel)).status).toBe(403);
    await ok(guest, { op: 'leave', code });
    expect((await send(guest, { op: 'sync', code })).status).toBe(400);
  } finally {
    await app.close();
  }
});

test('two pilots share the same Blood result after a disconnect, and start a new round', () => {
  let now = 10000;
  const rooms = new SkyRooms(engines, undefined, () => now);
  const host = identity(), guest = identity();
  try {
    const { code } = rooms.handle(host, { op: 'create', course: 0, model: 1, fill: false, name: 'Host' })!;
    rooms.handle(guest, { op: 'join', code, name: 'Guest', model: 2 });
    const race = rooms.handle(host, { op: 'start', code, round: 0 })!;
    now = race.start;
    const move = { op: 'fly' as const, code, round: 1, keys: keys.thrust, seq: 1 };
    rooms.handle(host, move);
    rooms.handle(guest, move);
    now += 1000;
    const repeated = rooms.handle(host, { ...move, keys: 0 })!;
    expect(repeated.state?.controls[0]).toBe(keys.thrust);
    expect(repeated.state!.ships[0][2]).toBeGreaterThan(0);
    now += 2000;
    expect(rooms.handle(host, { ...move, seq: 2 })!.state!.controls[1]).toBe(AI);
    expect(rooms.handle(guest, { op: 'sync', code })!.seat).toBe(1);
    // Rejoining clears stale held keys until the pilot sends a fresh input.
    expect(rooms.handle(guest, { ...move, seq: 2 })!.state!.controls[1]).toBe(keys.thrust);
    for (let seq = 3; seq < 130; seq++) {
      now += 1000;
      const primary = rooms.handle(host, { ...move, seq })!;
      const peer = rooms.handle(guest, { ...move, seq })!;
      expect(primary.state).toEqual(peer.state);
      if (primary.end) break;
    }
    const result = rooms.handle(guest, { op: 'sync', code })!;
    expect(result.end).toBe(true);
    expect(result.state?.finish.every(Boolean)).toBe(true);
    expect(rooms.handle(host, { op: 'again', code, round: 1 })!.state).toBeNull();
    expect(rooms.handle(host, { op: 'start', code, round: 1 })!.round).toBe(2);
    expect(rooms.handle(guest, { ...move, seq: 900 })!.ack).toBe(0);
  } finally {
    rooms.close();
  }
});
