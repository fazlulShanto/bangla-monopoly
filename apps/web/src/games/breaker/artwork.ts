import { BREAKER_BOARD as board, breakerBrickPosition, type BreakerBoost, type BreakerPlayerView } from '@deshi/game';

type Context = CanvasRenderingContext2D;
const { width, height, brickWidth, brickHeight, columns } = board;
const colors = ['#ff5a84', '#ff9264', '#ffda68', '#6df4ce', '#53defe', '#6e9bff', '#ac88ff', '#f58bde', '#ff5a84'];
const skies = [
  ['#121030', '#42226b', '#b84e7a', '#ffb269'],
  ['#0e1435', '#193464', '#236e91', '#70ffee'],
  ['#150e37', '#383582', '#80529d', '#ffa6e8'],
  ['#140f34', '#652e5e', '#ad3d58', '#ffdb6a'],
  ['#0f1735', '#2c2c76', '#5149c1', '#9edfff'],
];
export const boostColors: Record<BreakerBoost, string> = {
  multiball: '#ad94ff', twin: '#68f4ff', fireball: '#ffda68', wide: '#ff81a4',
};

function rectangle(ctx: Context, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function pixelBox(ctx: Context, x: number, y: number, w: number, h: number, cut: number, color: string) {
  rectangle(ctx, color, x + cut, y, w - 2 * cut, h);
  rectangle(ctx, color, x, y + cut, w, h - 2 * cut);
}

// Paint the scenery once per level. Keeping it separate avoids redrawing the
// skyline and distant stars during paddle movement and brick impacts.
export function skyline(level: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const [night, dusk, horizon, sun] = skies[level - 1];
  const gradient = ctx.createLinearGradient(0, 90, 0, 426);
  gradient.addColorStop(0, night);
  gradient.addColorStop(0.62, dusk);
  gradient.addColorStop(1, horizon);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  let seed = level * 101;
  function random(max: number) {
    seed = seed * 16807 % 2147483647;
    return Math.floor(max * seed / 2147483647);
  }
  for (let i = 0; i < 155; i++) {
    const x = random(width), y = random(375);
    rectangle(ctx, i % 3 ? '#c3ccff54' : '#ffedfd91', x, y, 1, 1);
    if (i % 21 === 0) {
      rectangle(ctx, '#e2d7ff70', x - 2, y, 5, 1);
      rectangle(ctx, '#e2d7ff70', x, y - 2, 1, 5);
    }
  }
  const cx = [248, 112, 195, 84, 230][level - 1];
  const halo = ctx.createRadialGradient(cx, 362, 20, cx, 362, 120);
  halo.addColorStop(0, sun + '50');
  halo.addColorStop(1, sun + '00');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 200, width, 230);
  for (let dy = -47; dy <= 47; dy++) {
    if (dy > -9 && (dy + 9) % 8 < Math.ceil((dy + 10) / 15)) continue;
    const half = Math.round(Math.sqrt(47 ** 2 - dy ** 2));
    rectangle(ctx, sun + '9c', cx - half, 362 + dy, half * 2, 1);
  }
  for (let layer = 0; layer < 2; layer++) {
    const ink = layer ? '#171438' : '#2a2255';
    for (let x = 0; x < width;) {
      const w = 7 + random(18);
      const top = 401 - random(36) - (layer ? 0 : 18) - (x < 64 || x > 285 ? random(42) : 0);
      rectangle(ctx, ink, x, top, w, 418 - top);
      if (random(3) === 0) {
        rectangle(ctx, ink, x + 3, top - 5, w - 6, 5);
        rectangle(ctx, ink, x + 5, top - 14, 1, 9);
        rectangle(ctx, '#ff718399', x + 5, top - 14, 1, 1);
      }
      for (let i = x + 3; i < x + w - 2; i += 4) {
        for (let j = top + 5; j < 410; j += 6) {
          if (!random(5)) rectangle(ctx, random(2) ? sun + '74' : '#92bcff66', i, j, 2, 2);
        }
      }
      x += w + random(2);
    }
  }
  rectangle(ctx, '#100f2f', 0, 410, width, 70);
  for (let x = -600; x < 1000; x += 64) {
    ctx.beginPath();
    ctx.moveTo(width / 2 + (x - width / 2) / 5, 410);
    ctx.lineTo(x, 480);
    ctx.strokeStyle = '#55429370';
    ctx.stroke();
  }
  for (const y of [410, 414, 420, 429, 443, 464]) rectangle(ctx, '#7054b65c', 0, y, width, 1);
  rectangle(ctx, '#08092342', 0, 0, width, height);
  return canvas;
}

