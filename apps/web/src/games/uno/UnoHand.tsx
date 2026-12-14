import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Check, CopyPlus, Megaphone, MoveHorizontal } from 'lucide-react';
import type { RoomView, UnoAction, UnoCard, UnoGameView } from '@deshi/game';
import { TokenAvatar } from '../../ui';
import { cardLabel, UnoCardFace } from './UnoCards';
import { UnoDrawBadge } from './UnoCardFlight';
import UnoTurnMarker from './UnoTurnMarker';
import { DRAW_MS, type DrawFlight } from './useUnoCardFlight';

function handHint(game: UnoGameView, mine: boolean) {
  if (game.status === 'finished') return 'Ready for another round?';
  if (!mine) return 'Waiting for your turn';
  if (game.pendingDraw) {
    if (!game.playableCardIds.length) return 'No +2 in hand. Take the stack.';
    return `Play a +2 to pass ${game.pendingDraw + 2} cards on.`;
  }
  if (game.canPass) return 'Play the card you drew, or keep it and pass.';
  return game.playableCardIds.length ? 'Choose a highlighted card.' : 'No matches. Draw a card to keep going.';
}

export default function UnoHand({ game, mine, disabled, sayUno, catchable, seat, draw, onSayUno, onPlay, onAction }: {
  game: UnoGameView; mine: boolean; disabled: boolean; sayUno: boolean;
  draw?: DrawFlight;
  catchable: { id: string; name: string } | undefined;
  seat: RoomView['seats'][number] | undefined;
  onSayUno: () => void; onPlay: (card: UnoCard, element: HTMLButtonElement) => void; onAction: (action: UnoAction) => void;
}) {
  const handRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const hand = handRef.current;
    if (!hand) return;
    const measure = () => setOverflows(hand.scrollWidth > hand.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(hand);
    measure();
    return () => observer.disconnect();
  }, [game.hand.length]);
  const drawStyle = game.pendingDraw ? 'uno-take-stack' : game.playableCardIds.length ? 'uno-action-secondary' : 'uno-action-draw';
  return <section className={`uno-hand-area${mine ? ' is-my-turn' : ''}`} data-player-id={seat?.id} aria-label="Your hand">
    <div className="uno-hand-toolbar">
      <div className="uno-your-seat" aria-current={mine ? 'true' : undefined}>
        <span className="uno-player-avatar">
          {seat && <TokenAvatar token={seat.token} />}
          {mine && <UnoTurnMarker key={`turn-${game.turnNumber}`} />}
          {draw && <UnoDrawBadge key={draw.id} draw={draw} />}
        </span>
        <div>
          <h2><b>{seat?.name ?? 'Your hand'}</b> <small>You</small><span>{game.hand.length} {game.hand.length === 1 ? 'card' : 'cards'}</span></h2>
          <p>{handHint(game, mine)}</p>
        </div>
      </div>
      <div className="uno-hand-actions">
        {game.canDraw && <button className={drawStyle} disabled={disabled} onClick={() => onAction({ type: 'draw' })}>
          <CopyPlus size={19} />{game.pendingDraw ? `Draw ${game.pendingDraw}` : 'Draw card'}
        </button>}
        {game.canPass && <button className="uno-action-secondary" disabled={disabled} onClick={() => onAction({ type: 'pass' })}>Pass turn <ArrowRight size={18} /></button>}
        {game.canCallUno ? <button className="uno-call-button" disabled={disabled} onClick={() => onAction({ type: 'callUno' })}>
          <Megaphone size={20} /><strong>UNO!</strong>
        </button> : game.status === 'playing' && game.hand.length === 2 && mine ? (
          <button className="uno-call-button" aria-label="Say UNO" aria-pressed={sayUno} disabled={disabled} onClick={onSayUno}>
            {sayUno ? <><Check size={20} /><span><strong>UNO</strong> ready</span></> : <><Megaphone size={20} /><span>Say <strong>UNO</strong></span></>}
          </button>
        ) : null}
        {catchable && <button className="uno-action-secondary" disabled={disabled} onClick={() => onAction({ type: 'catchUno', playerId: catchable.id })}>Catch {catchable.name}!</button>}
      </div>
    </div>
    {overflows && <p className="uno-hand-scroll-hint"><MoveHorizontal size={13} />Swipe to see all cards</p>}
    <div className="uno-hand" ref={handRef} style={{ '--hand-gaps': Math.max(1, game.hand.length - 1) } as CSSProperties}>{game.hand.map((card) => {
      const playable = game.playableCardIds.includes(card.id);
      const arrival = draw?.targets.find(target => target.cardId === card.id);
      const style = arrival ? { '--arrival': `${arrival.delay + DRAW_MS - 100}ms` } as CSSProperties : undefined;
      return <button key={card.id} className={`uno-hand-card${playable ? ' is-playable' : ''}${arrival ? ' is-arriving' : ''}`} style={style} disabled={disabled || !playable}
        aria-label={`Play ${cardLabel(card)}`} onClick={(event) => onPlay(card, event.currentTarget)}><UnoCardFace card={card} /></button>;
    })}</div>
  </section>;
}
