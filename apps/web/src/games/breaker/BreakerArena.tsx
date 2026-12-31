import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, MousePointer2, Play, RotateCcw, Trophy } from 'lucide-react';
import {
  BREAKER_BOARD,
  BREAKER_LEVELS,
  type BreakerBoost,
  type BreakerGameView,
  type BreakerPlayerView,
  type SeatView,
} from '@deshi/game';
import type { useRoom } from '../../useRoom';
import { TokenAvatar } from '../../ui';
import { BreakerBoostIcon } from './BreakerArt';
import { boostColors } from './artwork';
import { installPaddleControls, type ControlOptions, type MouseMode } from './controls';
import { createBoardRenderer } from './renderer';
import './breaker-arena.css';

type Client = ReturnType<typeof useRoom>;
type ArenaProps = {
  client: Client;
  game: BreakerGameView;
  sensitivity: number;
  mouseLock: boolean;
  menuOpen: boolean;
  togglePause: () => void;
};
const twoDigits = (n: number) => String(n).padStart(2, '0');
const score = (n: number) => String(n).padStart(6, '0');

const boostDetails = {
  multiball: ['Multiball', 'Add two balls, up to six.'],
  twin: ['Twin paddle', 'A second paddle mirrors yours.'],
  fireball: ['Fireball', 'Burn straight through bricks.'],
  wide: ['Wide paddle', 'Cover more of the board.'],
};

export function BoostLegend({ boosts }: { boosts: readonly BreakerBoost[] }) {
  return (
    <ul className="bb-legend">
      {boosts.map((boost) => (
        <li key={boost}>
          <span style={{ color: boostColors[boost] }}>
            <BreakerBoostIcon boost={boost} size={20} />
          </span>
          <div>
            <strong>{boostDetails[boost][0]}</strong>
            <small>{boostDetails[boost][1]}</small>
          </div>
        </li>
      ))}
    </ul>
  );
}

function ActiveBoosts({ player }: { player: BreakerPlayerView }) {
  const boosts: [BreakerBoost, number][] = [
    ['multiball', player.balls.length > 1 ? player.balls.length : 0],
    ['twin', Math.ceil(player.twinMs / 1000)],
    ['fireball', Math.ceil(player.fireballMs / 1000)],
    ['wide', Math.ceil(player.wideMs / 1000)],
  ];
  return (
    <span className="bb-active-boosts">
      {boosts.map(
        ([boost, value]) =>
          value > 0 && (
            <span key={boost} style={{ color: boostColors[boost] }} title={boostDetails[boost][0]}>
              <BreakerBoostIcon boost={boost} size={14} />
              {value}
              {boost !== 'multiball' && 's'}
            </span>
          ),
      )}
      {player.combo >= 2 && <span className="bb-combo">{player.combo} hits</span>}
    </span>
  );
}

