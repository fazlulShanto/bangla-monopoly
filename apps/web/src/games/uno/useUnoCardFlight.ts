import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { UnoCard, UnoGameView } from '@deshi/game';
import type { UnoRoomClient } from './types';

export const CARD_FLIGHT_MS = 440;
export const DRAW_MS = 395;

type CardOrigin = { x: number; y: number; width: number; rotation: number };
export type DrawFlight = {
  id: number;
  playerId: string;
  count: number;
  delay: number;
  origin: CardOrigin;
  targets: (CardOrigin & { delay: number; cardId?: string })[];
};
export type CardFlight = {
  id: number;
  card: UnoCard;
  underneath: UnoCard;
  fromOpponent: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  origin: CardOrigin;
};

function locate(element: HTMLElement, rotation: number, width = element.offsetWidth): CardOrigin {
  const rect = element.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width, rotation };
}

function locateCard(card: HTMLElement) {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(card).transform);
  return locate(card, Math.atan2(matrix.b, matrix.a) * 180 / Math.PI);
}

function openingDeal(table: HTMLElement) {
  const pile = table.querySelector<HTMLElement>('.uno-draw-pile');
  const hand = table.querySelector<HTMLElement>('.uno-hand');
  if (!pile || !hand || document.hidden) return [];
  const deck = locateCard(pile);
  const stagger = 58;
  const cards = Array.from(table.querySelectorAll<HTMLElement>('.uno-discard, .uno-hand-card'));
  const animations = cards.map((card, index) => {
    const target = locate(card, 0);
    const transform = getComputedStyle(card).transform;
    const pose = new DOMMatrixReadOnly(transform);
    const dx = deck.x - target.x + pose.m41;
    const dy = deck.y - target.y + pose.m42;
    return card.animate([
      { opacity: 0, transform: `translate(${dx}px, ${dy}px) perspective(700px) rotate(-38deg) rotateY(84deg) scale(${deck.width / target.width})` },
      { opacity: 1, offset: .12 },
      { transform: `translate(${dx * .5}px, ${dy * .5 - 36}px) perspective(700px) rotate(-17deg) rotateX(-14deg) rotateY(40deg) scale(1.08)`, offset: .5 },
      { transform },
    ], { delay: index * stagger, duration: DRAW_MS, easing: 'cubic-bezier(.4, 0, .25, 1)', fill: 'backwards' });
  });
  // Allow the fan to travel outside its scroll container only while dealing.
  animations.push(hand.animate({ overflow: ['visible', 'visible'] }, DRAW_MS + (cards.length - 1) * stagger));
  return animations;
}

function handPosition(table: HTMLElement, playerId: string): CardOrigin | undefined {
  const seat = Array.from(table.querySelectorAll<HTMLElement>('[data-player-id]')).find(element => element.dataset.playerId === playerId);
  const hand = seat?.querySelector<HTMLElement>('.uno-opponent-hand, .uno-hand');
  if (!seat || !hand) return;
  const card = hand.querySelector<HTMLElement>('.uno-hidden-card, .uno-hand-card');
  return locate(hand, seat.dataset.seat === 'west' ? 90 : seat.dataset.seat === 'east' ? -90 : 0, card?.offsetWidth ?? 50);
}

export function drawsSince(game: Pick<UnoGameView, 'log' | 'lastPlay'>, lastId: number, reduced: boolean) {
  const play = game.lastPlay;
  return game.log.flatMap(({ id, draw }) => {
    if (!draw || id <= lastId) return [];
    // Let a play that triggered a penalty land before dealing the penalty.
    const afterPlay = play && play.id > lastId && play.id < id;
    return [{ id, ...draw, delay: afterPlay && !reduced ? CARD_FLIGHT_MS - 100 : 0 }];
  });
}

function measureDraws(table: HTMLElement, game: UnoGameView, previous: UnoGameView, playerId: string | undefined, reduced: boolean) {
  const events = drawsSince(game, previous.log.at(-1)?.id ?? 0, reduced);
  if (!events.length) return [];
  const pile = table.querySelector<HTMLElement>('.uno-draw-pile');
  const draws: DrawFlight[] = [];
  if (!pile) return draws;
  const origin = locateCard(pile);
  for (const draw of events) {
    const target = handPosition(table, draw.playerId);
    if (!target) continue;
    const local = draw.playerId === playerId ? table.querySelector<HTMLElement>('.uno-hand') : null;
    if (local) local.scrollLeft = local.scrollWidth;
    const cards = local ? Array.from(local.querySelectorAll<HTMLElement>('.uno-hand-card')).slice(-draw.count) : [];
    const left = local?.getBoundingClientRect().left ?? 0;
    // Cap the spread between the first and last cards in a long stack.
    const stagger = Math.min(80, 720 / draw.count);
    const targets = reduced ? [] : Array.from({ length: draw.count }, (_, index) => {
      const delay = draw.delay + index * stagger;
      const card = cards[index];
      if (!card) return { ...target, delay };
      const position = locateCard(card);
      return { ...position, x: Math.max(position.x, left + position.width / 2), delay, cardId: game.hand.at(index - draw.count)?.id };
    });
    draws.push({ ...draw, origin, targets });
  }
  return draws;
}

