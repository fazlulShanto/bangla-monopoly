import { useEffect, useState } from 'react';
import { ArrowLeft, CircleHelp, LogOut, Pause, Play, SlidersHorizontal, Volume2, VolumeX, Wifi, X } from 'lucide-react';
import { BREAKER_BOOSTS } from '@deshi/game';
import { readPreference, writePreference } from '../../preferences';
import { Modal } from '../../ui';
import { useRoom } from '../../useRoom';
import BreakerArena, { BoostLegend } from './BreakerArena';
import BreakerLobby from './BreakerLobby';
import { sensitivityPercent, SENSITIVITY_KEY } from './controls';
import { useBreakerAudio } from './useBreakerAudio';
import './breaker.css';

type Menu = 'rules' | 'settings' | 'leave';

function HowToPlay({ close }: { close: () => void }) {
  return (
    <Modal className="bb-dialog" title="How to play" onClose={close}>
      <h3>Keep the ball in play</h3>
      <p>
        Click or tap your board to serve in solo mode. With friends, everyone starts on the countdown. Move your paddle to bounce
        the ball. Hit near an edge to aim sideways.
      </p>
      <p>
        Move the mouse or drag anywhere on your board. You can also use A and D or the left and right arrows. Space launches the
        ball. Esc releases the mouse.
      </p>
      <h3>Clear five levels</h3>
      <p>
        Break every brick to advance and earn an extra life. Striped bricks take two hits. Chain hits between paddle bounces for
        more points. You lose a life when the last ball drops.
      </p>
      <p>
        In a race, the first to clear level five wins. If everyone runs out of lives, the highest score wins. Ties go to the
        furthest level, then the most bricks cleared.
      </p>
      <h3>Catch power-ups with your paddle</h3>
      <BoostLegend boosts={BREAKER_BOOSTS} />
      <button className="bb-action" onClick={close}>
        Got it
      </button>
    </Modal>
  );
}

