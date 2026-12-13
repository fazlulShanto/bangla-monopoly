import {
  BREAKER_BOARD, BREAKER_BOOSTS, BREAKER_LEVELS, breakerBrickPosition, breakerPaddleAt,
  type BreakerBall, type BreakerBoost, type BreakerGameView, type BreakerPlayerView, type BreakerSettings,
} from '@deshi/game';
import { z } from 'zod';
import { RuleError } from '../../game';

const STEP_MS = 1000 / 120;
const STEP_SECONDS = STEP_MS / 1000;
const MAX_BALLS = 6;
const MAX_DROPS = 6;
const INITIAL_COUNTDOWN_MS = 3000;
const SERVE_COUNTDOWN_MS = 2000;
const EPSILON = 0.000001;
const SEPARATION = 0.01;
const WIDE_WIDTH = Math.round(BREAKER_BOARD.paddleWidth * 1.55);
const { width: WIDTH, height: HEIGHT, radius: RADIUS, paddleY: PADDLE_Y } = BREAKER_BOARD;
const CONTACT_Y = PADDLE_Y - RADIUS;
const PADDLE_BOTTOM = PADDLE_Y + BREAKER_BOARD.paddleHeight;
const INPUT_GRACE_TICKS = Math.round(100 / STEP_MS);

export const breakerSettingsSchema = z.object({
  lives: z.union([z.literal(3), z.literal(5), z.literal(7)]),
  speed: z.enum(['relaxed', 'classic', 'turbo']),
  drops: z.enum(['rare', 'normal', 'frequent']),
  boosts: z.array(z.enum(BREAKER_BOOSTS)).max(BREAKER_BOOSTS.length)
    .refine(boosts => new Set(boosts).size === boosts.length, 'Choose each boost only once.'),
}).strict();

const ballSchema = z.object({
  id: z.number().int().positive(),
  x: z.number().min(-RADIUS).max(WIDTH + RADIUS),
  y: z.number().min(-RADIUS).max(HEIGHT + RADIUS * 2),
  vx: z.number().min(-1000).max(1000),
  vy: z.number().min(-1000).max(1000),
  paddleCrossing: z.object({
    tick: z.number().int().nonnegative(), x: z.number().min(0).max(WIDTH),
  }).strict().optional(),
}).strict();
const dropSchema = z.object({
  id: z.number().int().positive(), boost: z.enum(BREAKER_BOOSTS),
  x: z.number().min(0).max(WIDTH), y: z.number().min(0).max(HEIGHT + BREAKER_BOARD.dropRadius),
}).strict();
const playerSchema = z.object({
  id: z.string().min(1).max(100),
  level: z.number().int().min(1).max(BREAKER_LEVELS.length),
  lives: z.number().int().min(0).max(9), score: z.number().int().nonnegative(), combo: z.number().int().nonnegative(),
  status: z.enum(['active', 'out', 'resigned', 'cleared']),
  serveMs: z.number().min(0).max(INITIAL_COUNTDOWN_MS).nullable(),
  bricks: z.array(z.number().int().min(0).max(2)).min(1).max(81),
  balls: z.array(ballSchema).max(MAX_BALLS), drops: z.array(dropSchema).max(MAX_DROPS),
  paddleX: z.number().min(0).max(WIDTH),
  paddleWidth: z.number().min(BREAKER_BOARD.paddleWidth).max(WIDE_WIDTH),
  twinX: z.number().min(0).max(WIDTH).nullable(),
  fireballMs: z.number().min(0).max(24000), twinMs: z.number().min(0).max(30000), wideMs: z.number().min(0).max(30000),
  round: z.number().int().nonnegative(), paddleHits: z.number().int().nonnegative(), destroyed: z.number().int().nonnegative(),
  nextBallId: z.number().int().positive(), nextDropId: z.number().int().positive(),
  finishedAtMs: z.number().nonnegative().nullable(),
}).strict();