export function brickColor(level: number, index: number) {
  return colors[(Math.floor(index / columns) + (level - 1) * 2) % colors.length];
}

export function drawWall(ctx: Context, player: BreakerPlayerView) {
  player.bricks.forEach((hp, index) => {
    if (!hp) return;
    const { x, y } = breakerBrickPosition(index);
    pixelBox(ctx, x, y + 2, brickWidth, brickHeight, 2, '#07071c');
    pixelBox(ctx, x, y, brickWidth, brickHeight, 2, brickColor(player.level, index));
    rectangle(ctx, '#ffffff73', x + 3, y + 2, brickWidth - 6, 2);
    rectangle(ctx, '#19062842', x + 2, y + brickHeight - 3, brickWidth - 4, 3);
    rectangle(ctx, '#ffffff4f', x + 2, y + 4, 2, 5);
    if (hp === 2) {
      for (const offset of [7, 25]) {
        rectangle(ctx, '#251941ad', x + offset, y, 4, brickHeight);
        rectangle(ctx, '#ffffffc4', x + offset + 1, y + 2, 2, 2);
        rectangle(ctx, '#ffffff7d', x + offset + 1, y + 11, 2, 2);
      }
    }
  });
}

export function drawPaddle(ctx: Context, center: number, w: number, twin = false) {
  const x = center - w / 2, y = board.paddleY;
  const color = twin ? '#bf9bff' : '#68f4ff';
  const edge = twin ? '#714dcb' : '#2885be';
  pixelBox(ctx, x - 1, y - 1, w + 2, board.paddleHeight + 4, 3, '#06051c');
  pixelBox(ctx, x, y, w, board.paddleHeight, 2, color);
  rectangle(ctx, edge, x + 2, y + 8, w - 4, 3);
  rectangle(ctx, '#ffffff', x + 3, y + 1, w - 6, 2);
  for (const offset of [7, w - 9]) rectangle(ctx, edge, x + offset, y + 1, 2, 8);
  for (const offset of [-5, -1, 3]) rectangle(ctx, edge, center + offset, y + 4, 2, 3);
}

export function drawBall(ctx: Context, x: number, y: number, vx: number, vy: number, fire: boolean, still: boolean) {
  const r = board.radius;
  if (!still) {
    const magnitude = Math.hypot(vx, vy);
    const length = fire ? 8 : 4;
    for (let i = length; i > 0 && magnitude; i--) {
      const size = r * (1 - i / (length + 2));
      const dist = i * 4 / magnitude;
      ctx.globalAlpha = (1 - i / (length + 1)) * (fire ? 1 : 0.6);
      rectangle(ctx, fire ? i > 3 ? '#ff4975' : '#ffbe51' : '#85edff', x - vx * dist - size, y - vy * dist - size, size * 2, size * 2);
    }
    ctx.globalAlpha = 1;
  }
  pixelBox(ctx, x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2, 3, fire ? '#ff7335' : '#5fcaf1');
  pixelBox(ctx, x - r, y - r, r * 2, r * 2, 2, fire ? '#ffdf60' : '#ffffff');
  if (fire) pixelBox(ctx, x - 3, y - 3, 6, 6, 1, '#fff');
}

export function drawDrop(ctx: Context, boost: BreakerBoost, x: number, y: number) {
  const color = boostColors[boost];
  const r = board.dropRadius;
  pixelBox(ctx, x - r - 1, y - r - 1, 22, 22, 3, color);
  pixelBox(ctx, x - r + 1, y - r + 1, 18, 18, 2, '#13112b');
  if (boost === 'multiball') {
    for (const [dx, dy] of [[0, -4], [-4, 3], [4, 3]]) pixelBox(ctx, x + dx - 2.5, y + dy - 2.5, 5, 5, 1, color);
  } else if (boost === 'fireball') {
    pixelBox(ctx, x - 5, y - 2, 10, 9, 2, color);
    rectangle(ctx, color, x, y - 7, 3, 7);
    rectangle(ctx, color, x - 4, y - 5, 2, 5);
    rectangle(ctx, '#ff7049', x - 2, y + 1, 4, 4);
  } else if (boost === 'wide') {
    rectangle(ctx, color, x - 7, y + 1, 14, 4);
    rectangle(ctx, color, x - 6, y - 4, 12, 2);
    for (const dx of [-6, 4]) rectangle(ctx, color, x + dx, y - 6, 2, 6);
  } else {
    pixelBox(ctx, x - 7, y - 5, 12, 4, 1, color);
    pixelBox(ctx, x - 5, y + 1, 12, 4, 1, color);
  }
}
