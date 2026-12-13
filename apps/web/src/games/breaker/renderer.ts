import { BREAKER_BOARD as board, breakerBrickPosition, breakerPaddleAt, type BreakerBall, type BreakerPlayerView } from '@deshi/game';
import { brickColor, drawBall, drawDrop, drawPaddle, drawWall, skyline } from './artwork';
import type { LocalPaddle } from './controls';

type Burst = { start: number; x: number; y: number; color: string };
const contactY = board.paddleY - board.radius;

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

export function createBoardRenderer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.setTransform(canvas.width / board.width, 0, 0, canvas.height / board.height, 0, 0);
  ctx.imageSmoothingEnabled = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let backdrop: HTMLCanvasElement;
  let last: BreakerPlayerView | undefined;
  let received = 0;
  let interval = 0;
  let previous: BreakerPlayerView | undefined;
  let lastPaddle = NaN;
  let bursts: Burst[] = [];

  function accept(player: BreakerPlayerView, now: number) {
    previous = last;
    if (last?.level !== player.level) {
      backdrop = skyline(player.level);
      previous = undefined;
      bursts = [];
    } else if (!reduced.matches && now - received < 250) {
      for (let i = 0; i < player.bricks.length; i++) {
        if (player.bricks[i] >= last.bricks[i]) continue;
        const { x, y } = breakerBrickPosition(i);
        bursts.push({ start: now, x: x + board.brickWidth / 2, y: y + board.brickHeight / 2, color: brickColor(player.level, i) });
      }
    }
    interval = now - received;
    received = now;
    last = player;
  }

  return function draw(player: BreakerPlayerView, now: number, running: boolean, local?: LocalPaddle) {
    const changed = last !== player;
    if (changed) accept(player, now);
    const moving = running && player.status === 'active' && player.serveMs === null;
    if (!changed && !moving && !bursts.length && lastPaddle === (local?.x ?? player.paddleX)) return;
    lastPaddle = local?.x ?? player.paddleX;
    ctx.drawImage(backdrop, 0, 0);
    drawWall(ctx, player);
    if (player.status === 'active') {
      if (player.twinX !== null) drawPaddle(ctx, board.width - lastPaddle, player.paddleWidth, true);
      drawPaddle(ctx, lastPaddle, player.paddleWidth);
    }

    // Fill the short gaps between server frames. Never predict collisions, brick
    // damage or power-ups. Stop projecting if the connection stalls.
    const lead = moving ? Math.max(0, Math.min(55, now - received)) : 0;
    for (const drop of player.drops) {
      const prior = previous?.drops.find(other => other.id === drop.id);
      const delta = prior && interval > 0 ? (drop.y - prior.y) * Math.min(1, lead / interval) : 0;
      drawDrop(ctx, drop.boost, drop.x, drop.y + delta);
    }
    for (const ball of player.balls) {
      const { x, y } = projectBall(ball, lead, player, local);
      drawBall(ctx, player.serveMs !== null ? lastPaddle : x, y, ball.vx, ball.vy, player.fireballMs > 0, !moving || reduced.matches);
    }
    bursts = bursts.filter(burst => now - burst.start < 280);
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
  };
}
