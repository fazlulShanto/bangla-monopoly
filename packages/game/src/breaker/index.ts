export const BREAKER_BOOSTS = ['multiball', 'twin', 'fireball', 'wide'] as const;
export type BreakerBoost = (typeof BREAKER_BOOSTS)[number];
export type BreakerSettings = {
  lives: 3 | 5 | 7;
  speed: 'relaxed' | 'classic' | 'turbo';
  drops: 'rare' | 'normal' | 'frequent';
  boosts: BreakerBoost[];
};
export const DEFAULT_BREAKER_SETTINGS: BreakerSettings = {
  lives: 5, speed: 'classic', drops: 'normal', boosts: [...BREAKER_BOOSTS],
};

export const BREAKER_TICK_MS = 1000 / 120;
export const BREAKER_FRAME_MS = 50;

// Coordinates are in board units. Balls, drops and paddles use their centers on X.
export const BREAKER_BOARD = {
  width: 360, height: 480,
  columns: 9, brickWidth: 36, brickHeight: 16, gap: 3, left: 6, top: 40,
  paddleY: 437, paddleHeight: 11, paddleWidth: 78,
  radius: 5, dropRadius: 10,
} as const;

// Rows are read left to right. A 2 marks an armored brick.
export const BREAKER_LEVELS = [
  { name: 'Daybreak', rows: [
    '111111111',
    '111111111',
    '111111111',
    '111111111',
    '011101110',
  ] },
  { name: 'Slipstream', rows: [
    '110000011',
    '121000121',
    '111101111',
    '011111110',
    '001121100',
    '000111000',
    '010010010',
  ] },
  { name: 'Twin peaks', rows: [
    '002000200',
    '011101110',
    '112111211',
    '121212121',
    '110111011',
    '100010001',
    '011101110',
    '001000100',
  ] },
  { name: 'Supernova', rows: [
    '100020001',
    '010111010',
    '001121100',
    '011202110',
    '212000212',
    '011202110',
    '001121100',
    '010111010',
    '100020001',
  ] },
  { name: 'Afterglow', rows: [
    '200020002',
    '110111011',
    '121121121',
    '111111111',
    '022111220',
    '011101110',
    '001111100',
    '010121010',
    '100010001',
  ] },
] as const;

export function breakerBrickPosition(index: number) {
  const { columns, left, top, brickWidth, brickHeight, gap } = BREAKER_BOARD;
  return {
    x: left + index % columns * (brickWidth + gap),
    y: top + Math.floor(index / columns) * (brickHeight + gap),
  };
}

export type BreakerBall = {
  id: number; x: number; y: number; vx: number; vy: number;
  /** Where the falling ball reached paddle height, while a move can still be in flight. */
  paddleCrossing?: { tick: number; x: number };
};

export type BreakerDrop = { id: number; boost: BreakerBoost; x: number; y: number };
export type BreakerPlayerView = {
  id: string;
  level: number;
  lives: number;
  score: number;
  combo: number;
  status: 'active' | 'out' | 'resigned' | 'cleared';
  /** Null during flight, zero for a manual serve, positive during a countdown. */
  serveMs: number | null;
  bricks: number[];
  balls: BreakerBall[];
  drops: BreakerDrop[];
  paddleX: number;
  paddleWidth: number;
  twinX: number | null;
  fireballMs: number;
  twinMs: number;
  wideMs: number;
};
export type BreakerGameView = {
  id: string;
  status: 'playing' | 'finished';
  paused: boolean;
  tick: number;
  players: BreakerPlayerView[];
  winnerId: string | null;
};
export type BreakerInput = { code: string; gameId: string; seq: number; x: number; launch: boolean; seenTick?: number };

/** Center of the paddle covering this point, including the mirrored paddle. */
export function breakerPaddleAt(ballX: number, paddleX: number, player: Pick<BreakerPlayerView, 'paddleWidth' | 'twinX'>) {
  const reach = player.paddleWidth / 2 + BREAKER_BOARD.radius;
  if (Math.abs(ballX - paddleX) <= reach) return paddleX;
  const twin = BREAKER_BOARD.width - paddleX;
  return player.twinX !== null && Math.abs(ballX - twin) <= reach ? twin : null;
}
