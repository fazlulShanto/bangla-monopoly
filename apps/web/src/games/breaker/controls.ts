import { BREAKER_BOARD as board, breakerPaddleAt, type BreakerPlayerView } from '@deshi/game';

export const SENSITIVITY_KEY = 'breaker.sensitivity';
export function sensitivityPercent(saved: string) {
  const n = Number(saved);
  return Number.isFinite(n) && n >= 25 && n <= 250 ? Math.round(n) : 100;
}

export function clampPaddle(x: number, width: number) {
  return Math.max(width / 2, Math.min(board.width - width / 2, x));
}

export type LocalPaddle = { x: number; seenTick: number };

export function movePaddle(
  previous: LocalPaddle, next: number, tick: number, player: Pick<BreakerPlayerView, 'paddleWidth' | 'twinX' | 'balls'>,
): LocalPaddle {
  const x = clampPaddle(next, player.paddleWidth);
  // A continued drag over the same contact is still the original catch.
  const holding = player.balls.some(({ paddleCrossing: crossing }) => crossing && previous.seenTick < crossing.tick
    && breakerPaddleAt(crossing.x, previous.x, player) !== null && breakerPaddleAt(crossing.x, x, player) !== null);
  return { x, seenTick: holding ? previous.seenTick : tick };
}

export function mouseDelta(movement: number, fieldWidth: number, sensitivity: number) {
  return movement * board.width / fieldWidth * sensitivity / 100;
}

// With no pointer lock, keep the center and both edges reachable at any gain.
export function pointerPosition(offset: number, fieldWidth: number, sensitivity = 100) {
  const t = Math.max(-1, Math.min(1, offset / fieldWidth * 2 - 1));
  const gain = sensitivity / 100;
  return board.width / 2 * (1 + gain * t / (1 + (gain - 1) * Math.abs(t)));
}

export type SendInput = (x: number, launch: boolean) => Promise<boolean>;

// Keep the newest position when the connection is slow. A launch must survive
// out-of-order delivery of concurrent movement requests.
export function paddleSender(send: SendInput) {
  let position = NaN;
  let sent = NaN;
  let pending = 0;
  let nextSend = 0;
  let launch = false;
  let latest = 0;
  return {
    move(x: number) { position = Math.round(x * 10) / 10; },
    launch() { launch = true; sent = NaN; nextSend = 0; },
    flush(now: number) {
      if (pending >= 3 || now < nextSend || !Number.isFinite(position) || position === sent) return;
      const id = ++latest;
      const serving = launch;
      sent = position;
      nextSend = now + 32;
      pending++;
      void send(position, serving).then(ok => {
        if (ok && serving) launch = false;
        if (!ok && id === latest) sent = NaN;
      }).finally(() => { pending--; });
    },
  };
}

export type ControlOptions = {
  player: BreakerPlayerView;
  tick: number;
  sensitivity: number;
  send: (x: number, launch: boolean, seenTick: number) => Promise<boolean>;
  togglePause: () => void;
  mouseLock: boolean;
};
export type MouseMode = 'unlocked' | 'locked' | 'unavailable';

export function installPaddleControls(
  field: HTMLButtonElement,
  options: () => ControlOptions,
  onLock: (mode: MouseMode) => void,
) {
  const controller = new AbortController();
  const signal = controller.signal;
  // Keep the frame at the time of the move, even if the sender must wait.
  let paddle = { x: options().player.paddleX, seenTick: options().tick };
  const sender = paddleSender((x, launch) => options().send(x, launch, paddle.seenTick));
  const keys = new Set<string>();
  let movedAt = -Infinity;
  let lastFrame = performance.now();
  let touchId: number | null = null;
  let lastPointer = 'mouse';
  let width = field.getBoundingClientRect().width;
  const observer = new ResizeObserver(() => { width = field.getBoundingClientRect().width; });
  observer.observe(field);

  function move(next: number) {
    const { player, tick } = options();
    paddle = movePaddle(paddle, next, tick, player);
    movedAt = performance.now();
    sender.move(paddle.x);
  }
  function serve() {
    if (options().player.serveMs !== 0) return;
    sender.move(paddle.x);
    sender.launch();
    sender.flush(performance.now());
  }
  const locked = () => document.pointerLockElement === field;
  const moveTo = (event: PointerEvent) => {
    if (width <= 0) return;
    const offset = event.clientX - field.getBoundingClientRect().left;
    move(pointerPosition(offset, width, event.pointerType === 'mouse' ? options().sensitivity : 100));
  };
  field.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    lastPointer = event.pointerType;
    if (event.pointerType === 'mouse') return;
    event.preventDefault();
    touchId = event.pointerId;
    field.setPointerCapture(touchId);
    moveTo(event);
    serve();
  }, { signal });
  field.addEventListener('pointermove', event => {
    if (!event.isPrimary || locked()) return;
    if (event.pointerId === touchId || event.pointerType === 'mouse') moveTo(event);
  }, { signal });
  field.addEventListener('lostpointercapture', event => {
    if (touchId === event.pointerId) touchId = null;
  }, { signal });
  document.addEventListener('mousemove', event => {
    if (locked() && width > 0) move(paddle.x + mouseDelta(event.movementX, width, options().sensitivity));
  }, { signal });
  const unavailable = () => { if (!signal.aborted) onLock('unavailable'); };
  document.addEventListener('pointerlockchange', () => onLock(locked() ? 'locked' : 'unlocked'), { signal });
  document.addEventListener('pointerlockerror', unavailable, { signal });
  field.addEventListener('click', event => {
    if (event.detail && lastPointer !== 'mouse') return;
    serve();
    if (!event.detail || locked() || !options().mouseLock) return;
    if (!field.requestPointerLock) return unavailable();
    try {
      // Older browsers return void and dispatch pointerlockerror instead.
      void field.requestPointerLock()?.then(() => {
        if (signal.aborted && locked()) document.exitPointerLock();
      }).catch(unavailable);
    } catch { unavailable(); }
  }, { signal });
  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return;
    const code = event.code;
    if (code === 'Escape' && locked()) {
      document.exitPointerLock();
    } else if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      event.preventDefault();
      keys.add(code);
    } else if (code === 'KeyP' && !event.repeat) {
      options().togglePause();
    } else if (code === 'KeyW' || code === 'ArrowUp' || code === 'Space') {
      if (code === 'Space' && event.target instanceof HTMLButtonElement && event.target !== field) return;
      event.preventDefault();
      if (!event.repeat) serve();
    }
  }, { signal });
  window.addEventListener('keyup', event => { keys.delete(event.code); }, { signal });
  window.addEventListener('blur', () => keys.clear(), { signal });

  return {
    frame(now: number) {
      const dt = Math.max(0, Math.min(0.05, (now - lastFrame) / 1000));
      lastFrame = now;
      const player = options().player;
      const direction = Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA'));
      if (direction) move(paddle.x + direction * dt * 420);
      // Once the input settles, reconcile with respawns and changing paddle widths.
      else if (now - movedAt > 280) {
        paddle.x = player.paddleX;
        paddle.seenTick = options().tick;
      }
      paddle.x = clampPaddle(paddle.x, player.paddleWidth);
      sender.flush(now);
      return paddle;
    },
    dispose() {
      controller.abort();
      observer.disconnect();
      if (locked()) document.exitPointerLock();
      onLock('unlocked');
    },
  };
}