export const breakerGameSchema = z.object({
  id: z.string().uuid(), status: z.enum(['playing', 'finished']), paused: z.boolean(),
  tick: z.number().int().nonnegative(), accumulatorMs: z.number().min(0).max(STEP_MS),
  seed: z.number().int().min(0).max(0xffffffff), settings: breakerSettingsSchema,
  players: z.array(playerSchema).min(1).max(3), winnerId: z.string().nullable(),
}).strict().superRefine((game, context) => {
  if (new Set(game.players.map(player => player.id)).size !== game.players.length) {
    context.addIssue({ code: 'custom', path: ['players'], message: 'Each player needs a unique seat.' });
  }
  if (game.status === 'playing' && game.winnerId !== null) {
    context.addIssue({ code: 'custom', path: ['winnerId'], message: 'A playing game cannot have a winner.' });
  }
  if (game.winnerId !== null && !game.players.some(player => player.id === game.winnerId && player.status !== 'resigned')) {
    context.addIssue({ code: 'custom', path: ['winnerId'], message: 'The winner must have a non-resigned seat.' });
  }
  for (const [index, player] of game.players.entries()) {
    const pattern = levelBricks(player.level);
    if (player.bricks.length !== pattern.length || player.bricks.some((hp, brick) => hp > (pattern[brick] ?? 0))) {
      context.addIssue({ code: 'custom', path: ['players', index, 'bricks'], message: 'The bricks must belong to this level.' });
    }
    if (new Set(player.balls.map(ball => ball.id)).size !== player.balls.length) {
      context.addIssue({ code: 'custom', path: ['players', index, 'balls'], message: 'Ball IDs must be unique.' });
    }
    if (new Set(player.drops.map(drop => drop.id)).size !== player.drops.length) {
      context.addIssue({ code: 'custom', path: ['players', index, 'drops'], message: 'Drop IDs must be unique.' });
    }
  }
});

export type BreakerState = z.infer<typeof breakerGameSchema>;
type BreakerPlayer = BreakerState['players'][number];
type Collision = {
  time: number; nx: number; ny: number;
  kind: 'wall' | 'paddle' | 'brick'; brick?: number; paddleX?: number;
};

function levelBricks(level: number): number[] {
  const pattern = BREAKER_LEVELS[level - 1];
  if (!pattern) throw new RuleError('This Brick Breaker level does not exist.');
  return pattern.rows.join('').split('').map(Number);
}

// Regular brick rewards use the shared seed; each board also gets an opening boost.
function hash(seed: number, value: number): number {
  let result = (seed ^ Math.imul(value + 1, 0x9e3779b1)) >>> 0;
  result = Math.imul(result ^ (result >>> 16), 0x21f0aaad) >>> 0;
  result = Math.imul(result ^ (result >>> 15), 0x735a2d97) >>> 0;
  return (result ^ (result >>> 15)) >>> 0;
}

