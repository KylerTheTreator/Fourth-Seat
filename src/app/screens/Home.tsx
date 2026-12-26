import { useEffect, useRef, useState } from 'react';
import bam1 from '../../assets/tiles/bam-1.svg';
import redDragon from '../../assets/tiles/dragon-red.svg';
import flower from '../../assets/tiles/flower-1.svg';
import joker from '../../assets/tiles/joker.svg';
import { listCards } from '../../features/cards';
import { STORAGE_KEYS, getSettings, href, loadJson, navigate } from '../../shared';
import type { Route } from '../../shared';
import { getActiveGame, resumeGame, resumeSummary, useActiveGame } from '../game';
import { parseChoices } from '../newGame';
import { parseStats } from '../stats';
import { onlineAvailable } from './Online';
import '../../ui/theme/tile.css';
import './Home.css';

const slab = (route: Route, label: string, note: string, className = '') => (
  <a className={`app-slab ${className}`} href={href(route)}>
    <b>{label}</b>
    <small>{note}</small>
  </a>
);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function Home() {
  useActiveGame();
  const resume = resumeSummary();
  const choices = parseChoices(loadJson(STORAGE_KEYS.newGame), getSettings());
  const stats = parseStats(loadJson(STORAGE_KEYS.stats));
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const onResume = () => {
    if (!getActiveGame()) {
      const result = resumeGame(choices.coach);
      if (!result.ok) return setError(result.message);
    }
    navigate({ name: 'table' });
  };

  const skill = choices.perBot ? 'Mixed skill' : choices.difficulties[0];

  return (
    <div className="app-screen">
      <main className="app-main app-home">
        <header className="app-home-top">
          <span>
            {stats.gamesPlayed > 0 && `${plural(stats.gamesPlayed, 'game')}, ${plural(stats.gamesWon, 'mahjong')}`}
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
          <a className="app-slab app-slab-big" href={href({ name: 'newGame' })}>
            <b>Play vs Bots</b>
            <small>
              {skill.charAt(0).toUpperCase() + skill.slice(1)}, {choices.speed} speed
            </small>
            <span className="app-slab-go" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
              </svg>
            </span>
          </a>
          {resume && (
            <button type="button" className="app-home-resume" onClick={onResume}>
              <span>Resume your game →</span>
              <small>
                Game {resume.gameNumber} · {resume.names.join(', ')}
              </small>
            </button>
          )}
          {error && (
            <p className="app-error" role="alert">
              {error}
            </p>
          )}
          {slab({ name: 'newGame', mode: 'party' }, 'Pass & Play', '2 to 4 players')}
          {slab({ name: 'tutorial' }, 'Tutorial', 'Learn to play')}
          {slab({ name: 'cards' }, 'My Cards', plural(listCards().length, 'card'))}
          {slab(
            { name: 'online' },
            'Online',
            onlineAvailable ? 'Play with friends' : 'Coming soon',
            onlineAvailable ? '' : 'app-slab-soon',
          )}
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