export function useUnoCardFlight(game: UnoGameView, playerId: string | undefined, connection: UnoRoomClient['connection'], deal: boolean) {
  const tableRef = useRef<HTMLDivElement>(null);
  const discardRef = useRef<HTMLDivElement>(null);
  const observed = useRef({ game, connection });
  const prepared = useRef<{ cardId: string; origin: CardOrigin } | null>(null);
  const [flight, setFlight] = useState<CardFlight | null>(null);
  const [draws, setDraws] = useState<DrawFlight[]>([]);
  const finishDraw = useCallback((id: number) => {
    setDraws(current => current.filter(draw => draw.id !== id));
  }, []);
  const finishFlight = useCallback((id: number) => {
    setFlight((current) => current?.id === id ? null : current);
  }, []);

  useLayoutEffect(() => {
    if (!deal || !tableRef.current) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (preference.matches) return;
    const cards = openingDeal(tableRef.current);
    const cancel = () => cards.forEach(card => card.cancel());
    preference.addEventListener('change', cancel);
    window.addEventListener('resize', cancel);
    return () => {
      cancel();
      preference.removeEventListener('change', cancel);
      window.removeEventListener('resize', cancel);
    };
  }, [deal]);

  function preparePlay(cardId: string, element: HTMLButtonElement) {
    prepared.current = { cardId, origin: locateCard(element) };
  }

  useLayoutEffect(() => {
    const previous = observed.current;
    observed.current = { game, connection };
    if (connection !== 'online' || previous.connection !== 'online' || document.hidden
      || (game.log.at(-1)?.id ?? 0) < (previous.game.log.at(-1)?.id ?? 0)) {
      setFlight(null);
      setDraws([]);
      prepared.current = null;
      return;
    }
    const table = tableRef.current;
    const discard = discardRef.current;
    if (!table || !discard) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const incoming = measureDraws(table, game, previous.game, playerId, reduced);
    if (incoming.length) setDraws(current => [...current, ...incoming]);
    const play = game.lastPlay;
    if (!play || play.id === previous.game.lastPlay?.id) return;
    if (reduced) {
      setFlight(null);
      prepared.current = null;
      return;
    }
    const target = discard.getBoundingClientRect();
    let origin: CardOrigin | undefined;
    if (play.playerId === playerId && prepared.current?.cardId === game.topCard.id) {
      origin = prepared.current.origin;
    } else {
      origin = handPosition(table, play.playerId);
    }
    prepared.current = null;
    if (!origin) { setFlight(null); return; }
    setFlight({
      id: play.id, fromOpponent: play.playerId !== playerId, card: game.topCard, underneath: previous.game.topCard,
      x: target.x + target.width / 2, y: target.y + target.height / 2,
      width: discard.offsetWidth, height: discard.offsetHeight, origin,
    });
  }, [game, playerId, connection]);

  useEffect(() => {
    const finish = () => {
      if (flight) finishFlight(flight.id);
      setDraws(current => current.length ? [] : current);
    };
    const resized = () => { prepared.current = null; finish(); };
    const scrolled = (event: Event) => {
      prepared.current = null;
      if (event.target instanceof Element && event.target.classList.contains('uno-hand')) return;
      finish();
    };
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const changedPreference = () => { if (preference.matches) finish(); };
    // Finish if the viewport changes so a card cannot land at an obsolete position.
    window.addEventListener('resize', resized);
    window.addEventListener('scroll', scrolled, true);
    document.addEventListener('visibilitychange', finish);
    preference.addEventListener('change', changedPreference);
    const timeout = flight ? setTimeout(() => finishFlight(flight.id), CARD_FLIGHT_MS + 100) : null;
    return () => {
      if (timeout !== null) clearTimeout(timeout);
      window.removeEventListener('resize', resized);
      window.removeEventListener('scroll', scrolled, true);
      document.removeEventListener('visibilitychange', finish);
      preference.removeEventListener('change', changedPreference);
    };
  }, [flight, finishFlight]);

  return { tableRef, discardRef, flight, draws, preparePlay, finishFlight, finishDraw };
}
