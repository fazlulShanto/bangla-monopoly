import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Crown,
  Gamepad2,
  Heart,
  Link,
  LockKeyhole,
  Plus,
  UsersRound,
  Zap,
} from 'lucide-react';
import { BREAKER_BOOSTS, DEFAULT_BREAKER_SETTINGS, type BreakerBoost, type BreakerSettings } from '@deshi/game';
import { readPreference, writePreference } from '../../preferences';
import { Spinner, TokenAvatar } from '../../ui';
import type { useRoom } from '../../useRoom';
import { BreakerBoostIcon, BreakerShowcase, BreakerWordmark } from './BreakerArt';
import './breaker-lobby.css';

type RoomClient = ReturnType<typeof useRoom>;
const boostInfo: Record<BreakerBoost, { label: string; detail: string }> = {
  multiball: { label: 'Multiball', detail: 'Multiply balls' },
  twin: { label: 'Twin paddle', detail: 'A second paddle' },
  fireball: { label: 'Fireball', detail: 'Pierce bricks' },
  wide: { label: 'Wide paddle', detail: 'A wider paddle' },
};
const speeds = { relaxed: 'Relaxed', classic: 'Classic', turbo: 'Turbo' };
const dropRates = { rare: 'Rare', normal: 'Normal', frequent: 'Frequent' };

