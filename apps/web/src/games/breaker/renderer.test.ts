import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { BREAKER_BOARD as board, type BreakerPlayerView } from '@deshi/game';
import * as artwork from './artwork';
import { movePaddle } from './controls';
import { createBoardRenderer, projectBall } from './renderer';

const contactY = board.paddleY - board.radius;
const paddle = { paddleWidth: board.paddleWidth, twinX: null };
const shot = { id: 1, x: 127, y: contactY - 1, vx: 300, vy: 180 };

function flight(tick: number): BreakerPlayerView {
  return {
    ...paddle, id: 'a', level: 1, lives: 3, score: 0, combo: 0, status: 'active', serveMs: null,
    bricks: [1, 2], paddleX: 180, fireballMs: 0, twinMs: 0, wideMs: 0,
    balls: [{ id: 1, x: 127 + tick, y: 300 - 2 * tick, vx: 120, vy: -240 }],
    drops: [{ id: 1, boost: 'wide', x: 144, y: 140 + tick }],
  };
}

function renderer(reducedMotion = false) {
  const ctx = {
    setTransform() {}, drawImage() {}, fillRect() {},
    save() {}, beginPath() {}, rect() {}, clip() {}, restore() {},
  };
  const canvas = { width: 720, height: 960, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const globals = { matchMedia: () => ({ matches: reducedMotion }), document: { createElement: () => canvas } };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    onTestFinished(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  const sky = spyOn(artwork, 'skyline').mockReturnValue(canvas);
  const ball = spyOn(artwork, 'drawBall');
  const drop = spyOn(artwork, 'drawDrop');
  const wall = spyOn(artwork, 'drawWall');
  const paddle = spyOn(artwork, 'drawPaddle');
  onTestFinished(() => {
    for (const spy of [sky, ball, drop, wall, paddle]) spy.mockRestore();
  });
  return { ...createBoardRenderer(canvas, true), ball, drop, wall, paddle };
}

test('a mouse sweep redraws both paddles between frames without advancing flight or redrawing bricks', () => {
  const { draw, move, ball, paddle, wall } = renderer();
  const player = { ...flight(0), twinX: 180 };
  draw(player, 0, 0, true);
  draw(player, 0, 25, true);
  move({ x: 65, seenTick: 0 });
  move({ x: 253, seenTick: 0 });
  expect(paddle.mock.calls.slice(-4).map(call => call[1])).toEqual([295, 65, 107, 253]);
  expect(ball.mock.calls.slice(-3).map(call => call[2])).toEqual([294, 294, 294]);
  expect(wall).toHaveBeenCalledTimes(1);
  draw(player, 0, 50, true, { x: 253, seenTick: 0 });
  expect(ball.mock.calls.at(-1)![2]).toBeCloseTo(288);
});

test('a late server update does not stop or reverse straight flight', () => {
  const { draw, ball, drop } = renderer();
  const frames = [flight(0), flight(6), flight(12), flight(18)];
  // The first update arrives one display frame late, the second a full server update late.
  for (const [frame, tick] of [0, 0, 0, 0, 6, 6, 6, 6, 6, 12, 18].entries()) {
    draw(frames[tick / 6], tick, frame * 1000 / 60, true);
    expect(ball.mock.calls.at(-1)![2]).toBeCloseTo(300 - 4 * frame);
    if (frame >= 4) expect(drop.mock.calls.at(-1)![3]).toBeCloseTo(140 + 2 * frame);
  }
});

test('a duplicate snapshot preserves motion and projection stops during a stall', () => {
  const { draw, ball, drop } = renderer();
  draw(flight(0), 0, 0, true);
  draw(flight(6), 6, 50, true);
  const duplicate = flight(6);
  draw(duplicate, 6, 75, true);
  expect(drop.mock.calls.at(-1)![3]).toBeCloseTo(149);
  draw(duplicate, 6, 1000, true);
  expect(ball.mock.calls.at(-1)![2]).toBeCloseTo(264);
  draw(duplicate, 6, 1016, true);
  expect(ball).toHaveBeenCalledTimes(4);
  draw(flight(30), 30, 1050, true);
  expect(ball.mock.calls.at(-1)![2]).toBeCloseTo(240);
  draw(flight(6), 6, 1100, true);
  expect(ball.mock.calls.at(-1)![2]).toBeCloseTo(288);
});

test('the local paddle still moves while waiting to serve and a launch starts from the new position', () => {
  const { draw, ball } = renderer();
  const waiting = { ...flight(0), serveMs: 0, drops: [] };
  draw(waiting, 0, 0, true);
  draw(waiting, 0, 1000, true, { x: 133, seenTick: 0 });
  expect(ball.mock.calls.at(-1)![1]).toBe(133);
  draw(flight(6), 6, 1100, true);
  expect(ball.mock.calls.at(-1)![2]).toBe(288);
});

test.each([true, false])('the wall redraws only on brick or level changes (reduced motion %s)', reduced => {
  const { draw, wall } = renderer(reduced);
  const first = flight(0);
  draw(first, 0, 0, true);
  draw(first, 0, 16, true);
  draw(flight(6), 6, 50, true);
  expect(wall).toHaveBeenCalledTimes(1);
  draw({ ...flight(12), bricks: [1, 1] }, 12, 100, true);
  draw(flight(6), 6, 150, true);
  draw({ ...flight(12), level: 2 }, 12, 200, true);
  expect(wall).toHaveBeenCalledTimes(4);
});

test('projection stops both axes at contact instead of sliding across the paddle', () => {
  const contact = projectBall(shot, 50, paddle);
  expect(contact.y).toBe(contactY);
  expect(contact.x).toBeCloseTo(shot.x + shot.vx / shot.vy);
  expect(projectBall(shot, 6, paddle)).toEqual(contact);
  expect(projectBall({ ...shot, vy: -180 }, 50, paddle)).toEqual({ x: 142, y: shot.y - 9 });
});

test('only a paddle covering a pending return holds the ball at its original contact point', () => {
  const ball = { ...shot, y: contactY + 18, x: 215, paddleCrossing: { x: 185, tick: 31 } };
  const local = { x: 185, seenTick: 30 };
  const held = { x: 185, y: contactY };
  expect(projectBall(ball, 50, paddle, local)).toEqual(held);
  const moving = movePaddle(local, 193, 36, { ...paddle, balls: [ball] });
  expect(projectBall(ball, 50, paddle, moving)).toEqual(held);
  const away = movePaddle(moving, 70, 36, { ...paddle, balls: [ball] });
  const late = movePaddle(away, 185, 36, { ...paddle, balls: [ball] });
  expect(projectBall(ball, 50, paddle, late).y).toBeGreaterThan(contactY);
  expect(projectBall(ball, 50, paddle, { ...local, seenTick: 36 }).y).toBeGreaterThan(contactY);
  expect(projectBall(ball, 50, paddle, { ...local, x: 70 }).y).toBeGreaterThan(contactY);
  expect(projectBall(ball, 50, paddle).y).toBeGreaterThan(contactY);
  expect(projectBall(ball, 50, { ...paddle, twinX: 150 }, { ...local, x: board.width - 185 })).toEqual(held);
});
