import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { RoomView, UnoGameView } from '@deshi/game';
import UnoColorPicker from './UnoColorPicker';
import UnoMatchHint from './UnoMatchHint';
import UnoTable from './UnoTable';
import type { UnoRoomClient } from './types';

const wild = { id: 'wild', color: 'wild', value: 'wild' } as const;
const seven = { id: 'blue-7', color: 'blue', value: '7' } as const;
const game: UnoGameView = {
  status: 'playing', turnNumber: 1, turnPlayerId: 'a', direction: 1, topCard: { ...seven, id: 'discard' },
  currentColor: 'blue', lastPlay: null, drawCount: 79, pendingDraw: 0, log: [],
  players: ['a', 'b'].map(id => ({ id, cardCount: 2, status: 'active', uno: false })),
  hand: [wild, seven], playableCardIds: [wild.id, seven.id],
  canDraw: true, canPass: false, canCallUno: false, catchablePlayerId: null,
};

function hint(state: UnoGameView) {
  return renderToStaticMarkup(<UnoMatchHint game={state} mine />).replace(/<[^>]+>/g, '');
}

describe('UNO table guidance', () => {
  test('names the color and the matching face, and only the chosen color after a Wild', () => {
    expect(hint(game)).toBe('Match blue or 7');
    for (const value of ['skip', 'reverse', 'draw2'] as const) {
      expect(hint({ ...game, topCard: { ...seven, value } })).toBe(`Match blue or ${value === 'draw2' ? '+2' : value}`);
    }
    for (const value of ['wild', 'wild4'] as const) {
      expect(hint({ ...game, topCard: { ...wild, value }, currentColor: 'yellow' })).toBe('Match yellow');
    }
  });

  test('a pending draw or playable drawn card replaces the normal match instruction', () => {
    const stack = { ...game, topCard: { ...seven, value: 'draw2' }, pendingDraw: 4 } as const;
    expect(hint(stack)).toBe('Any +2 or Draw 4');
    expect(hint({ ...stack, playableCardIds: [] })).toBe('Draw 4 and miss this turn');
    expect(hint({ ...game, canPass: true, canDraw: false })).toContain('Play it or pass');
  });

  test('the Wild picker counts only colored cards and leaves every color selectable', () => {
    const html = renderToStaticMarkup(<UnoColorPicker card={wild} hand={[wild, seven, { ...seven, id: 'blue-8', value: '8' }]}
      disabled={false} onChoose={() => {}} onClose={() => {}} />);
    expect(html).toContain('<strong>blue</strong><span>2 in hand</span>');
    expect(html.match(/0 in hand/g)).toHaveLength(3);
    expect(html).not.toContain('disabled');
  });

  test('exactly one turn marker follows the active seat and only the acting player can arm UNO', () => {
    const view: RoomView = {
      code: 'MATCH7', gameType: 'uno', kind: 'practice', hostId: 'a', revision: 1, startingCash: 0,
      seats: game.players.map(({ id }) => ({ id, name: id, token: 'cat', color: 'red', kind: 'human', connected: true, ready: true })),
      game: null, unoGame: game, turnTimer: null, serverTime: 0,
    };
    const client: UnoRoomClient = {
      session: { playerId: 'a', view }, pending: null, connection: 'online', error: null,
      create: async () => false, join: async () => false, command: async () => false, breakerInput: async () => false,
      reconnect: () => {}, clearError: () => {},
    };
    for (const turnPlayerId of ['a', 'b']) {
      const turn = { ...game, turnPlayerId, canDraw: turnPlayerId === 'a', playableCardIds: turnPlayerId === 'a' ? game.playableCardIds : [] };
      const html = renderToStaticMarkup(<UnoTable client={client} game={turn} onRules={() => {}} />);
      expect(html.match(/class="uno-turn-marker"/g)).toHaveLength(1);
      const hand = html.slice(html.indexOf('aria-label="Your hand"'));
      expect(hand.includes('uno-turn-marker')).toBe(turnPlayerId === 'a');
      expect(hand.includes('aria-label="Say UNO"')).toBe(turnPlayerId === 'a');
    }
  });
});
