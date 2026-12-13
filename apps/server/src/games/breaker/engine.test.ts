import { describe, expect, test } from 'bun:test';
import {
  BREAKER_BOARD, BREAKER_BOOSTS, BREAKER_LEVELS, DEFAULT_BREAKER_SETTINGS, breakerBrickPosition,
  type BreakerBoost, type BreakerSettings,
} from '@deshi/game';
import { RuleError } from '../../game';
import {
  breakerGameSchema, breakerGameView, breakerSettingsSchema, controlBreaker, createBreakerGame,
  resignBreaker, stepBreaker, type BreakerState,
} from './engine';

const STEP = 1000 / 120;
const PLAYERS = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

function game(count = 1, settings: Partial<BreakerSettings> = {}, seed = 12345): BreakerState {
  return createBreakerGame(PLAYERS.slice(0, count), { ...DEFAULT_BREAKER_SETTINGS, ...settings }, seed);
}

function player(state: BreakerState, id = 'a') {
  const result = state.players.find(candidate => candidate.id === id);
  if (!result) throw new Error('Fixture player is missing.');
  return result;
}

function setLevel(state: BreakerState, level: number, id = 'a'): void {
  const board = player(state, id);
  board.level = level;
  board.bricks = BREAKER_LEVELS[level - 1]!.rows.join('').split('').map(Number);
  board.destroyed = 0;
  board.paddleHits = 0;
}

function flying(state: BreakerState, input: { x?: number; y?: number; vx?: number; vy?: number; id?: string } = {}): void {
  const board = player(state, input.id);
  board.serveMs = null;
  board.balls = [{
    id: board.nextBallId++, x: input.x ?? 180, y: input.y ?? 300,
    vx: input.vx ?? 90, vy: input.vy ?? -250,
  }];
}

function brickHit(state: BreakerState, brick: number, id = 'a', distance = 1): void {
  const position = breakerBrickPosition(brick);
  flying(state, {
    id, x: position.x + BREAKER_BOARD.brickWidth / 2,
    y: position.y + BREAKER_BOARD.brickHeight + BREAKER_BOARD.radius + distance, vx: 0, vy: -300,
  });
}

function loseBall(state: BreakerState, id = 'a'): void {
  flying(state, { id, x: 10, y: BREAKER_BOARD.height + BREAKER_BOARD.radius + 0.1, vx: 0, vy: 270 });
}

function fallingBoost(state: BreakerState, boost: BreakerBoost, id = 'a', x?: number): void {
  const board = player(state, id);
  board.drops.push({ id: board.nextDropId++, boost, x: x ?? board.paddleX, y: BREAKER_BOARD.paddleY - BREAKER_BOARD.dropRadius });
}

function withoutIdentity(state: BreakerState) {
  const { id: _id, ...data } = state;
  return data;
}

