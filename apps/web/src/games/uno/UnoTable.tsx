import { useEffect, useState, type CSSProperties } from 'react';
import { CircleHelp, History, Layers, RotateCcw, Trophy } from 'lucide-react';
import type { UnoAction, UnoCard, UnoGameView } from '@deshi/game';
import TurnCountdown from '../../TurnCountdown';
import { cardLabel, UnoCardBack, UnoCardFace } from './UnoCards';
import UnoHand from './UnoHand';
import UnoMatchHint from './UnoMatchHint';
import UnoColorPicker from './UnoColorPicker';
import UnoPlayers from './UnoPlayers';
import UnoCardFlight, { UnoDrawFlight } from './UnoCardFlight';
import UnoDirectionMark from './UnoDirectionMark';
import { useUnoCardFlight } from './useUnoCardFlight';
import type { UnoRoomClient } from './types';
import './uno-table.css';

function Sparks({ count }: { count: number }) {
  return <span className="uno-sparks" aria-hidden="true">{Array.from({ length: count }, (_, i) =>
    <i key={i} style={{
      '--angle': `${360 * i / count}deg`,
      '--distance': `${90 + (i * 47) % 106}px`,
      animationDelay: `${(i * 31) % 100}ms`,
    } as CSSProperties} />
  )}</span>;
}

export default function UnoTable({ client, game, onRules, deal = false }: { deal?: boolean; client: UnoRoomClient; game: UnoGameView; onRules: () => void }) {
  const [wildCard, setWildCard] = useState<Extract<UnoCard, { color: 'wild' }> | null>(null);
  const [sayUno, setSayUno] = useState(false);
  const { session, pending, connection } = client;
  const { tableRef, discardRef, flight, draws, preparePlay, finishFlight, finishDraw } = useUnoCardFlight(game, session?.playerId, connection, deal);
  const [impact, setImpact] = useState<number | null>(null);
  const turnPlayerId = game.status === 'playing' ? game.turnPlayerId : null;
  useEffect(() => { setWildCard(null); setSayUno(false); }, [turnPlayerId, game.hand.length, game.status]);
  if (!session) return null;
  const { view, playerId } = session;
  const mine = turnPlayerId === playerId;
  const disabled = !!pending || connection !== 'online';
  const current = view.seats.find((seat) => seat.id === turnPlayerId);
  const winner = game.status === 'finished' ? view.seats.find((seat) => seat.id === game.winnerId) : null;
  const catchable = view.seats.find((seat) => seat.id === game.catchablePlayerId && seat.id !== playerId);
  const status = game.status === 'finished' ? `${winner?.name ?? 'A player'} wins!` : mine ? 'Your turn' : `${current?.name ?? 'Your friend'}’s turn`;
  function act(action: UnoAction) { void client.command({ type: 'uno', action }); }
  function play(card: UnoCard, element: HTMLButtonElement) {
    preparePlay(card.id, element);
    if (card.color === 'wild') setWildCard(card);
    else act({ type: 'play', cardId: card.id, sayUno });
  }

  return <div className="uno-play-layout" ref={tableRef}>
    <section className={`uno-arena${mine ? ' is-my-turn' : ''}`} aria-label="Card table">
      <UnoPlayers room={view} game={game} playerId={playerId} draws={draws} />
      <div className="uno-table-center">
        <div className="turn-heading"><div className={`uno-turn-message${mine ? ' is-yours' : ''}`} role="status"><h1 key={game.turnNumber}>{status}</h1></div>
          {game.status === 'playing' && view.turnTimer && <TurnCountdown timer={view.turnTimer} serverTime={view.serverTime} />}</div>
        <div className="uno-play-surface">
          <UnoDirectionMark direction={game.direction} />
          <div className="uno-pile uno-pile-draw">
            <button className="uno-draw-pile" disabled={disabled || !game.canDraw} onClick={() => act({ type: 'draw' })} aria-label={game.pendingDraw ? `Draw ${game.pendingDraw} cards` : 'Draw a card'}>
              <UnoCardBack />
              {game.pendingDraw > 0 && <span key={game.pendingDraw} className="uno-stack-total">+{game.pendingDraw}</span>}
            </button>
            <span className="uno-deck-count" title={`${game.drawCount} cards in the deck`}>
              <Layers size={14} aria-hidden="true" /><span className="sr-only">Deck </span>{game.drawCount}
            </span>
          </div>
          <div className="uno-pile uno-pile-discard">
            {impact === game.lastPlay?.id && <Sparks key={impact} count={22} />}
            <div className="uno-discard" ref={discardRef} role="img" aria-label={`Top card: ${cardLabel(game.topCard)}`}><UnoCardFace card={flight?.underneath ?? game.topCard} /></div>
          </div>
        </div>
        <p className={`uno-match-hint${game.pendingDraw ? ' is-stacking' : ''}`} aria-live="polite" aria-atomic="true">
          <UnoMatchHint game={game} mine={mine} />
        </p>
      </div>
      {game.status === 'finished' && !flight && !draws.length && <div className="uno-round-result"><span className="uno-trophy"><Sparks count={44} /><Trophy size={32} /></span><h2>{game.winnerId === playerId ? 'Nicely played.' : `${winner?.name ?? 'The winner'} takes the round.`}</h2><p>{game.winnerId === playerId ? 'An empty hand. A very full ego.' : 'There’s always the rematch.'}</p>{view.hostId === playerId ? <button className="uno-button uno-button-primary" disabled={disabled} onClick={() => void client.command({ type: 'rematch' })}><RotateCcw size={17} />Play again</button> : <p>Your host can start another round.</p>}</div>}
    </section>
    <UnoHand game={game} mine={mine} disabled={disabled} sayUno={sayUno} catchable={catchable} seat={view.seats.find((seat) => seat.id === playerId)} draw={draws.findLast(draw => draw.playerId === playerId)} onSayUno={() => setSayUno(!sayUno)} onPlay={play} onAction={act} />
    {flight && <UnoCardFlight key={flight.id} flight={flight} onFinish={(id) => {
      if (!/^\d$/.test(flight.card.value)) setImpact(id);
      finishFlight(id);
    }} />}
    {draws.map(draw => <UnoDrawFlight key={draw.id} draw={draw} onFinish={finishDraw} />)}
    <div className="uno-arena-tools"><details className="uno-history"><summary><History size={15} />Recent moves</summary><ol>{game.log.slice(-5).reverse().map((entry) => <li key={entry.id}>{entry.text}</li>)}</ol></details><button onClick={onRules}><CircleHelp size={15} />Table rules</button></div>
    <p className="uno-latest-move" aria-live="polite">{game.log.at(-1)?.text}</p>
    {wildCard && <UnoColorPicker card={wildCard} hand={game.hand} disabled={disabled} onClose={() => setWildCard(null)}
      onChoose={(color) => { act({ type: 'play', cardId: wildCard.id, color, sayUno }); setWildCard(null); }} />}
  </div>;
}