function Lane({
  player,
  seat,
  number,
  local,
  active,
  paused,
  options,
  onLock,
}: {
  player: BreakerPlayerView;
  seat: SeatView;
  number: number;
  local: boolean;
  active: boolean;
  paused: boolean;
  options: ControlOptions;
  onLock: (mode: MouseMode) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<HTMLButtonElement>(null);
  const latest = useRef({ player, options });
  const controls = useRef<ReturnType<typeof installPaddleControls> | null>(null);
  const renderer = useRef<ReturnType<typeof createBoardRenderer> | null>(null);
  const canControl = local && active && !paused && player.status === 'active';
  useLayoutEffect(() => {
    latest.current = { player, options };
  });
  useEffect(() => {
    if (!canControl || !field.current) return;
    const inputs = installPaddleControls(field.current, () => latest.current.options, onLock, paddle => renderer.current?.move(paddle));
    controls.current = inputs;
    return () => {
      controls.current = null;
      inputs.dispose();
    };
  }, [canControl, onLock]);

  useLayoutEffect(() => {
    const board = createBoardRenderer(canvas.current!, local);
    renderer.current = board;
    let frame: number;
    function render(now: number) {
      board.draw(latest.current.player, latest.current.options.tick, now, !paused, controls.current?.frame(now));
      if (!paused) frame = requestAnimationFrame(render);
    }
    render(performance.now());
    return () => {
      renderer.current = null;
      cancelAnimationFrame(frame);
    };
  }, [paused, local]);

  const { level, lives, serveMs, status } = player;
  const stage = BREAKER_LEVELS[level - 1];
  const remaining = player.bricks.filter(Boolean).length;
  const waiting = serveMs !== null && status === 'active';
  const newLevel = level > 1 && remaining === stage.rows.join('').replaceAll('0', '').length;
  const largeText = paused
    ? 'Paused'
    : status === 'resigned'
      ? 'Left game'
      : status === 'out'
        ? 'Out of lives'
        : status === 'cleared'
          ? 'All clear!'
          : waiting
            ? stage.name
            : '';
  const surface = (
    <>
      <canvas ref={canvas} width={BREAKER_BOARD.width * 2} height={BREAKER_BOARD.height * 2} aria-hidden="true" />
      <span className="bb-status-line">
        <span>{remaining} left</span>
        <ActiveBoosts player={player} />
      </span>
      {largeText && (
        <span className="bb-notice">
          {waiting && !paused && (
            <small>
              {newLevel ? 'Level cleared!  ·  ' : ''}Level {twoDigits(level)}
            </small>
          )}
          <strong>{largeText}</strong>
          {paused ? (
            <span className="bb-launch">
              <Play size={13} fill="currentColor" />
              Resume
            </span>
          ) : status === 'out' && local ? (
            <small>Watch the race</small>
          ) : waiting && serveMs > 0 ? (
            <span className="bb-count">{Math.ceil(serveMs / 1000)}</span>
          ) : (
            waiting &&
            local && (
              <span className="bb-launch">
                <Play size={13} fill="currentColor" />
                <span className="bb-desktop-hint">Click to launch</span>
                <span className="bb-touch-hint">Tap to launch</span>
              </span>
            )
          )}
        </span>
      )}
    </>
  );
  return (
    <section
      className={`bb-lane ${local ? 'bb-lane-local' : 'bb-lane-remote'}`}
      aria-label={local ? 'Your board' : seat.name + '’s board'}
    >
      <div className="bb-hud">
        <div className="bb-player">
          <TokenAvatar token={seat.token} />
          <span className="bb-player-label">
            <span>
              <strong>{seat.name}</strong>
              {local && <em>YOU</em>}
            </span>
            <small>
              {status === 'resigned' ? (
                'Left game'
              ) : status === 'out' ? (
                'Out of lives'
              ) : !seat.connected ? (
                'Reconnecting…'
              ) : (
                <>
                  <span className="bb-player-no">P{number} · </span>Lv {twoDigits(level)}/{twoDigits(BREAKER_LEVELS.length)}
                </>
              )}
            </small>
          </span>
        </div>
        <div className="bb-points">
          <strong aria-label={player.score + ' points'}>{score(player.score)}</strong>
          <span aria-label={lives + ' lives'}>
            <svg width="14" height="12" viewBox="0 0 14 12" fill="currentColor" aria-hidden="true">
              <path d="M2 0h4v2h2V0h4v2h2v4h-2v2h-2v2H8v2H6v-2H4V8H2V6H0V2h2z" />
            </svg>
            × {lives}
          </span>
        </div>
      </div>
      {local ? (
        <button
          ref={field}
          type="button"
          className="bb-screen"
          disabled={!canControl && !paused}
          aria-label={paused ? 'Resume game' : waiting && serveMs === 0 ? 'Launch ball' : 'Move paddle'}
          onClick={paused ? options.togglePause : undefined}
        >
          {surface}
          <span className="bb-touch-hint bb-grip">Drag to move</span>
        </button>
      ) : (
        <div className="bb-screen">{surface}</div>
      )}
    </section>
  );
}

function Results({ game, client }: { game: BreakerGameView; client: Client }) {
  const { playerId, view } = client.session!;
  const solo = game.players.length === 1;
  const winner = view.seats.find((seat) => seat.id === game.winnerId);
  const won = game.winnerId === playerId;
  const results = [...game.players].sort(
    (a, b) => Number(b.id === game.winnerId) - Number(a.id === game.winnerId) || b.score - a.score,
  );
  const title = solo
    ? won
      ? 'All five levels cleared!'
      : 'Game over'
    : won
      ? 'You won!'
      : winner
        ? winner.name + ' wins!'
        : 'It’s a draw!';
  return (
    <div className="bb-results-backdrop">
      <section className="bb-results" role="region" aria-label="Round results">
        <Trophy size={32} />
        <h2 aria-live="polite">{title}</h2>
        {results.map((player) => (
          <div className="bb-result-row" key={player.id}>
            <strong>{player.id === playerId ? 'You' : view.seats.find((seat) => seat.id === player.id)?.name}</strong>
            <span>{player.status === 'resigned' ? 'Left' : 'Level ' + player.level}</span>
            <b>{player.score.toLocaleString('en-US')} pts</b>
          </div>
        ))}
        {view.hostId === playerId ? (
          <button
            type="button"
            className="bb-action"
            disabled={!!client.pending || client.connection !== 'online'}
            onClick={() => void client.command({ type: 'rematch' })}
          >
            <RotateCcw size={16} />
            {view.kind === 'practice' ? 'Play again' : 'Return to lobby'}
          </button>
        ) : (
          <p>Waiting for the host to start another round.</p>
        )}
        <button
          type="button"
          className="bb-quiet"
          disabled={!!client.pending || client.connection !== 'online'}
          onClick={() => void client.command({ type: 'leave' })}
        >
          Leave game
        </button>
      </section>
    </div>
  );
}

export default function BreakerArena({ client, game, sensitivity, mouseLock, menuOpen, togglePause }: ArenaProps) {
  const [mouseMode, setMouseMode] = useState<MouseMode>('unlocked');
  const mouseHint =
    mouseMode === 'locked'
      ? 'Press Esc to release the mouse.'
      : mouseMode === 'unavailable'
        ? 'Mouse lock unavailable. Move over your board to play.'
        : mouseLock
          ? 'Click your board to lock the mouse.'
          : 'Move your mouse over the board.';
  const { view, playerId } = client.session!;
  const me = game.players.find((player) => player.id === playerId)!;
  const rivals = game.players.filter((player) => player.id !== playerId);
  const players = rivals.length === 2 ? [rivals[0], me, rivals[1]] : [me, ...rivals];
  const finished = game.status === 'finished';
  const active = !finished && !menuOpen && client.connection === 'online';
  const boosts = view.breakerSettings?.boosts ?? [];
  const options = { player: me, tick: game.tick, sensitivity, mouseLock, send: client.breakerInput, togglePause };
  return (
    <div className="bb-arena" data-count={players.length}>
      <div className="bb-rack">
        {players.map((player) => {
          const index = view.seats.findIndex((seat) => seat.id === player.id);
          return (
            <Lane
              key={player.id}
              player={player}
              number={index + 1}
              seat={view.seats[index]}
              local={player === me}
              active={active}
              paused={game.paused}
              options={options}
              onLock={setMouseMode}
            />
          );
        })}
        {players.length === 1 && (
          <aside className="bb-guide">
            <span>
              LEVEL {twoDigits(me.level)} / {twoDigits(BREAKER_LEVELS.length)}
            </span>
            <h2>{BREAKER_LEVELS[me.level - 1].name}</h2>
            <div className="bb-stages">
              {BREAKER_LEVELS.map((level, i) => (
                <i key={level.name} className={i < me.level ? 'is-lit' : ''} />
              ))}
            </div>
            {boosts.length > 0 && (
              <>
                <h3>Catch a power-up</h3>
                <BoostLegend boosts={boosts} />
              </>
            )}
            <div className="bb-controls-note">
              <MousePointer2 size={16} />
              <p>{mouseHint}</p>
              <Keyboard size={16} />
              <p>
                Move with A / D or ← / →.
                <br />
                Press Space to launch.
              </p>
            </div>
          </aside>
        )}
      </div>
      {!finished && (
        <div className="bb-playing-tip">
          <span>{mouseHint}</span>
          <span>A / D or ← / → to move</span>
          {players.length === 1 && <span>Space to launch</span>}
        </div>
      )}
      {finished && <Results game={game} client={client} />}
    </div>
  );
}
