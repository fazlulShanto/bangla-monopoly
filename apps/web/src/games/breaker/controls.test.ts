import { describe, expect, test } from 'bun:test';
import { clampPaddle, mouseDelta, paddleSender, pointerPosition, sensitivityPercent } from './controls';

describe('Brick Breaker paddle controls', () => {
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
