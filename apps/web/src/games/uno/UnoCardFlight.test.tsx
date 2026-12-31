import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import UnoCardFlight, { UnoDrawBadge, UnoDrawFlight } from './UnoCardFlight';
import { drawsSince, type CardFlight, type DrawFlight } from './useUnoCardFlight';

describe('UNO draw feedback', () => {
  const events = {
    lastPlay: { id: 8, playerId: 'b' },
    log: [
      { id: 7, text: 'First draw', draw: { playerId: 'a', count: 1 } },
      { id: 8, text: 'Wild +4' },
      { id: 9, text: 'Penalty', draw: { playerId: 'c', count: 4 } },
      { id: 10, text: 'Round over' },
    ],
  };

  test('keeps all new draws across batched snapshots and never replays a seen draw', () => {
    const draws = drawsSince(events, 6, false);
    expect(draws).toHaveLength(2);
    expect(draws[0]).toEqual({ id: 7, playerId: 'a', count: 1, delay: 0 });
    expect(draws[1]).toMatchObject({ id: 9, playerId: 'c', count: 4 });
    expect(draws[1].delay).toBeGreaterThan(0);
    expect(drawsSince(events, 8, false)).toEqual([{ id: 9, playerId: 'c', count: 4, delay: 0 }]);
    expect(drawsSince(events, 9, false)).toEqual([]);
    expect(drawsSince(events, 10, false)).toEqual([]);
  });

  test('shows the exact amount even without motion and renders only card backs in transit', () => {
    const [receipt] = drawsSince(events, 7, true);
    expect(receipt.delay).toBe(0);
    const origin = { x: 100, y: 100, width: 60, rotation: -6 };
    const draw: DrawFlight = { ...receipt, origin, targets: [] };
    const render = () => renderToStaticMarkup(<><UnoDrawBadge draw={draw} /><UnoDrawFlight draw={draw} onFinish={() => {}} /></>);
    expect(render()).toContain('>+4</span>');
    expect(render()).not.toContain('uno-dealt-card');
    draw.targets = Array.from({ length: 4 }, (_, index) => ({ ...origin, x: 200, delay: index * 80 }));
    const html = render();
    expect(html.match(/class="uno-card-back"/g)).toHaveLength(4);
    expect(html).not.toContain('uno-card-face');
  });
});

test('only an opponent play flips from a back to the confirmed face', () => {
  const flight: CardFlight = {
    id: 2, card: { id: 'blue-3', color: 'blue', value: '3' },
    underneath: { id: 'red-3', color: 'red', value: '3' },
    x: 120, y: 160, width: 100, height: 147, fromOpponent: true,
    origin: { x: 25, y: 50, width: 42, rotation: -90 },
  };
  const render = (fromOpponent: boolean) => renderToStaticMarkup(
    <UnoCardFlight flight={{ ...flight, fromOpponent }} onFinish={() => {}} />
  );
  const opponent = render(true);
  expect(opponent).toContain('uno-card-back');
  expect(opponent).toContain('uno-color-blue');
  expect(opponent).not.toContain('uno-color-red');
  const local = render(false);
  expect(local).not.toContain('uno-card-back');
  expect(local).toContain('uno-color-blue');
});