describe('Brick Breaker creation and persistence', () => {
  test('creates equal, independent boards for one through three players', () => {
    for (let count = 1; count <= 3; count += 1) {
      const state = game(count);
      expect(breakerGameSchema.safeParse(state).success).toBe(true);
      expect(state.players).toHaveLength(count);
      expect(state.players.every(board => board.lives === 5 && board.level === 1 && board.score === 0)).toBe(true);
      expect(state.players.every(board => board.serveMs === (count === 1 ? 0 : 3000))).toBe(true);
      expect(state.players.every(board => board.bricks.join('') === BREAKER_LEVELS[0].rows.join(''))).toBe(true);
      if (count > 1) {
        player(state).bricks[0] = 0;
        expect(player(state, 'b').bricks[0]).toBe(1);
      }
    }
  });

  test('validates seats and settings, including intentionally disabled boosts', () => {
    expect(() => createBreakerGame([], DEFAULT_BREAKER_SETTINGS, 1)).toThrow(RuleError);
    expect(() => createBreakerGame([...PLAYERS, { id: 'd' }], DEFAULT_BREAKER_SETTINGS, 1)).toThrow(RuleError);
    expect(() => createBreakerGame([{ id: 'a' }, { id: 'a' }], DEFAULT_BREAKER_SETTINGS, 1)).toThrow(RuleError);
    expect(() => game(1, { lives: 4 as 3 })).toThrow(RuleError);
    expect(breakerSettingsSchema.safeParse({ ...DEFAULT_BREAKER_SETTINGS, boosts: ['wide', 'wide'] }).success).toBe(false);
    expect(breakerSettingsSchema.safeParse({ ...DEFAULT_BREAKER_SETTINGS, boosts: [] }).success).toBe(true);
    expect(withoutIdentity(game(3, {}, 812))).toEqual(withoutIdentity(game(3, {}, 812)));
  });

  test('public views are isolated and omit internal seed, timers, and counters', () => {
    const state = game(2);
    const view = breakerGameView(state);
    expect(Object.keys(view)).not.toContain('seed');
    expect(Object.keys(view)).not.toContain('settings');
    expect(Object.keys(view)).not.toContain('accumulatorMs');
    expect(Object.keys(view.players[0]!)).not.toContain('nextBallId');
    view.players[0]!.bricks[0] = 0;
    view.players[0]!.balls[0]!.x = 25;
    expect(player(state).bricks[0]).toBe(1);
    expect(player(state).balls[0]!.x).toBe(180);
    const stored = breakerGameSchema.parse(JSON.parse(JSON.stringify(state)));
    expect(stored).toEqual(state);
    expect(breakerGameSchema.safeParse({ ...state, secret: 'extra' }).success).toBe(false);
    expect(breakerGameSchema.safeParse({ ...state, players: [{ ...player(state), balls: [{ ...player(state).balls[0], x: Infinity }] }] }).success).toBe(false);
    expect(breakerGameSchema.safeParse({ ...state, players: [{ ...player(state), bricks: [2] }] }).success).toBe(false);
  });
});

describe('Brick Breaker controls and clock', () => {
  test('solo waits for a click and the ball follows its paddle before launch', () => {
    const state = game();
    stepBreaker(state, 5000);
    expect(player(state).serveMs).toBe(0);
    expect(player(state).balls[0]!.vy).toBe(0);
    controlBreaker(state, 'a', -100, false);
    expect(player(state).paddleX).toBe(BREAKER_BOARD.paddleWidth / 2);
    expect(player(state).balls[0]!.x).toBe(player(state).paddleX);
    controlBreaker(state, 'a', 330, true);
    expect(player(state).serveMs).toBeNull();
    expect(player(state).balls[0]!.vy).toBeLessThan(0);
    expect(Math.hypot(player(state).balls[0]!.vx, player(state).balls[0]!.vy)).toBeCloseTo(270);
    expect(() => controlBreaker(state, 'stranger', 200, false)).toThrow(RuleError);
    expect(() => controlBreaker(state, 'a', NaN, false)).toThrow(RuleError);
  });

  test('multiplayer cannot skip the equal countdown and launches without further input', () => {
    const state = game(3);
    controlBreaker(state, 'a', 180, true);
    expect(player(state).serveMs).toBe(3000);
    stepBreaker(state, 2900);
    expect(state.players.every(board => (board.serveMs ?? 0) > 0)).toBe(true);
    stepBreaker(state, 100);
    expect(state.players.every(board => board.serveMs === null)).toBe(true);
    expect(player(state).balls).toEqual(player(state, 'b').balls);
    expect(player(state, 'b').balls).toEqual(player(state, 'c').balls);
  });

  test('the fixed clock preserves fractions and produces the same simulation across elapsed-time batches', () => {
    const one = game(2);
    const many = structuredClone(one);
    stepBreaker(one, 5);
    expect(one.tick).toBe(0);
    stepBreaker(one, 5);
    expect(one.tick).toBe(1);
    stepBreaker(one, 3990);
    for (let index = 0; index < 400; index += 1) stepBreaker(many, 10);
    expect(one.tick).toBe(many.tick);
    expect(breakerGameView(one)).toEqual(breakerGameView(many));
    expect(one.accumulatorMs).toBeCloseTo(many.accumulatorMs, 6);
    expect(() => stepBreaker(one, -1)).toThrow(RuleError);
    expect(() => stepBreaker(one, Infinity)).toThrow(RuleError);
  });

  test('pause freezes the clock, ball, effects, and controls while allowing resignation', () => {
    const state = game();
    controlBreaker(state, 'a', 180, true);
    player(state).wideMs = 2000;
    state.paused = true;
    const snapshot = structuredClone(state);
    stepBreaker(state, 3000);
    controlBreaker(state, 'a', 50, true);
    expect(state).toEqual(snapshot);
    resignBreaker(state, 'a');
    expect(state.status).toBe('finished');
    expect(state.paused).toBe(false);
    expect(state.winnerId).toBeNull();
  });
});

