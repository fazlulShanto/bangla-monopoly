import { expect, test } from 'bun:test';
import { BREAKER_BOARD as board } from '@deshi/game';
import { movePaddle } from './controls';
import { projectBall } from './renderer';

const contactY = board.paddleY - board.radius;
const paddle = { paddleWidth: board.paddleWidth, twinX: null };
const shot = { id: 1, x: 127, y: contactY - 1, vx: 300, vy: 180 };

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
