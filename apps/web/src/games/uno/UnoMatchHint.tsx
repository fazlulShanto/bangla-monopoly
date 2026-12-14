import type { UnoGameView } from '@deshi/game';
import { CardMark } from './UnoCards';

type MatchState = Pick<UnoGameView, 'status' | 'topCard' | 'currentColor' | 'pendingDraw' | 'playableCardIds' | 'canPass'>;

export default function UnoMatchHint({ game, mine }: { game: MatchState; mine: boolean }) {
  const { currentColor, topCard, pendingDraw } = game;
  if (game.status === 'finished') return <>The round is complete.</>;
  if (pendingDraw) {
    if (mine && !game.playableCardIds.length) return <>Draw {pendingDraw} and miss this turn</>;
    return <><strong>Any +2</strong> or <strong>Draw {pendingDraw}</strong></>;
  }

  const color = <strong className={`uno-match-color uno-color-${currentColor}`}>{currentColor}</strong>;
  if (game.canPass) return <>{color} Play it or pass</>;

  const { value } = topCard;
  return <>
    <span className="uno-match-verb">Match</span> {color}
    {topCard.color !== 'wild' && <> or <strong className={`uno-match-value uno-card-${value}`}>
      <CardMark card={topCard} />
      {(value === 'skip' || value === 'reverse') && <span className="uno-match-action">{value}</span>}
    </strong></>}
  </>;
}
