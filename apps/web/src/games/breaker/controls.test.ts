import { describe, expect, onTestFinished, test } from 'bun:test';
import { clampPaddle, installPaddleControls, mouseDelta, paddleSender, pointerPosition, sensitivityPercent } from './controls';

function unlockedMouse() {
  let left = 100;
  let reads = 0;
  const field = Object.assign(new EventTarget(), {
    getBoundingClientRect() { reads++; return { left, width: 360 }; },
  });
  const globals = {
    window: new EventTarget(), document: new EventTarget(),
    ResizeObserver: class { observe() {} disconnect() {} },
  };
  const restore = Object.entries(globals).map(([key, value]) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    return () => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    };
  });
  const drawn: number[] = [];
  const sent: number[] = [];
  const state = {
    player: {
      id: 'a', level: 1, lives: 3, score: 0, combo: 0, status: 'active' as const, serveMs: null,
      bricks: [1], paddleX: 180, paddleWidth: 78, twinX: null, fireballMs: 0, twinMs: 0, wideMs: 0,
      balls: [{ id: 1, x: 180, y: 300, vx: 120, vy: -240 }], drops: [],
    },
    sensitivity: 100, tick: 1, mouseLock: false, togglePause() {},
    send: (x: number) => { sent.push(x); return new Promise<boolean>(() => {}); },
  };
  const controls = installPaddleControls(field as unknown as HTMLButtonElement, () => state, () => {}, p => drawn.push(p.x));
  onTestFinished(() => {
    controls.dispose();
    for (const reset of restore) reset();
  });
  return {
    drawn, sent, state, frame: controls.frame,
    reads: () => reads,
    shift() { left += 50; window.dispatchEvent(new Event('resize')); },
    move(x: number, type = 'pointermove', time?: number) {
      const event = Object.assign(new Event(type), { clientX: x + left, pointerType: 'mouse', isPrimary: true });
      if (time !== undefined) Object.defineProperty(event, 'timeStamp', { value: time });
      field.dispatchEvent(event);
    },
  };
}

describe('Brick Breaker paddle controls', () => {
  test('free mouse draws immediately between frames and sends only the last position', () => {
    const mouse = unlockedMouse();
    const initialReads = mouse.reads();
    mouse.move(80);
    mouse.move(300);
    mouse.move(120);
    expect(mouse.drawn).toEqual([80, 300, 120]);
    expect(mouse.reads()).toBe(initialReads);
    expect(mouse.sent).toEqual([]);
    mouse.frame(performance.now());
    expect(mouse.sent).toEqual([120]);
    mouse.shift();
    mouse.move(210);
    expect(mouse.drawn.at(-1)).toBeCloseTo(210);
  });

  test('an older pointermove cannot undo a newer raw mouse sample', () => {
    const mouse = unlockedMouse();
    mouse.move(290, 'pointerrawupdate', 20);
    mouse.move(120, 'pointermove', 15);
    mouse.move(290, 'pointermove', 20);
    expect(mouse.drawn).toEqual([290]);
    mouse.move(130, 'pointermove', 30);
    expect(mouse.drawn.at(-1)).toBeCloseTo(130);
  });

  test('fast exits reach the edge and stale server positions cannot undo the last move', () => {
    const mouse = unlockedMouse();
    const start = performance.now();
    mouse.move(270);
    mouse.move(365, 'pointerleave');
    expect(mouse.frame(start).x).toBe(321);
    mouse.move(80);
    mouse.move(-8, 'pointerleave');
    expect(mouse.frame(start + 40).x).toBe(39);
    mouse.move(250);
    mouse.frame(start + 80);
    mouse.state.player.paddleX = 39;
    expect(mouse.frame(start + 500).x).toBeCloseTo(250);
  });

  test('mouse sensitivity scales relative movement, and damaged preferences use the default', () => {
    expect(sensitivityPercent('145')).toBe(145);
    for (const invalid of ['', '2500', 'NaN', '-1', 'Infinity']) expect(sensitivityPercent(invalid)).toBe(100);
    expect(mouseDelta(-10, 360, 50)).toBe(-5);
    expect(mouseDelta(20, 720, 150)).toBe(15);
  });

  test('touch input tracks board coordinates at different screen sizes', () => {
    for (const width of [270, 360, 540]) {
      expect(pointerPosition(width / 4, width)).toBe(90);
      expect(pointerPosition(3 * width / 4, width)).toBe(270);
      expect(clampPaddle(pointerPosition(-20, width), 78)).toBe(39);
      expect(clampPaddle(pointerPosition(width + 20, width), 120)).toBe(300);
    }
  });

  test('mouse fallback can reach both edges, including at the slowest speed', () => {
    for (const gain of [25, 100, 250]) {
      expect(pointerPosition(0, 360, gain)).toBe(0);
      expect(pointerPosition(180, 360, gain)).toBe(180);
      expect(pointerPosition(360, 360, gain)).toBe(360);
    }
    expect(pointerPosition(200, 360, 50)).toBeLessThan(200);
    expect(pointerPosition(200, 360, 200)).toBeGreaterThan(200);
  });

  test('a congested connection coalesces moves and protects the launch from reordered packets', async () => {
    const sent: Array<[number, boolean]> = [];
    const replies: ((ok: boolean) => void)[] = [];
    const sender = paddleSender((x, launch) => new Promise(resolve => {
      sent.push([x, launch]);
      replies.push(resolve);
    }));
    sender.move(80);
    sender.flush(0);
    sender.move(90);
    sender.flush(8);
    sender.launch();
    sender.flush(9);
    sender.move(100);
    sender.flush(48);
    sender.move(130);
    sender.flush(96);
    expect(sent).toEqual([[80, false], [90, true], [100, true]]);
    replies[2](true);
    await Bun.sleep(0);
    sender.move(140);
    sender.flush(110);
    expect(sent.at(-1)).toEqual([140, false]);
    replies[0](false);
    replies[1](false);
    replies[3](true);
    await Bun.sleep(0);
    sender.flush(170);
    expect(sent).toHaveLength(4);
  });

  test('a failed final movement retries even if the cursor stops', async () => {
    const sent: number[] = [];
    const sender = paddleSender(async x => { sent.push(x); return sent.length > 1; });
    sender.move(170.52);
    sender.flush(5);
    await Bun.sleep(0);
    sender.flush(80);
    await Bun.sleep(0);
    sender.flush(140);
    expect(sent).toEqual([170.5, 170.5]);
  });
});