describe('Brick Breaker physics and scoring', () => {
  test('a paddle move one frame behind the ball still saves the life', () => {
    const state = game();
    const board = player(state);
    flying(state, { x: 80, y: BREAKER_BOARD.paddleY - BREAKER_BOARD.radius - 2, vx: 0, vy: 260 });
    const shown = breakerGameView(state).players[0]!.balls[0]!;
    stepBreaker(state, 50);
    controlBreaker(state, board.id, shown.x, false);
    stepBreaker(state, 250);
    expect(board.lives).toBe(5);
    expect(board.paddleHits).toBe(1);
    expect(board.balls[0]!.vy).toBeLessThan(0);
  });

  test('a fast return uses the point the player saw, even after a wall bounce and a checkpoint', () => {
    const state = game(2);
    flying(state, { x: 348, y: 431, vx: 340, vy: 340 });
    const shown = breakerGameView(state);
    stepBreaker(state, 100);
    const restored = breakerGameSchema.parse(structuredClone(state));
    const board = player(restored);
    expect(board.balls[0]!.vy).toBePositive();
    // On the displayed frame the ball lands near the right tip of the paddle.
    // It has since bounced off the wall and passed below the paddle.
    controlBreaker(restored, board.id, 310, false, shown.tick);
    stepBreaker(restored, 150);
    expect(board.lives).toBe(5);
    expect(board.paddleHits).toBe(1);
    expect(board.balls[0]!.vy).toBeNegative();
    expect(Math.abs(board.balls[0]!.vx)).toBeGreaterThan(200);
    expect(player(restored, 'b').paddleHits).toBe(0);
  });

  test('a missed ball cannot be rescued after seeing it pass or by replaying a stale frame', () => {
    for (const delay of [100, 150]) {
      const state = game();
      flying(state, { x: 80, y: 431, vx: 0, vy: 260 });
      stepBreaker(state, delay);
      const seenTick = delay === 100 ? state.tick : 0;
      controlBreaker(state, 'a', 80, false, seenTick);
      stepBreaker(state, 250);
      expect(player(state).lives).toBe(4);
      expect(player(state).paddleHits).toBe(0);
    }
  });

  test('descending balls can clip the outer edge or enter from the side of a twin paddle', () => {
    const state = game();
    const board = player(state);
    board.twinMs = 1000;
    controlBreaker(state, 'a', 70, false);
    const edge = board.twinX! - board.paddleWidth / 2 - BREAKER_BOARD.radius;
    flying(state, { x: edge + 0.5, y: 431, vx: 0, vy: 260 });
    stepBreaker(state, STEP);
    expect(board.paddleHits).toBe(1);
    flying(state, { x: edge - 4, y: 431, vx: 300, vy: 160 });
    stepBreaker(state, 25);
    expect(board.paddleHits).toBe(2);
    expect(board.balls[0]!.vy).toBeNegative();
  });

  test('a ball just outside the paddle falls through and a rising ball cannot hit twice', () => {
    const state = game();
    const board = player(state);
    flying(state, { x: board.paddleX + board.paddleWidth / 2 + BREAKER_BOARD.radius + 0.1, y: 431, vx: 0, vy: 260 });
    stepBreaker(state, 250);
    expect(board.lives).toBe(4);
    flying(state, { y: BREAKER_BOARD.paddleY, vx: 0, vy: -260 });
    stepBreaker(state, 50);
    expect(board.paddleHits).toBe(0);
    expect(board.balls[0]!.vy).toBe(-260);
  });

  test('walls and the paddle return balls at useful angles without losing speed', () => {
    const state = game();
    flying(state, { x: 180, y: BREAKER_BOARD.paddleY - BREAKER_BOARD.radius - 0.5, vx: 0, vy: 270 });
    player(state).combo = 7;
    stepBreaker(state, STEP);
    const ball = player(state).balls[0]!;
    expect(ball.vy).toBeLessThan(-200);
    expect(Math.abs(ball.vx)).toBeGreaterThan(40);
    expect(player(state).combo).toBe(0);
    expect(Math.hypot(ball.vx, ball.vy)).toBeGreaterThan(270);
    flying(state, { x: BREAKER_BOARD.radius + 0.1, y: 300, vx: -270, vy: 0 });
    stepBreaker(state, STEP);
    expect(player(state).balls[0]!.vx).toBeGreaterThan(0);
    expect(Math.abs(player(state).balls[0]!.vy)).toBeGreaterThan(100);
    expect(player(state).balls[0]!.x).toBeGreaterThanOrEqual(BREAKER_BOARD.radius);
  });

  test('armored bricks need two hits and consecutive destructions earn combos', () => {
    const state = game();
    setLevel(state, 2);
    const board = player(state);
    const armor = board.bricks.findIndex(hp => hp === 2);
    board.bricks = board.bricks.map((hp, index) => index === armor || index === 0 ? hp : 0);
    brickHit(state, armor);
    stepBreaker(state, STEP);
    expect(board.bricks[armor]).toBe(1);
    expect(board.score).toBe(25);
    expect(board.combo).toBe(0);
    brickHit(state, armor);
    stepBreaker(state, STEP);
    expect(board.bricks[armor]).toBe(0);
    expect(board.score).toBe(185);
    expect(board.combo).toBe(1);
    expect(board.drops[0]?.boost).toBe('multiball');
    expect(board.balls[0]!.vy).toBeGreaterThan(0);
  });

  test('brick destruction increases the combo multiplier and does not change a rival board', () => {
    const state = game(2);
    const rival = structuredClone(player(state, 'b'));
    player(state).combo = 4;
    brickHit(state, 37);
    stepBreaker(state, STEP);
    expect(player(state).combo).toBe(5);
    expect(player(state).score).toBe(200);
    expect(player(state, 'b').bricks).toEqual(rival.bricks);
    expect(player(state, 'b').score).toBe(0);
    expect(player(state, 'b').lives).toBe(5);
  });

  test('losing one of several balls costs no life, and losing the last ball starts a fresh serve', () => {
    const state = game();
    loseBall(state);
    const board = player(state);
    board.balls.push({ id: board.nextBallId++, x: 180, y: 300, vx: 80, vy: -240 });
    stepBreaker(state, STEP);
    expect(board.lives).toBe(5);
    expect(board.balls).toHaveLength(1);
    board.wideMs = 5000;
    board.fireballMs = 5000;
    loseBall(state);
    stepBreaker(state, STEP);
    expect(board.lives).toBe(4);
    expect(board.serveMs).toBe(0);
    expect(board.balls).toHaveLength(1);
    expect(board.balls[0]!.vy).toBe(0);
    expect(board.wideMs).toBe(0);
    expect(board.fireballMs).toBe(0);
    expect(board.paddleWidth).toBe(BREAKER_BOARD.paddleWidth);
  });

  test('a multiplayer life loss resumes automatically after two seconds', () => {
    const state = game(2);
    loseBall(state);
    stepBreaker(state, STEP);
    expect(player(state).serveMs).toBe(2000);
    stepBreaker(state, 2000);
    expect(player(state).serveMs).toBeNull();
    expect(player(state).balls[0]!.vy).toBeLessThan(0);
  });
});

