import { describe, expect, test } from 'bun:test';
import { isSkybreakPage, isAfterglowPage, isBreakerPage, isTycoonPage, isUnoPage } from './navigation';

describe('game navigation', () => {
  test('Skybreak has its own route for direct launches and invitations', () => {
    const link = new URL('https://example.test/games/skybreak/?room=ABCDEF');
    expect(isSkybreakPage(link)).toBe(true);
    expect(isSkybreakPage(new URL('https://example.test/games/skybreak'))).toBe(true);
    expect(isAfterglowPage(link) || isTycoonPage(link) || isUnoPage(link) || isBreakerPage(link)).toBe(false);
    expect(isSkybreakPage(new URL('https://example.test/?room=ABCDEF'))).toBe(false);
  });

  test('Afterglow accepts direct links and race invites without taking over other games', () => {
    const invite = new URL('https://example.test/games/afterglow/?room=ABCDEF');
    expect(isAfterglowPage(invite)).toBe(true);
    expect(isAfterglowPage(new URL('https://example.test/games/afterglow'))).toBe(true);
    expect(isAfterglowPage(new URL('https://example.test/?room=ABCDEF'))).toBe(false);
    expect(isTycoonPage(invite) || isUnoPage(invite) || isBreakerPage(invite)).toBe(false);
  });

  test('opens the game catalogue at the home address', () => {
    expect(isTycoonPage(new URL('https://example.test/'))).toBe(false);
  });

  test('routes Brick Breaker and its private invites separately', () => {
    const invite = new URL('https://example.test/games/brick-breaker/?room=ABCDEF');
    expect(isBreakerPage(invite)).toBe(true);
    expect(isBreakerPage(new URL('https://example.test/games/brick-breaker'))).toBe(true);
    expect(isTycoonPage(invite)).toBe(false);
    expect(isUnoPage(invite)).toBe(false);
    expect(isBreakerPage(new URL('https://example.test/?room=ABCDEF'))).toBe(false);
  });

  test('opens Deshi Tycoon from its own address or an existing invite', () => {
    expect(isTycoonPage(new URL('https://example.test/games/deshi-tycoon'))).toBe(true);
    expect(isTycoonPage(new URL('https://example.test/games/deshi-tycoon/'))).toBe(true);
    expect(isTycoonPage(new URL('https://example.test/games/deshi-tycoon?room=ABC123'))).toBe(true);
    expect(isTycoonPage(new URL('https://example.test/?room=ABC123'))).toBe(true);
  });

  test('does not treat another game’s invite as a Deshi Tycoon invite', () => {
    expect(isTycoonPage(new URL('https://example.test/games/another-game?room=ABC123'))).toBe(false);
  });

  test('opens UNO from its own address and keeps invites separate', () => {
    expect(isUnoPage(new URL('https://example.test/games/uno'))).toBe(true);
    expect(isUnoPage(new URL('https://example.test/games/uno/?room=ABCDEF'))).toBe(true);
    expect(isTycoonPage(new URL('https://example.test/games/uno?room=ABCDEF'))).toBe(false);
    expect(isUnoPage(new URL('https://example.test/?room=ABCDEF'))).toBe(false);
    expect(isUnoPage(new URL('https://example.test/games/deshi-tycoon'))).toBe(false);
  });
});
