import { useEffect, useRef, useState } from 'react';
import { STORAGE_KEYS, getSettings, href, loadJson, navigate } from '../../shared';
import type { Route } from '../../shared';
import { getActiveGame, resumeGame, resumeSummary, useActiveGame } from '../game';
import { parseChoices } from '../newGame';
import { onlineAvailable } from './Online';
import './Home.css';

const link = (route: Route, label: string, note?: string) => (
  <a className="app-btn" href={href(route)}>
    {label}
    {note && <small>{note}</small>}
  </a>
);

export function Home() {
  useActiveGame();
  const resume = resumeSummary();
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const onResume = () => {
    if (!getActiveGame()) {
      const { coach } = parseChoices(loadJson(STORAGE_KEYS.newGame), getSettings());
      const result = resumeGame(coach);
      if (!result.ok) return setError(result.message);
    }
    navigate({ name: 'table' });
  };

  return (
    <div className="app-screen">
      <main className="app-main app-home">
        <header className="app-home-title">
          <img src="./favicon.svg" alt="" width="72" height="72" />
          <h1 ref={heading} tabIndex={-1}>
            American Mahjong
          </h1>
        </header>
        <nav className="app-home-menu" aria-label="Play">
          {resume && (
            <button type="button" className="app-btn app-btn-primary" onClick={onResume}>
              Resume game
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
          {link({ name: 'newGame' }, 'Play vs Bots')}
          {link({ name: 'newGame', mode: 'party' }, 'Pass & Play', '2–4 people, one phone')}
          {link({ name: 'tutorial' }, 'Tutorial')}
          {link({ name: 'cards' }, 'My Cards')}
          {link({ name: 'online' }, 'Online', onlineAvailable ? undefined : 'Coming soon')}
        </nav>
        <nav className="app-home-more" aria-label="More">
          {link({ name: 'rules' }, 'Rules')}
          {link({ name: 'stats' }, 'Stats')}
          {link({ name: 'settings' }, 'Settings')}
        </nav>
      </main>
    </div>
  );
}
