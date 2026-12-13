import { useEffect, useRef } from 'react';
import { BREAKER_BOARD, type BreakerGameView, type BreakerPlayerView } from '@deshi/game';
import { GameAudio } from '../../gameAudio';

function cue(before: BreakerPlayerView, after: BreakerPlayerView): Parameters<GameAudio['play']>[0] | undefined {
  if (after.lives < before.lives) return 'pay';
  if (after.level > before.level) return 'hotel';
  if (after.fireballMs > before.fireballMs || after.twinMs > before.twinMs || after.wideMs > before.wideMs
    || (after.balls.length > before.balls.length && before.serveMs === null)) return 'boost';
  if (after.score > before.score) return 'brick';
  if (before.serveMs !== null && after.serveMs === null) return 'paddle';
  if (after.balls.some(ball => ball.vy < 0 && ball.y > BREAKER_BOARD.paddleY - 60 &&
    before.balls.some(old => old.id === ball.id && old.vy > 0))) return 'paddle';
}

export function useBreakerAudio(game: BreakerGameView | null | undefined, me: string | undefined, enabled: boolean) {
  const audio = useRef<GameAudio | null>(null);
  const previous = useRef<BreakerGameView | null>(null);
  audio.current ??= new GameAudio();
  useEffect(() => {
    const player = audio.current!;
    function unlock() { player.unlock(); }
    function reset() { previous.current = null; player.stop(); }
    if (enabled) {
      window.addEventListener('pointerdown', unlock);
      window.addEventListener('keydown', unlock);
      document.addEventListener('visibilitychange', reset);
    }
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', reset);
      reset();
      player.close();
    };
  }, [enabled]);

  useEffect(() => {
    const prior = previous.current;
    previous.current = enabled && !document.hidden && game && !game.paused ? game : null;
    if (!game || !prior || !previous.current || game.id !== prior.id || prior.status === 'finished') return;
    const before = prior.players.find(player => player.id === me);
    const after = game.players.find(player => player.id === me);
    if (!before || !after) return;
    const sound = game.status === 'finished' ? game.winnerId === me ? 'win' : 'lose' : cue(before, after);
    if (sound) audio.current?.play(sound);
  }, [game, me, enabled]);
}
