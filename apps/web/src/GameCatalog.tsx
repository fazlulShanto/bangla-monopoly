import { ArrowRight, Dices, UsersRound } from 'lucide-react';
import skybreakCover from './games/skybreak/cover.svg';
import afterglowCover from './games/afterglow/cover.png';
import { UnoShowcase } from './games/uno/UnoCards';
import { BreakerShowcase } from './games/breaker/BreakerArt';
import './game-catalog.css';
import './games/uno/uno.css';

const games = [{
  id: 'tycoon',
  name: 'Deshi Tycoon',
  href: '/games/deshi-tycoon',
  art: <img src="/locations/dhaka.jpg" alt="" />,
  edition: 'Bangladesh edition',
  players: '2–6 players',
  genre: 'Board game',
  description: 'Buy landmarks, make deals, and build your empire across Bangladesh.',
}, {
  id: 'uno',
  name: 'UNO',
  href: '/games/uno',
  art: <UnoShowcase />,
  edition: 'The colorful classic',
  players: '2–6 players',
  genre: 'Card game',
  description: 'Match colors, turn the tables, and race your friends to the very last card.',
}, {
  id: 'breaker',
  name: 'Brick Breaker',
  href: '/games/brick-breaker',
  art: <BreakerShowcase compact />,
  edition: 'Five-level arcade race',
  players: '1–3 players',
  genre: 'Arcade race',
  description: 'Smash bricks, catch power-ups, and race your friends through five levels.',
}, {
  id: 'skybreak',
  name: 'Skybreak',
  href: '/games/skybreak',
  art: <img src={skybreakCover} alt="" />,
  isNew: true,
  edition: 'Anti-gravity league',
  players: '1–6 players',
  genre: 'Combat racing',
  description: 'Pilot a hovercraft above the city. Ride the boost strips and hit rivals with a pulse.',
}, {
  id: 'afterglow',
  name: 'Afterglow',
  href: '/games/afterglow',
  art: <img src={afterglowCover} alt="" />,
  isNew: true,
  edition: '3 circuits',
  players: '1–6 players',
  genre: '3D racing',
  description: 'Race GT coupes or superbikes. Grab nitro bottles and knock out rivals on the way to the finish.',
}];

export default function GameCatalog() {
  return <div className="catalog">
    <header className="catalog-header">
      <div className="catalog-header-inner">
        <div className="catalog-brand"><span className="brand-mark"><Dices size={23} strokeWidth={2.3} /></span><span>GAME NIGHT</span></div>
        <span className="catalog-header-note">Made for playing together.</span>
      </div>
    </header>
    <main className="catalog-main">
      <section className="catalog-intro" aria-labelledby="catalog-title">
        <h1 id="catalog-title">Good games.<br /><span>Better together.</span></h1>
        <p>Gather your people, pick a game, and make a little room for fun.</p>
      </section>
      <section className="catalog-games" aria-labelledby="games-title">
        <div className="catalog-section-heading"><div><h2 id="games-title">Pick your game</h2><p>Choose a game to get your table started.</p></div><span>{games.length} {games.length === 1 ? 'game' : 'games'} available</span></div>
        <div className="catalog-grid">
          {games.map((game) => <a className={`game-card game-card--${game.id}`} href={game.href} key={game.id}>
            <div className={`game-card-art game-card-art-${game.id}`}>
              {game.art}<span>{game.edition}</span>
              {game.isNew && <span className="catalog-new">NEW</span>}
            </div>
            <div className="game-card-content">
              <div className="game-card-meta"><span><UsersRound size={15} />{game.players}</span><span>{game.genre}</span></div>
              <h3>{game.name}</h3>
              <p>{game.description}</p>
              <span className="game-card-action">Play game <ArrowRight size={17} /></span>
            </div>
          </a>)}
        </div>
      </section>
    </main>
    <footer className="catalog-footer"><span>Made for game nights.</span><span>Made for Bangladesh.</span></footer>
  </div>;
}