describe('Brick Breaker falling boosts', () => {
  test('the first destroyed brick gives an enabled early boost and equal boards have equal seeded drops', () => {
    const state = game(2, { drops: 'rare' });
    brickHit(state, 37, 'a');
    brickHit(state, 37, 'b');
    stepBreaker(state, STEP);
    expect(player(state).drops).toEqual(player(state, 'b').drops);
    expect(player(state).drops[0]?.boost).toBe('multiball');
    const wideOnly = game(1, { boosts: ['wide'] });
    brickHit(wideOnly, 37);
    stepBreaker(wideOnly, STEP);
    expect(player(wideOnly).drops[0]?.boost).toBe('wide');
    const disabled = game(1, { boosts: [] });
    brickHit(disabled, 37);
    stepBreaker(disabled, STEP);
    expect(player(disabled).drops).toHaveLength(0);
  });

  test('multiball adds distinct moving balls and caps their count at six', () => {
    const state = game();
    flying(state);
    for (let index = 0; index < 6; index += 1) fallingBoost(state, 'multiball');
    stepBreaker(state, STEP);
    const board = player(state);
    expect(board.balls).toHaveLength(6);
    expect(new Set(board.balls.map(ball => ball.id)).size).toBe(6);
    expect(board.balls.every(ball => ball.vy < 0 && Math.abs(ball.vx) > 0)).toBe(true);
    expect(board.drops).toHaveLength(0);
    expect(board.score).toBe(300);
    expect(breakerGameSchema.safeParse(state).success).toBe(true);
  });

  test('wide and twin paddles catch balls and drops, then expire cleanly', () => {
    const state = game();
    flying(state);
    controlBreaker(state, 'a', 70, false);
    fallingBoost(state, 'wide');
    fallingBoost(state, 'twin');
    stepBreaker(state, STEP);
    const board = player(state);
    expect(board.paddleWidth).toBeGreaterThan(BREAKER_BOARD.paddleWidth);
    expect(board.twinX).toBe(290);
    expect(board.wideMs).toBe(15000);
    expect(board.twinMs).toBe(15000);
    flying(state, { x: board.twinX!, y: BREAKER_BOARD.paddleY - BREAKER_BOARD.radius - 1, vx: 0, vy: 270 });
    fallingBoost(state, 'fireball', 'a', board.twinX!);
    stepBreaker(state, STEP);
    expect(board.balls[0]!.vy).toBeLessThan(0);
    expect(board.fireballMs).toBe(12000);
    board.twinMs = 1;
    board.wideMs = 1;
    stepBreaker(state, STEP);
    expect(board.twinX).toBeNull();
    expect(board.paddleWidth).toBe(BREAKER_BOARD.paddleWidth);
  });

  test('fireballs pass through armored bricks and keep traveling in the same direction', () => {
    const state = game();
    setLevel(state, 2);
    const board = player(state);
    const armor = board.bricks.findIndex(hp => hp === 2);
    board.bricks = board.bricks.map((hp, index) => index === armor || index === 0 ? hp : 0);
    board.fireballMs = 1000;
    brickHit(state, armor);
    stepBreaker(state, STEP);
    expect(board.bricks[armor]).toBe(0);
    expect(board.balls[0]!.vy).toBeLessThan(0);
    expect(board.combo).toBe(1);
    expect(board.score).toBe(160);
  });

  test('all boosts are selectable, refresh within bounds, and never create more than six drops', () => {
    for (const boost of BREAKER_BOOSTS) {
      const state = game(1, { boosts: [boost], drops: 'frequent' });
      flying(state);
      for (let index = 0; index < 6; index += 1) fallingBoost(state, boost);
      stepBreaker(state, STEP);
      expect(breakerGameSchema.safeParse(state).success).toBe(true);
      expect(player(state).fireballMs).toBeLessThanOrEqual(24000);
      expect(player(state).twinMs).toBeLessThanOrEqual(30000);
      expect(player(state).wideMs).toBeLessThanOrEqual(30000);
    }
    const state = game();
    flying(state);
    for (let index = 0; index < 6; index += 1) {
      player(state).drops.push({ id: player(state).nextDropId++, boost: 'wide', x: 10, y: 100 });
    }
    brickHit(state, 37);
    stepBreaker(state, STEP);
    expect(player(state).drops).toHaveLength(6);
  });
});

