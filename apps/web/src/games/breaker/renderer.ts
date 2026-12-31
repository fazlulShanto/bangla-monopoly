import {
  BREAKER_BOARD as board, BREAKER_FRAME_MS, BREAKER_TICK_MS, breakerBrickPosition, breakerPaddleAt,
  type BreakerBall, type BreakerPlayerView,
} from '@deshi/game';
import { brickColor, drawBall, drawDrop, drawPaddle, drawWall, skyline } from './artwork';
import type { LocalPaddle } from './controls';

type Burst = { start: number; x: number; y: number; color: string };
const contactY = board.paddleY - board.radius;
const maxLeadMs = 2 * BREAKER_FRAME_MS;

export function projectBall(ball: BreakerBall, lead: number, player: Pick<BreakerPlayerView, 'paddleWidth' | 'twinX'>, local?: LocalPaddle) {
  // Wait at the point of contact while the server processes a local catch.
  const crossing = ball.paddleCrossing;
  if (crossing && local && local.seenTick < crossing.tick && breakerPaddleAt(crossing.x, local.x, player) !== null) {
    return { x: crossing.x, y: contactY };
  }
  const time = ball.vy > 0 && ball.y <= contactY
    ? Math.min(lead / 1000, (contactY - ball.y) / ball.vy)
    : lead / 1000;
  const x = Math.max(board.radius, Math.min(board.width - board.radius, ball.x + ball.vx * time));
  return { x, y: Math.max(board.radius, ball.y + ball.vy * time) };
}

function boardContext(canvas: HTMLCanvasElement, desynchronized = false) {
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized })!;
  ctx.setTransform(canvas.width / board.width, 0, 0, canvas.height / board.height, 0, 0);
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

export function createBoardRenderer(canvas: HTMLCanvasElement, localBoard = false) {
  const ctx = boardContext(canvas, localBoard);
  const backdrop = document.createElement('canvas');
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const background = boardContext(backdrop);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let sky: HTMLCanvasElement;
  let last: BreakerPlayerView | undefined;
  let received = 0;
  let lastTick = 0;
  let frameTime = 0;
  let interval = 0;
  let previous: BreakerPlayerView | undefined;
  let lastPaddle = NaN;
  let lastSeenTick: number | undefined;
  let lastLead = 0;
  let bursts: Burst[] = [];

  function updateBackdrop(player: BreakerPlayerView, now: number) {
    if (last?.level !== player.level) {
      sky = skyline(player.level);
      bursts = [];
    } else {
      let changed = player.bricks.length !== last.bricks.length;
      const animate = !reduced.matches && now - received < 250;
      for (let i = 0; i < player.bricks.length; i++) {
        if (player.bricks[i] === last.bricks[i]) continue;
        changed = true;
        if (!animate || player.bricks[i] >= last.bricks[i]) continue;
        const { x, y } = breakerBrickPosition(i);
        bursts.push({ start: now, x: x + board.brickWidth / 2, y: y + board.brickHeight / 2, color: brickColor(player.level, i) });
      }
      if (!changed) return;
    }
    background.drawImage(sky, 0, 0);
    drawWall(background, player);
  }

  function leadAt(now: number) {
    return Math.max(0, Math.min(maxLeadMs, now - frameTime));
  }

  function accept(player: BreakerPlayerView, tick: number, now: number) {
    updateBackdrop(player, now);
    if (last?.level !== player.level || last.serveMs !== null || player.serveMs !== null || tick < lastTick) {
      previous = undefined;
      frameTime = now;
    } else if (tick > lastTick) {
      // Keep only the motion we already showed beyond this server tick.
      // A same-tick heartbeat must not restart flight or erase the drop velocity.
      previous = last;
      interval = (tick - lastTick) * BREAKER_TICK_MS;
      const remainingLead = Math.max(0, leadAt(now) - interval);
      frameTime = now - remainingLead;
    }
    lastTick = tick;
    received = now;
    last = player;
  }

  function paint(player: BreakerPlayerView, lead: number, moving: boolean, local?: LocalPaddle) {
    const paddle = local?.x ?? player.paddleX;
    lastLead = lead;
    lastPaddle = paddle;
    lastSeenTick = local?.seenTick;
    ctx.drawImage(backdrop, 0, 0, board.width, board.height);
    if (player.status === 'active') {
      if (player.twinX !== null) drawPaddle(ctx, board.width - paddle, player.paddleWidth, true);
      drawPaddle(ctx, paddle, player.paddleWidth);
    }

    // Fill the short gaps between server frames. Never predict collisions, brick
    // damage or power-ups. Stop projecting if the connection stalls.
    for (const drop of player.drops) {
      const prior = previous?.drops.find(other => other.id === drop.id);
      const delta = prior && interval > 0 ? (drop.y - prior.y) * lead / interval : 0;
      drawDrop(ctx, drop.boost, drop.x, drop.y + delta);
    }
    for (const ball of player.balls) {
      const { x, y } = projectBall(ball, lead, player, local);
      drawBall(ctx, player.serveMs !== null ? paddle : x, y, ball.vx, ball.vy, player.fireballMs > 0, !moving || reduced.matches);
    }
  }

  function move(local: LocalPaddle) {
    if (!last || last.status !== 'active' || (lastPaddle === local.x && lastSeenTick === local.seenTick)) return;
    // Update between animation frames without advancing the ball clock. Include
    // the ball trail and drops that can overlap the paddle during a catch.
    const top = board.paddleY - 48;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, board.width, board.height - top);
    ctx.clip();
    paint(last, lastLead, last.serveMs === null, local);
    ctx.restore();
  }

  function draw(player: BreakerPlayerView, tick: number, now: number, running: boolean, local?: LocalPaddle) {
    const changed = last !== player;
    if (changed) accept(player, tick, now);
    const moving = running && player.status === 'active' && player.serveMs === null;
    const lead = moving ? leadAt(now) : 0;
    if (!changed && !bursts.length && lastLead === lead && lastPaddle === (local?.x ?? player.paddleX)
      && lastSeenTick === local?.seenTick) return;
    paint(player, lead, moving, local);
    if (bursts.length) bursts = bursts.filter(burst => now - burst.start < 280);
    for (const burst of bursts) {
      const t = (now - burst.start) / 280;
      ctx.globalAlpha = 1 - t;
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4 + 0.35;
        const distance = (20 + i % 3 * 10) * t;
        ctx.fillStyle = i % 3 ? burst.color : '#fff';
        ctx.fillRect(burst.x + Math.cos(angle) * distance, burst.y + Math.sin(angle) * distance + 18 * t * t, 4 - t * 2, 3 - t);
      }
    }
    ctx.globalAlpha = 1;
  }

  return { draw, move };
}