function playerIn(game: BreakerState, playerId: string): BreakerPlayer {
  const player = game.players.find(candidate => candidate.id === playerId);
  if (!player) throw new RuleError('This player has no seat in Brick Breaker.');
  return player;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function updatePaddles(player: BreakerPlayer): void {
  player.paddleWidth = player.wideMs > 0 ? WIDE_WIDTH : BREAKER_BOARD.paddleWidth;
  player.paddleX = clamp(player.paddleX, player.paddleWidth / 2, WIDTH - player.paddleWidth / 2);
  player.twinX = player.twinMs > 0 ? WIDTH - player.paddleX : null;
  if (player.serveMs !== null) {
    const ball = player.balls[0];
    if (ball) { ball.x = player.paddleX; ball.y = PADDLE_Y - RADIUS - 1; }
  }
}

function resetEffects(player: BreakerPlayer): void {
  player.fireballMs = 0;
  player.twinMs = 0;
  player.wideMs = 0;
  updatePaddles(player);
}

function prepareServe(game: BreakerState, player: BreakerPlayer, initial = false): void {
  player.combo = 0;
  player.drops = [];
  resetEffects(player);
  player.serveMs = game.players.length === 1 ? 0 : initial ? INITIAL_COUNTDOWN_MS : SERVE_COUNTDOWN_MS;
  player.round += 1;
  player.balls = [{ id: player.nextBallId++, x: player.paddleX, y: PADDLE_Y - RADIUS - 1, vx: 0, vy: 0 }];
}

export function createBreakerGame(players: readonly { id: string }[], settings: BreakerSettings, seed: number): BreakerState {
  if (players.length < 1 || players.length > 3) throw new RuleError('Brick Breaker needs 1–3 players.');
  if (players.some(player => !player.id) || new Set(players.map(player => player.id)).size !== players.length) {
    throw new RuleError('Each player needs a unique seat.');
  }
  const parsed = breakerSettingsSchema.safeParse(settings);
  if (!parsed.success) throw new RuleError('Choose valid Brick Breaker settings.');
  const game: BreakerState = {
    id: crypto.randomUUID(), status: 'playing', paused: false, tick: 0, accumulatorMs: 0,
    seed: seed >>> 0, settings: { ...parsed.data, boosts: BREAKER_BOOSTS.filter(boost => parsed.data.boosts.includes(boost)) },
    players: players.map(player => ({
      id: player.id, level: 1, lives: settings.lives, score: 0, combo: 0, status: 'active',
      serveMs: null, bricks: levelBricks(1), balls: [], drops: [],
      paddleX: WIDTH / 2, paddleWidth: BREAKER_BOARD.paddleWidth, twinX: null,
      fireballMs: 0, twinMs: 0, wideMs: 0,
      round: 0, paddleHits: 0, destroyed: 0, nextBallId: 1, nextDropId: 1, finishedAtMs: null,
    })),
    winnerId: null,
  };
  for (const player of game.players) prepareServe(game, player, true);
  return game;
}

function targetSpeed(game: BreakerState, player: BreakerPlayer): number {
  const base = { relaxed: 220, classic: 270, turbo: 315 }[game.settings.speed];
  const progress = Math.min(0.26, player.paddleHits * 0.008 + player.destroyed * 0.002);
  return Math.min(560, (base + (player.level - 1) * 22) * (1 + progress));
}

function setVelocity(ball: BreakerBall, speed: number, vx: number, vy: number): void {
  const magnitude = Math.hypot(vx, vy);
  const ratio = clamp(magnitude > 0 ? Math.abs(vx) / magnitude : 0.32, 0.16, 0.90);
  ball.vx = (vx < 0 ? -1 : vx > 0 ? 1 : ball.id % 2 ? 1 : -1) * ratio * speed;
  ball.vy = (vy > 0 ? 1 : -1) * Math.sqrt(1 - ratio * ratio) * speed;
}

function launch(game: BreakerState, player: BreakerPlayer): void {
  if (player.serveMs !== 0) return;
  const ball = player.balls[0];
  if (!ball) return;
  const value = hash(game.seed, player.level * 100 + player.round);
  const ratio = 0.28 + (value % 13) / 100;
  setVelocity(ball, targetSpeed(game, player), (value & 1 ? 1 : -1) * ratio, -Math.sqrt(1 - ratio * ratio));
  player.serveMs = null;
}

function bounceOffPaddle(game: BreakerState, player: BreakerPlayer, ball: BreakerBall, center: number): void {
  delete ball.paddleCrossing;
  player.combo = 0;
  player.paddleHits += 1;
  const offset = clamp((ball.x - center) / (player.paddleWidth / 2), -1, 1);
  const angle = offset * Math.PI * 0.36;
  setVelocity(ball, targetSpeed(game, player), Math.sin(angle), -Math.cos(angle));
  ball.y = CONTACT_Y;
}

export function controlBreaker(game: BreakerState, playerId: string, x: number, shouldLaunch: boolean, seenTick?: number): void {
  const player = playerIn(game, playerId);
  if (!Number.isFinite(x)) throw new RuleError('The paddle position must be a finite number.');
  if (game.status !== 'playing' || game.paused || player.status !== 'active') return;
  player.paddleX = clamp(x, player.paddleWidth / 2, WIDTH - player.paddleWidth / 2);
  updatePaddles(player);
  if (shouldLaunch && player.serveMs === 0) launch(game, player);
  // A move can arrive after the server stepped past the frame the player saw.
  // Only the server's recorded crossing can turn that move into a return.
  for (const ball of player.balls) {
    const crossing = ball.paddleCrossing;
    if (!crossing || ball.vy <= 0 || seenTick === undefined || seenTick >= crossing.tick) continue;
    const center = breakerPaddleAt(crossing.x, player.paddleX, player);
    if (center === null) continue;
    ball.x = crossing.x;
    bounceOffPaddle(game, player, ball, center);
  }
}

function finishIfNeeded(game: BreakerState): void {
  const cleared = game.players.filter(player => player.status === 'cleared');
  let winner: BreakerPlayer | undefined;
  if (cleared.length > 0) {
    const ranking = cleared.sort((a, b) => (a.finishedAtMs ?? Infinity) - (b.finishedAtMs ?? Infinity) || b.score - a.score);
    const first = ranking[0];
    const second = ranking[1];
    const tied = first && second && Math.abs((first.finishedAtMs ?? 0) - (second.finishedAtMs ?? 0)) < EPSILON && first.score === second.score;
    if (!tied) winner = first;
  } else {
    if (game.players.some(player => player.status === 'active')) return;
    const ranking = game.players.filter(player => player.status !== 'resigned')
      .sort((a, b) => b.score - a.score || b.level - a.level || b.destroyed - a.destroyed);
    const first = ranking[0];
    const second = ranking[1];
    const tied = first && second && first.score === second.score && first.level === second.level && first.destroyed === second.destroyed;
    if (game.players.length > 1 && !tied) winner = first;
  }
  game.status = 'finished';
  game.winnerId = winner?.id ?? null;
  game.paused = false;
  game.accumulatorMs = 0;
}

export function resignBreaker(game: BreakerState, playerId: string): void {
  const player = playerIn(game, playerId);
  if (game.status !== 'playing' || player.status === 'resigned') return;
  player.status = 'resigned';
  player.balls = [];
  player.drops = [];
  player.serveMs = null;
  player.combo = 0;
  resetEffects(player);
  finishIfNeeded(game);
}

function dropBoost(game: BreakerState, player: BreakerPlayer, brick: number): void {
  const enabled = game.settings.boosts;
  if (enabled.length === 0 || player.drops.length >= MAX_DROPS) return;
  const value = hash(game.seed, player.level * 1000 + brick);
  const chance = { rare: 0.12, normal: 0.22, frequent: 0.36 }[game.settings.drops];
  const first = player.destroyed === 1;
  if (!first && value / 0x100000000 >= chance) return;
  const boost = first ? (enabled.includes('multiball') ? 'multiball' : enabled[0]) : enabled[(value >>> 8) % enabled.length];
  if (!boost) return;
  const position = breakerBrickPosition(brick);
  player.drops.push({
    id: player.nextDropId++, boost,
    x: position.x + BREAKER_BOARD.brickWidth / 2, y: position.y + BREAKER_BOARD.brickHeight / 2,
  });
}

function completeLevel(game: BreakerState, player: BreakerPlayer, timeMs: number): void {
  player.score += 500 * player.level + player.lives * 100;
  player.combo = 0;
  player.balls = [];
  player.drops = [];
  resetEffects(player);
  if (player.level === BREAKER_LEVELS.length) {
    player.status = 'cleared';
    player.serveMs = null;
    player.finishedAtMs = timeMs;
    return;
  }
  player.level += 1;
  player.bricks = levelBricks(player.level);
  player.lives = Math.min(9, player.lives + 1);
  player.paddleHits = 0;
  player.destroyed = 0;
  prepareServe(game, player);
}

function hitBrick(game: BreakerState, player: BreakerPlayer, brick: number, timeMs: number): boolean {
  const hp = player.bricks[brick] ?? 0;
  if (hp <= 0) return false;
  player.bricks[brick] = player.fireballMs > 0 ? 0 : hp - 1;
  if (player.bricks[brick] === 0) {
    player.destroyed += 1;
    player.combo += 1;
    const multiplier = Math.min(5, 1 + Math.floor((player.combo - 1) / 4));
    const armor = levelBricks(player.level)[brick] ?? 1;
    player.score += (90 + player.level * 10 + (armor - 1) * 50) * multiplier;
    dropBoost(game, player, brick);
    if (!player.bricks.some(value => value > 0)) {
      completeLevel(game, player, timeMs);
      return true;
    }
  } else {
    player.score += 25;
  }
  return false;
}

function rectangleCollision(ball: BreakerBall, x: number, y: number, w: number, h: number, remaining: number): Collision | null {
  const left = x - RADIUS;
  const right = x + w + RADIUS;
  const top = y - RADIUS;
  const bottom = y + h + RADIUS;
  if ((ball.vx === 0 && (ball.x < left || ball.x > right)) || (ball.vy === 0 && (ball.y < top || ball.y > bottom))) return null;
  const xFirst = ball.vx === 0 ? -Infinity : Math.min((left - ball.x) / ball.vx, (right - ball.x) / ball.vx);
  const xLast = ball.vx === 0 ? Infinity : Math.max((left - ball.x) / ball.vx, (right - ball.x) / ball.vx);
  const yFirst = ball.vy === 0 ? -Infinity : Math.min((top - ball.y) / ball.vy, (bottom - ball.y) / ball.vy);
  const yLast = ball.vy === 0 ? Infinity : Math.max((top - ball.y) / ball.vy, (bottom - ball.y) / ball.vy);
  const first = Math.max(xFirst, yFirst);
  const last = Math.min(xLast, yLast);
  if (last < -EPSILON || first > remaining + EPSILON || first > last + EPSILON) return null;
  let nx = xFirst > yFirst ? (ball.vx > 0 ? -1 : 1) : 0;
  let ny = xFirst > yFirst ? 0 : ball.vy > 0 ? -1 : 1;
  if (first < -EPSILON) {
    const sides = [
      { distance: Math.abs(ball.x - left), nx: -1, ny: 0 },
      { distance: Math.abs(ball.x - right), nx: 1, ny: 0 },
      { distance: Math.abs(ball.y - top), nx: 0, ny: -1 },
      { distance: Math.abs(ball.y - bottom), nx: 0, ny: 1 },
    ].sort((a, b) => a.distance - b.distance);
    const side = sides[0];
    if (side) { nx = side.nx; ny = side.ny; }
    if (ball.vx * nx + ball.vy * ny >= 0) return null;
  }
  return { time: Math.max(0, first), nx, ny, kind: 'brick' };
}

function nextCollision(player: BreakerPlayer, ball: BreakerBall, remaining: number): Collision | null {
  let nearest: Collision | null = null;
  const offer = (collision: Collision): void => {
    if (collision.time < -EPSILON || collision.time > remaining + EPSILON) return;
    collision.time = Math.max(0, collision.time);
    if (!nearest || collision.time < nearest.time - EPSILON) nearest = collision;
  };
  if (ball.vx < 0) offer({ time: (RADIUS - ball.x) / ball.vx, nx: 1, ny: 0, kind: 'wall' });
  if (ball.vx > 0) offer({ time: (WIDTH - RADIUS - ball.x) / ball.vx, nx: -1, ny: 0, kind: 'wall' });
  if (ball.vy < 0) offer({ time: (RADIUS - ball.y) / ball.vy, nx: 0, ny: 1, kind: 'wall' });
  if (ball.vy > 0 && ball.y <= PADDLE_BOTTOM && ball.y + ball.vy * remaining >= CONTACT_Y) {
    // A falling ball can enter from the top, clip the side or already overlap
    // after the player moved the paddle between simulation steps.
    const reach = player.paddleWidth / 2 + RADIUS;
    for (const center of [player.paddleX, player.twinX]) {
      if (center === null) continue;
      let time = Math.max(0, (CONTACT_Y - ball.y) / ball.vy);
      if (ball.vx > 0) time = Math.max(time, (center - reach - ball.x) / ball.vx);
      if (ball.vx < 0) time = Math.max(time, (center + reach - ball.x) / ball.vx);
      if (ball.y + ball.vy * time <= PADDLE_BOTTOM && Math.abs(ball.x + ball.vx * time - center) <= reach + EPSILON) {
        offer({ time, nx: 0, ny: -1, kind: 'paddle', paddleX: center });
      }
    }
  }
  for (let brick = 0; brick < player.bricks.length; brick += 1) {
    if ((player.bricks[brick] ?? 0) <= 0) continue;
    const position = breakerBrickPosition(brick);
    const collision = rectangleCollision(ball, position.x, position.y, BREAKER_BOARD.brickWidth, BREAKER_BOARD.brickHeight, remaining);
    if (collision) offer({ ...collision, brick });
  }
  return nearest;
}

function moveBall(game: BreakerState, player: BreakerPlayer, ball: BreakerBall): boolean {
  if (ball.paddleCrossing && game.tick - ball.paddleCrossing.tick >= INPUT_GRACE_TICKS) delete ball.paddleCrossing;
  let remaining = STEP_SECONDS;
  for (let collisionCount = 0; remaining > EPSILON && collisionCount < 16; collisionCount += 1) {
    const collision = nextCollision(player, ball, remaining);
    const travel = collision?.time ?? remaining;
    if (ball.vy > 0 && ball.y <= CONTACT_Y && ball.y + ball.vy * travel >= CONTACT_Y
      && collision?.kind !== 'paddle' && !ball.paddleCrossing) {
      ball.paddleCrossing = { tick: game.tick, x: ball.x + ball.vx * (CONTACT_Y - ball.y) / ball.vy };
    }
    ball.x += ball.vx * travel;
    ball.y += ball.vy * travel;
    if (!collision) break;
    remaining -= travel;
    if (collision.kind === 'brick' && collision.brick !== undefined) {
      const timeMs = (game.tick - 1) * STEP_MS + (STEP_SECONDS - remaining) * 1000;
      if (hitBrick(game, player, collision.brick, timeMs)) return true;
      if (player.fireballMs > 0) continue;
      const position = breakerBrickPosition(collision.brick);
      if (collision.nx) ball.x = collision.nx < 0 ? position.x - RADIUS : position.x + BREAKER_BOARD.brickWidth + RADIUS;
      if (collision.ny) ball.y = collision.ny < 0 ? position.y - RADIUS : position.y + BREAKER_BOARD.brickHeight + RADIUS;
    }
    if (collision.kind === 'paddle') {
      bounceOffPaddle(game, player, ball, collision.paddleX ?? player.paddleX);
    } else {
      if (collision.nx) ball.vx *= -1;
      if (collision.ny) ball.vy *= -1;
      setVelocity(ball, targetSpeed(game, player), ball.vx, ball.vy);
    }
    ball.x += collision.nx * SEPARATION;
    ball.y += collision.ny * SEPARATION;
    remaining = Math.max(0, remaining - EPSILON);
  }
  return ball.y - RADIUS <= HEIGHT;
}

function applyBoost(game: BreakerState, player: BreakerPlayer, boost: BreakerBoost): void {
  if (boost === 'wide') player.wideMs = Math.min(30000, player.wideMs + 15000);
  if (boost === 'twin') player.twinMs = Math.min(30000, player.twinMs + 15000);
  if (boost === 'fireball') player.fireballMs = Math.min(24000, player.fireballMs + 12000);
  if (boost === 'multiball' && player.serveMs === null) {
    const original = player.balls[0];
    if (original) {
      for (const angle of [-0.44, 0.44]) {
        if (player.balls.length >= MAX_BALLS) break;
        const ball: BreakerBall = {
          id: player.nextBallId++,
          x: clamp(original.x + Math.sign(angle) * RADIUS * 2, RADIUS, WIDTH - RADIUS),
          y: clamp(original.y, RADIUS, PADDLE_Y - RADIUS - 1), vx: 0, vy: 0,
        };
        const vx = original.vx * Math.cos(angle) - original.vy * Math.sin(angle);
        const vy = original.vx * Math.sin(angle) + original.vy * Math.cos(angle);
        setVelocity(ball, targetSpeed(game, player), vx, -Math.abs(vy));
        player.balls.push(ball);
      }
    }
  }
  player.score += 50;
  updatePaddles(player);
}

function moveDrops(game: BreakerState, player: BreakerPlayer): void {
  const survivors: BreakerPlayer['drops'] = [];
  for (const drop of player.drops) {
    drop.y += (112 + player.level * 4) * STEP_SECONDS;
    const withinY = drop.y + BREAKER_BOARD.dropRadius >= PADDLE_Y && drop.y - BREAKER_BOARD.dropRadius <= PADDLE_Y + BREAKER_BOARD.paddleHeight;
    const caught = withinY && [player.paddleX, player.twinX].some(center => center !== null
      && Math.abs(drop.x - center) <= player.paddleWidth / 2 + BREAKER_BOARD.dropRadius);
    if (caught) applyBoost(game, player, drop.boost);
    else if (drop.y - BREAKER_BOARD.dropRadius <= HEIGHT) survivors.push(drop);
  }
  player.drops = survivors;
}

function stepPlayer(game: BreakerState, player: BreakerPlayer): void {
  if (player.status !== 'active') return;
  player.fireballMs = Math.max(0, player.fireballMs - STEP_MS);
  player.twinMs = Math.max(0, player.twinMs - STEP_MS);
  player.wideMs = Math.max(0, player.wideMs - STEP_MS);
  updatePaddles(player);
  if (player.serveMs !== null) {
    if (player.serveMs > 0) {
      player.serveMs = Math.max(0, player.serveMs - STEP_MS);
      if (player.serveMs < EPSILON) { player.serveMs = 0; launch(game, player); }
    }
    return;
  }
  moveDrops(game, player);
  const level = player.level;
  const survivors: BreakerBall[] = [];
  for (const ball of player.balls) {
    const alive = moveBall(game, player, ball);
    if (player.level !== level || player.status !== 'active') return;
    if (alive) survivors.push(ball);
  }
  player.balls = survivors;
  if (player.balls.length === 0) {
    player.lives -= 1;
    player.combo = 0;
    player.drops = [];
    resetEffects(player);
    if (player.lives <= 0) { player.status = 'out'; player.serveMs = null; }
    else prepareServe(game, player);
  }
}

export function stepBreaker(game: BreakerState, elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new RuleError('Elapsed time must be a finite, non-negative number.');
  if (game.status !== 'playing' || game.paused || elapsedMs === 0) return;
  game.accumulatorMs += Math.min(elapsedMs, 5000);
  while (game.accumulatorMs + EPSILON >= STEP_MS && game.status === 'playing') {
    game.accumulatorMs = Math.max(0, game.accumulatorMs - STEP_MS);
    game.tick += 1;
    for (const player of game.players) stepPlayer(game, player);
    finishIfNeeded(game);
  }
}

export function breakerGameView(game: BreakerState): BreakerGameView {
  return {
    id: game.id, status: game.status, paused: game.paused, tick: game.tick, winnerId: game.winnerId,
    players: game.players.map((player): BreakerPlayerView => ({
      id: player.id, level: player.level, lives: player.lives, score: player.score, combo: player.combo, status: player.status,
      serveMs: player.serveMs, bricks: [...player.bricks],
      balls: player.balls.map(ball => ball.paddleCrossing ? { ...ball, paddleCrossing: { ...ball.paddleCrossing } } : { ...ball }),
      drops: player.drops.map(drop => ({ ...drop })), paddleX: player.paddleX, paddleWidth: player.paddleWidth,
      twinX: player.twinX, fireballMs: player.fireballMs, twinMs: player.twinMs, wideMs: player.wideMs,
    })),
  };
}