export default function BreakerGame() {
  const client = useRoom('breaker');
  const { session, connection, pending, error } = client;
  const game = session?.view.breakerGame;
  const [menu, setMenu] = useState<Menu | null>(null);
  const [sensitivity, setSensitivity] = useState(() => sensitivityPercent(readPreference(SENSITIVITY_KEY, '100')));
  const [mouseLock, setMouseLock] = useState(() => readPreference('breaker.lock', 'on') === 'on');
  const [sound, setSound] = useState(() => readPreference('breaker.sound', 'on') === 'on');
  const online = connection === 'online';
  const disabled = !!pending || !online;
  const solo = game?.players.length === 1;
  const canPause = solo && game?.status === 'playing';
  const status = online
    ? 'Connected'
    : connection === 'restoring'
      ? 'Restoring seat…'
      : connection === 'connecting'
        ? 'Connecting…'
        : 'Offline';
  useBreakerAudio(game, session?.playerId, sound && online);

  useEffect(() => {
    document.title = 'Brick Breaker — Game Night';
  }, []);
  useEffect(() => {
    if (!session && menu === 'leave') setMenu(null);
  }, [session, menu]);

  function togglePause() {
    if (canPause && !disabled) void client.command({ type: 'breakerPause', paused: !game.paused });
  }
  useEffect(() => {
    if (!canPause || disabled || menu) return;
    const pause = () => {
      if (document.hidden && !game.paused) togglePause();
    };
    const resume = (event: KeyboardEvent) => {
      if (game.paused && event.code === 'KeyP' && !event.repeat) togglePause();
    };
    document.addEventListener('visibilitychange', pause);
    window.addEventListener('keydown', resume);
    return () => {
      document.removeEventListener('visibilitychange', pause);
      window.removeEventListener('keydown', resume);
    };
  }, [canPause, disabled, menu, game?.paused, game?.id]);

  function open(next: Menu) {
    if (canPause && !game.paused && game.players[0].serveMs === null) togglePause();
    setMenu(next);
  }
  const close = () => setMenu(null);
  function changeSensitivity(value: number) {
    setSensitivity(value);
    writePreference(SENSITIVITY_KEY, String(value));
  }
  function leave() {
    if (game?.status === 'playing') open('leave');
    else void client.command({ type: 'leave' });
  }

  return (
    <div className={`bb-app${game ? ' bb-in-game' : ''}`}>
      <header className="bb-header">
        <div className="bb-header-inner">
          <a className="bb-back" href="/" aria-label="All games">
            <ArrowLeft size={17} />
            <span>GAME NIGHT</span>
          </a>
          <div className="bb-wordmark">
            <span className="bb-mark" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            <strong>Brick Breaker</strong>
          </div>
          <nav aria-label="Game controls">
            <span className={`bb-connection${online ? ' is-online' : ''}`} role="status">
              <i />
              {status}
            </span>
            {canPause && (
              <button
                type="button"
                aria-label={game.paused ? 'Resume' : 'Pause'}
                title={game.paused ? 'Resume (P)' : 'Pause (P)'}
                onClick={togglePause}
                disabled={disabled}
              >
                {game.paused ? <Play size={18} /> : <Pause size={18} />}
              </button>
            )}
            <button type="button" aria-label="How to play" title="How to play" onClick={() => open('rules')}>
              <CircleHelp size={18} />
              <span>How to play</span>
            </button>
            <button type="button" aria-label="Mouse settings" title="Mouse settings" onClick={() => open('settings')}>
              <SlidersHorizontal size={18} />
              <span>Controls</span>
            </button>
            <button
              type="button"
              aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
              title={sound ? 'Mute sound' : 'Enable sound'}
              aria-pressed={sound}
              onClick={() => {
                setSound(!sound);
                writePreference('breaker.sound', sound ? 'off' : 'on');
              }}
            >
              {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            {session && (
              <button type="button" aria-label="Leave game" title="Leave game" disabled={disabled} onClick={leave}>
                <LogOut size={17} />
                <span>Leave</span>
              </button>
            )}
          </nav>
        </div>
      </header>
      <main>
        {(error || connection === 'offline') && (
          <div className="bb-error" role="alert">
            <span>{error ?? 'The game server is offline.'}</span>
            {connection === 'offline' && (
              <button onClick={client.reconnect}>
                <Wifi size={15} />
                Reconnect
              </button>
            )}
            {error && (
              <button aria-label="Dismiss message" onClick={client.clearError}>
                <X size={17} />
              </button>
            )}
          </div>
        )}
        {game ? (
          <BreakerArena
            key={game.id}
            client={client}
            game={game}
            menuOpen={!!menu}
            togglePause={togglePause}
            sensitivity={sensitivity}
            mouseLock={mouseLock}
          />
        ) : (
          <BreakerLobby client={client} />
        )}
      </main>
      {menu === 'rules' && <HowToPlay close={close} />}
      {menu === 'settings' && (
        <Modal className="bb-dialog" title="Paddle controls" onClose={close}>
          <label className="bb-lock">
            <input
              type="checkbox"
              checked={mouseLock}
              onChange={(event) => {
                setMouseLock(event.target.checked);
                writePreference('breaker.lock', event.target.checked ? 'on' : 'off');
              }}
            />
            Lock mouse when I click the board
          </label>
          <p>With mouse lock, the paddle keeps moving even at the edge of the screen. Press Esc to release the mouse.</p>
          <label className="bb-sensitivity" htmlFor="bb-sensitivity">
            Mouse sensitivity <output>{sensitivity}%</output>
          </label>
          <input
            id="bb-sensitivity"
            type="range"
            min="25"
            max="250"
            step="5"
            value={sensitivity}
            onChange={(event) => changeSensitivity(event.target.valueAsNumber)}
          />
          <div className="bb-range-ends">
            <span>Slower</span>
            <button className="bb-reset" onClick={() => changeSensitivity(100)}>
              Reset to 100%
            </button>
            <span>Faster</span>
          </div>
          <p>These settings stay in this browser. Sensitivity affects only mouse movement.</p>
          <button className="bb-action" onClick={close}>
            Done
          </button>
        </Modal>
      )}
      {menu === 'leave' && session && (
        <Modal className="bb-dialog" title="Leave this game?" onClose={close}>
          <p>
            {solo
              ? 'This ends your run. You’ll lose your progress.'
              : 'You’ll give up your place in this race. The other players can keep playing.'}
          </p>
          <div className="bb-confirm">
            <button className="bb-quiet" onClick={close}>
              Stay in game
            </button>
            <button className="bb-action bb-danger" disabled={disabled} onClick={() => void client.command({ type: 'leave' })}>
              Leave game
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