function RoomSettings({
  settings,
  disabled,
  onChange,
}: {
  settings: BreakerSettings;
  disabled: boolean;
  onChange: (settings: BreakerSettings) => void;
}) {
  function toggleBoost(boost: BreakerBoost) {
    onChange({
      ...settings,
      boosts: settings.boosts.includes(boost)
        ? settings.boosts.filter((item) => item !== boost)
        : BREAKER_BOOSTS.filter((item) => item === boost || settings.boosts.includes(item)),
    });
  }
  return (
    <fieldset className="bb-room-settings" disabled={disabled}>
      <legend>
        <span>Game settings</span>
        <span>For solo and private rooms</span>
      </legend>
      <div className="bb-settings-selects">
        <label htmlFor="bb-lives">
          <span>
            <Heart size={12} />
            Lives
          </span>
          <span className="bb-select-wrap">
            <select
              id="bb-lives"
              value={settings.lives}
              onChange={(event) => onChange({ ...settings, lives: Number(event.target.value) as BreakerSettings['lives'] })}
            >
              {[3, 5, 7].map((count) => (
                <option key={count} value={count}>
                  {count} lives
                </option>
              ))}
            </select>
            <ChevronDown size={13} />
          </span>
        </label>
        <label htmlFor="bb-speed">
          <span>
            <Zap size={12} />
            Speed
          </span>
          <span className="bb-select-wrap">
            <select
              id="bb-speed"
              value={settings.speed}
              onChange={(event) => onChange({ ...settings, speed: event.target.value as BreakerSettings['speed'] })}
            >
              {Object.entries(speeds).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown size={13} />
          </span>
        </label>
        <label htmlFor="bb-drops">
          <span>
            <Plus size={12} />
            Drops
          </span>
          <span className="bb-select-wrap">
            <select
              id="bb-drops"
              value={settings.drops}
              onChange={(event) => onChange({ ...settings, drops: event.target.value as BreakerSettings['drops'] })}
            >
              {Object.entries(dropRates).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown size={13} />
          </span>
        </label>
      </div>
      <div className="bb-boost-heading">
        <span>Power-ups</span>
        <span>Choose which drops can appear</span>
      </div>
      <div className="bb-boost-picker" role="group" aria-label="Available power-ups">
        {BREAKER_BOOSTS.map((boost) => (
          <button
            type="button"
            key={boost}
            className={`bb-boost-option bb-boost-${boost}`}
            aria-pressed={settings.boosts.includes(boost)}
            onClick={() => toggleBoost(boost)}
          >
            <span className="bb-boost-symbol">
              <BreakerBoostIcon boost={boost} size={21} />
            </span>
            <span>
              <strong>{boostInfo[boost].label}</strong>
              <small>{boostInfo[boost].detail}</small>
            </span>
            <span className="bb-boost-check">{settings.boosts.includes(boost) && <Check size={10} strokeWidth={3} />}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Setup({ client }: { client: RoomClient }) {
  const inviteCode = new URLSearchParams(window.location.search).get('room') ?? '';
  const [mode, setMode] = useState<'create' | 'join'>(inviteCode ? 'join' : 'create');
  const [name, setName] = useState(() => readPreference('deshi.name', ''));
  const [code, setCode] = useState(
    inviteCode
      .toUpperCase()
      .replace(/[^A-Z2-9]/g, '')
      .slice(0, 6),
  );
  const [settings, setSettings] = useState<BreakerSettings>(() => ({
    ...DEFAULT_BREAKER_SETTINGS,
    boosts: [...DEFAULT_BREAKER_SETTINGS.boosts],
  }));
  const disabled = !!client.pending || client.connection !== 'online';

  function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === 'create') void client.create({ kind: 'friends', name: name.trim(), token: 'tiger', breakerSettings: settings });
    else void client.join({ name: name.trim(), code: code.trim().toUpperCase(), token: 'tiger' });
  }
  return (
    <section className="bb-setup" aria-labelledby="bb-setup-title">
      <div className="bb-panel-corner" aria-hidden="true" />
      <div className="bb-setup-heading">
        <span className="bb-setup-icon">
          <Gamepad2 size={22} />
        </span>
        <div>
          <h2 id="bb-setup-title">Start a game</h2>
          <p>Play solo or open a private room.</p>
        </div>
      </div>
      <button
        type="button"
        className="bb-lobby-button bb-lobby-button-primary bb-solo-start"
        disabled={disabled}
        onClick={() =>
          void client.create({ kind: 'practice', name: name.trim() || 'Player', token: 'tiger', breakerSettings: settings })
        }
      >
        {client.pending === 'practice' ? <Spinner /> : <Gamepad2 size={17} />}Play solo
        <ArrowRight size={17} />
      </button>
      <div className="bb-setup-divider">
        <span>OR PLAY WITH FRIENDS</span>
      </div>
      <div className="bb-lobby-switch" role="group" aria-label="Choose how to play">
        <button type="button" aria-pressed={mode === 'create'} disabled={!!client.pending} onClick={() => setMode('create')}>
          <Plus size={15} />
          Create room
        </button>
        <button type="button" aria-pressed={mode === 'join'} disabled={!!client.pending} onClick={() => setMode('join')}>
          <UsersRound size={15} />
          Join room
        </button>
      </div>
      <form onSubmit={submit}>
        <label className="bb-field-label" htmlFor="bb-name">
          Your name
        </label>
        <input
          id="bb-name"
          className="bb-lobby-input"
          placeholder="What should we call you?"
          autoComplete="nickname"
          maxLength={24}
          minLength={1}
          pattern=".*\S.*"
          required
          value={name}
          disabled={disabled}
          onChange={(event) => {
            setName(event.target.value);
            writePreference('deshi.name', event.target.value);
          }}
        />
        {mode === 'join' ? (
          <div className="bb-join-fields">
            <label className="bb-field-label" htmlFor="bb-room-code">
              Room code
            </label>
            <input
              id="bb-room-code"
              className="bb-lobby-input bb-code-input"
              placeholder="ABCDEF"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              minLength={6}
              maxLength={6}
              required
              value={code}
              disabled={disabled}
              onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))}
            />
            <p>
              <LockKeyhole size={13} />
              Your host has the six-character code.
            </p>
          </div>
        ) : (
          <RoomSettings settings={settings} disabled={disabled} onChange={setSettings} />
        )}
        <button type="submit" className="bb-lobby-button bb-lobby-button-primary bb-setup-submit" disabled={disabled}>
          {client.pending === 'create' || client.pending === 'join' ? (
            <>
              <Spinner />
              {mode === 'create' ? 'Opening your room…' : 'Joining your room…'}
            </>
          ) : (
            <>
              {mode === 'create' ? 'Create private room' : 'Join the room'}
              <ArrowRight size={17} />
            </>
          )}
        </button>
      </form>
    </section>
  );
}

function SettingsSummary({ settings }: { settings: BreakerSettings }) {
  return (
    <div className="bb-settings-summary">
      <div className="bb-summary-heading">
        <h3>Game settings</h3>
        <span>5 levels</span>
      </div>
      <dl>
        <div>
          <dt>
            <Heart size={13} />
            Lives
          </dt>
          <dd>{settings.lives}</dd>
        </div>
        <div>
          <dt>
            <Zap size={13} />
            Speed
          </dt>
          <dd>{speeds[settings.speed]}</dd>
        </div>
        <div>
          <dt>
            <Plus size={13} />
            Drops
          </dt>
          <dd>{dropRates[settings.drops]}</dd>
        </div>
      </dl>
      <div className="bb-summary-boosts">
        {settings.boosts.length ? (
          settings.boosts.map((boost) => (
            <span key={boost} className={`bb-summary-boost bb-boost-${boost}`}>
              <BreakerBoostIcon boost={boost} size={14} />
              {boostInfo[boost].label}
            </span>
          ))
        ) : (
          <span className="bb-boosts-off">Power-ups are off.</span>
        )}
      </div>
    </div>
  );
}

function Waiting({ client }: { client: RoomClient }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );
  const { session, pending, connection } = client;
  if (!session) return null;
  const { view, playerId } = session;
  const host = view.hostId === playerId;
  const practice = view.kind === 'practice';
  const me = view.seats.find((seat) => seat.id === playerId);
  const allReady = view.seats.length > 0 && view.seats.every((seat) => seat.ready && seat.connected);
  const disabled = !!pending || connection !== 'online';
  const settings = view.breakerSettings ?? DEFAULT_BREAKER_SETTINGS;
  async function copyInvite() {
    const url = new URL('/games/brick-breaker', window.location.origin);
    url.searchParams.set('room', view.code);
    try {
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
      setCopyFailed(false);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyFailed(true);
    }
  }
  return (
    <div className="bb-waiting">
      <section className="bb-waiting-story" aria-labelledby="bb-waiting-title">
        <span className="bb-lobby-eyebrow">
          <span className="bb-pixel-spark" />
          {practice ? 'SOLO GAME' : 'PRIVATE ROOM'}
        </span>
        <h1 id="bb-waiting-title">
          {practice ? (
            <>
              Ready to
              <br />
              <span>break bricks.</span>
            </>
          ) : (
            <>
              Invite your
              <br />
              <span>friends.</span>
            </>
          )}
        </h1>
        <p>
          {practice
            ? 'Clear all five levels. Catch falling power-ups with your paddle.'
            : 'Share the invite link or room code. Up to three players can race through all five levels.'}
        </p>
        {!practice && (
          <div className="bb-invite-ticket">
            <div>
              <span>ROOM CODE</span>
              <strong>{view.code}</strong>
            </div>
            <span className="bb-ticket-divider" />
            <button type="button" className="bb-lobby-button bb-lobby-button-primary" onClick={() => void copyInvite()}>
              {copied ? <Check size={16} /> : <Link size={16} />}
              {copied ? 'Link copied!' : 'Copy invite'}
            </button>
          </div>
        )}
        {copyFailed && (
          <p className="bb-copy-message" role="status">
            Share room code <strong>{view.code}</strong> with your friends.
          </p>
        )}
        <BreakerShowcase />
      </section>
      <section className="bb-waiting-room" aria-labelledby="bb-room-title">
        <div className="bb-roster-heading">
          <div>
            <span className="bb-lobby-eyebrow">WAITING ROOM</span>
            <h2 id="bb-room-title">Players</h2>
          </div>
          <span className="bb-player-count">
            <UsersRound size={14} />
            {view.seats.length}
            <span> / 3</span>
          </span>
        </div>
        <ul className="bb-lobby-roster">
          {view.seats.map((seat, index) => (
            <li className={`bb-lobby-seat${seat.id === playerId ? ' bb-lobby-seat--you' : ''}`} key={seat.id}>
              <span className="bb-seat-number">P{index + 1}</span>
              <span className="bb-seat-avatar" style={{ '--bb-seat-color': seat.color } as CSSProperties}>
                <TokenAvatar token={seat.token} />
                <i className={seat.connected ? 'is-connected' : ''} />
              </span>
              <div className="bb-seat-name">
                <strong>
                  <span>{seat.name}</span>
                  {seat.id === playerId && <small>you</small>}
                </strong>
                <span>{!seat.connected ? 'Reconnecting…' : seat.ready ? 'Ready to break bricks' : 'Getting ready'}</span>
              </div>
              {seat.id === view.hostId && <Crown className="bb-host-crown" size={15} aria-label="Host" />}
              {seat.ready && (
                <span className="bb-seat-ready" aria-label="Ready">
                  <Check size={14} strokeWidth={2.5} />
                </span>
              )}
            </li>
          ))}
          {!practice &&
            Array.from({ length: Math.max(0, 3 - view.seats.length) }, (_, index) => (
              <li className="bb-lobby-seat bb-lobby-seat--empty" key={`empty-${index}`}>
                <span className="bb-seat-number">P{view.seats.length + index + 1}</span>
                <span className="bb-empty-avatar">
                  <Plus size={19} />
                </span>
                <div className="bb-seat-name">
                  <strong>Open player spot</strong>
                  <span>Invite a friend to join</span>
                </div>
                <button
                  type="button"
                  className="bb-empty-invite"
                  aria-label={`Copy invite for player ${view.seats.length + index + 1}`}
                  onClick={() => void copyInvite()}
                >
                  <Copy size={14} />
                </button>
              </li>
            ))}
        </ul>
        <SettingsSummary settings={settings} />
        <div className="bb-waiting-actions">
          <button
            type="button"
            className={`bb-lobby-button ${me?.ready ? 'bb-lobby-button-ready' : 'bb-lobby-button-quiet'}`}
            disabled={disabled}
            aria-pressed={!!me?.ready}
            onClick={() => void client.command({ type: 'ready', ready: !me?.ready })}
          >
            {pending === 'ready' ? <Spinner /> : <Check size={16} />}
            {me?.ready ? 'You’re ready' : 'I’m ready'}
          </button>
          {host && (
            <button
              type="button"
              className="bb-lobby-button bb-lobby-button-primary"
              disabled={disabled || !allReady}
              onClick={() => void client.command({ type: 'start' })}
            >
              {pending === 'start' ? <Spinner /> : <Gamepad2 size={17} />}Start game
              <ArrowRight size={16} />
            </button>
          )}
        </div>
        <p className="bb-waiting-hint" role="status">
          {!host
            ? 'Your host can start when everyone is ready.'
            : !allReady
              ? view.seats.length === 1
                ? 'Select I’m ready, then start. Friends are optional.'
                : 'Waiting for all players to be ready.'
              : view.seats.length === 1
                ? 'Start solo or invite up to two friends.'
                : 'Everyone is ready. You can start the game.'}
        </p>
      </section>
    </div>
  );
}

export default function BreakerLobby({ client }: { client: RoomClient }) {
  if (client.session) return <Waiting client={client} />;
  return (
    <div className="bb-welcome">
      <section className="bb-welcome-story" aria-labelledby="bb-welcome-title">
        <span className="bb-lobby-eyebrow">
          <span className="bb-pixel-spark" />
          ARCADE · 1–3 PLAYERS
        </span>
        <h1 id="bb-welcome-title" aria-label="Brick Breaker">
          <BreakerWordmark />
        </h1>
        <p>
          Play solo or race friends to clear five levels.
          <br className="bb-desktop-break" /> Catch power-ups with your paddle.
        </p>
        <BreakerShowcase />
        <div className="bb-welcome-facts">
          <span>
            <UsersRound size={15} />
            <strong>1–3</strong> players
          </span>
          <i />
          <span>
            <Zap size={15} />
            <strong>5</strong> levels
          </span>
          <i />
          <span>
            <BreakerBoostIcon boost="fireball" size={16} />
            <strong>4</strong> power-ups
          </span>
        </div>
      </section>
      <Setup client={client} />
    </div>
  );
}
