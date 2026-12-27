import { useEffect, useRef, useState } from 'react';
import bam1 from '../../assets/tiles/bam-1.svg';
import redDragon from '../../assets/tiles/dragon-red.svg';
import flower from '../../assets/tiles/flower-1.svg';
import joker from '../../assets/tiles/joker.svg';
import { listCards } from '../../features/cards';
import { STORAGE_KEYS, getSettings, href, loadJson, loadStats, navigate, useSettings } from '../../shared';
import type { Route } from '../../shared';
import { clearNotice, continueGame, getNotice, resumeSummary, useActiveGame } from '../game';
import { parseChoices } from '../newGame';
import '../../ui/theme/tile.css';
import './Home.css';

const slab = (route: Route, label: string, note: string) => (
  <a className="app-slab" href={href(route)}>
    <b>{label}</b>
    <small>{note}</small>
  </a>
);

const playIcon = (
  <span className="app-slab-go" aria-hidden="true">
    <svg viewBox="0 0 24 24">
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
    </svg>
  </span>
);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function Home() {
  useActiveGame();
  const { botSpeed } = useSettings();
  // Reads the saved game, so it comes before the notice about it.
  const resume = resumeSummary();
  const choices = parseChoices(loadJson(STORAGE_KEYS.newGame), getSettings());
  const stats = loadStats();
  const [error, setError] = useState(getNotice);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  // Seen once is enough.
  useEffect(() => clearNotice, []);

  const onResume = () => {
    const result = continueGame();
    if (!result.ok) return setError(result.message);
    navigate({ name: 'table' });
  };

  const skill = choices.perBot ? 'Mixed skill' : choices.difficulties[0];

  return (
    <div className="app-screen">
      <main className="app-main app-home">
        <header className="app-home-top">
          <span>
            {stats.gamesPlayed > 0 && `${plural(stats.gamesPlayed, 'game')}, ${plural(stats.gamesWon, 'win')}`}
          </span>
          <a className="app-home-settings" href={href({ name: 'settings' })} aria-label="Settings">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h9M19 7h1M4 17h2M12 17h8" />
              <circle cx="16" cy="7" r="2.6" />
              <circle cx="9" cy="17" r="2.6" />
            </svg>
          </a>
        </header>

        <div className="app-home-hero">
          <div className="app-home-deal" aria-hidden="true">
            {[redDragon, joker, flower, bam1].map((face) => (
              <span className="tile" key={face}>
                <img src={face} alt="" />
              </span>
            ))}
          </div>
          <h1 ref={heading} tabIndex={-1}>
            Fourth Seat
          </h1>
          <p>American Mahjong</p>
        </div>

        <nav className="app-home-menu" aria-label="Main">
          {/* First, and unlike anything else: a game left behind must not be hard to find again. */}
          {resume && (
            <button type="button" className="app-slab app-slab-big app-slab-continue" onClick={onResume}>
              <b>Continue game</b>
              <small>{resume.line}</small>
              {playIcon}
            </button>
          )}
          <a className={`app-slab ${resume ? 'app-slab-wide' : 'app-slab-big'}`} href={href({ name: 'newGame' })}>
            <b>Play vs Bots</b>
            <small>
              {skill.charAt(0).toUpperCase() + skill.slice(1)}, {botSpeed} speed
            </small>
            {!resume && playIcon}
          </a>
          {error && (
            <p className="app-error" role="alert">
              {error}
            </p>
          )}
          {slab({ name: 'newGame', mode: 'party' }, 'Pass & Play', '2 to 4 players')}
          {slab({ name: 'tutorial' }, 'Tutorial', 'Learn to play')}
          {slab({ name: 'cards' }, 'My cards', plural(listCards().length, 'card'))}
          {slab({ name: 'online' }, 'Online', 'Play with friends')}
          <a className="app-home-link" href={href({ name: 'rules' })}>
            Rules
          </a>
          <a className="app-home-link" href={href({ name: 'stats' })}>
            Stats
          </a>
        </nav>
      </main>
    </div>
  );
}