describe('Brick Breaker level and match results', () => {
  test('clearing a level adds a life and bonus, loads the next pattern, and resets boosts', () => {
    const state = game();
    const board = player(state);
    board.bricks = board.bricks.map((hp, index) => index === 37 ? hp : 0);
    board.fireballMs = 1000;
    brickHit(state, 37);
    stepBreaker(state, STEP);
    expect(board.level).toBe(2);
    expect(board.lives).toBe(6);
    expect(board.score).toBe(1100);
    expect(board.bricks.join('')).toBe(BREAKER_LEVELS[1].rows.join(''));
    expect(board.serveMs).toBe(0);
    expect(board.combo).toBe(0);
    expect(board.fireballMs).toBe(0);
    expect(board.drops).toHaveLength(0);
    expect(breakerGameSchema.safeParse(state).success).toBe(true);
  });

  test('the first final clear wins using collision time rather than player iteration or score', () => {
    const state = game(2);
    for (const id of ['a', 'b']) {
      setLevel(state, 5, id);
      const board = player(state, id);
      board.bricks = board.bricks.map((hp, index) => index === 80 ? hp : 0);
      board.fireballMs = 1000;
    }
    player(state).score = 10000;
    brickHit(state, 80, 'a', 1.5);
    brickHit(state, 80, 'b', 0.5);
    stepBreaker(state, STEP);
    expect(state.status).toBe('finished');
    expect(state.winnerId).toBe('b');
    expect(player(state).status).toBe('cleared');
    expect(player(state, 'b').status).toBe('cleared');
    expect(breakerGameSchema.safeParse(state).success).toBe(true);
    const snapshot = structuredClone(state);
    stepBreaker(state, 5000);
    controlBreaker(state, 'b', 50, true);
    expect(state).toEqual(snapshot);
  });

  test('identical final clears draw, while a solo final clear wins', () => {
    for (const count of [1, 2]) {
      const state = game(count);
      for (const board of state.players) {
        setLevel(state, 5, board.id);
        board.bricks = board.bricks.map((hp, index) => index === 80 ? hp : 0);
        board.fireballMs = 1000;
        brickHit(state, 80, board.id);
      }
      stepBreaker(state, STEP);
      expect(state.status).toBe('finished');
      expect(state.winnerId).toBe(count === 1 ? 'a' : null);
    }
  });

  test('when all balls are lost, the highest score wins and resigned scores are excluded', () => {
    const state = game(3);
    player(state).score = 100;
    player(state, 'b').score = 200;
    player(state, 'c').score = 9000;
    resignBreaker(state, 'c');
    expect(state.status).toBe('playing');
    for (const id of ['a', 'b']) { player(state, id).lives = 1; loseBall(state, id); }
    stepBreaker(state, STEP);
    expect(state.status).toBe('finished');
    expect(state.winnerId).toBe('b');
    expect(player(state, 'c').status).toBe('resigned');
    expect(breakerGameSchema.safeParse(state).success).toBe(true);
  });

  test('equal exhausted runs draw, solo exhaustion loses, and all resignations have no winner', () => {
    for (const count of [1, 2]) {
      const state = game(count);
      for (const board of state.players) { board.lives = 1; loseBall(state, board.id); }
      stepBreaker(state, STEP);
      expect(state.status).toBe('finished');
      expect(state.winnerId).toBeNull();
    }
    const resigned = game(3);
    for (const board of resigned.players) resignBreaker(resigned, board.id);
    expect(resigned.status).toBe('finished');
    expect(resigned.winnerId).toBeNull();
  });

  test('equal scores use level progress and destroyed bricks before declaring a draw', () => {
    const state = game(2);
    player(state).score = 500;
    player(state, 'b').score = 500;
    player(state, 'b').destroyed = 2;
    for (const board of state.players) { board.lives = 1; loseBall(state, board.id); }
    stepBreaker(state, STEP);
    expect(state.winnerId).toBe('b');
  });
});
