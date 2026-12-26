import { useState } from 'react';
import { STORAGE_KEYS, href, loadJson, removeKey } from '../../shared';
import { Screen } from '../components/Screen';
import { parseStats } from '../stats';
import type { SessionTally } from '../stats';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function Stats() {
  const [stats, setStats] = useState(() => parseStats(loadJson(STORAGE_KEYS.stats)));
  const clear = () => {
    if (!window.confirm('Clear all stats and history?')) return;
    removeKey(STORAGE_KEYS.stats);
    setStats(parseStats(null));
  };

  if (stats.gamesPlayed === 0) {
    return (
      <Screen title="Stats">
        <p>No finished games yet.</p>
        <a className="app-btn app-btn-primary" href={href({ name: 'newGame' })}>
          Play a game
        </a>
      </Screen>
    );
  }

  const people = Object.entries(stats.people).sort(([, a], [, b]) => b.points - a.points);
  const hands = Object.entries(stats.hands).sort(([, a], [, b]) => b.count - a.count || b.value - a.value);

  return (
    <Screen title="Stats">
      <dl className="app-totals">
        <div>
          <dt>Games</dt>
          <dd>{stats.gamesPlayed}</dd>
        </div>
        <div>
          <dt>Wins</dt>
          <dd>{stats.gamesWon}</dd>
        </div>
        <div>
          <dt>Wall games</dt>
          <dd>{stats.wallGames}</dd>
        </div>
      </dl>

      <section className="app-card">
        <h2>Players</h2>
        <table className="app-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Games</th>
              <th scope="col">Wins</th>
              <th scope="col">Points</th>
            </tr>
          </thead>
          <tbody>
            {people.map(([name, person]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{person.games}</td>
                <td>{person.wins}</td>
                <td>{signed(person.points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="app-card">
        <h2>Money tally by sitting</h2>
        {stats.sessions.slice(0, 5).map((session) => (
          <Sitting key={session.id} session={session} />
        ))}
      </section>

      <section className="app-card">
        <h2>Hands you have made</h2>
        {hands.length === 0 ? (
          <p className="app-muted">None yet. Your first Mahjong will show up here.</p>
        ) : (
          <table className="app-table">
            <thead>
              <tr>
                <th scope="col">Hand</th>
                <th scope="col">Value</th>
                <th scope="col">Times</th>
              </tr>
            </thead>
            <tbody>
              {hands.map(([key, hand]) => (
                <tr key={key}>
                  <td>
                    {hand.label}
                    <div className="app-muted">{hand.cardName}</div>
                  </td>
                  <td>{hand.value}</td>
                  <td>{hand.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <button type="button" className="app-btn app-btn-danger" onClick={clear}>
        Clear stats
      </button>
    </Screen>
  );
}

function Sitting({ session }: { session: SessionTally }) {
  const date = new Date(session.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return (
    <table className="app-table">
      <caption className="app-muted">
        {date} · {session.games === 1 ? '1 game' : `${session.games} games`} · {session.cardName}
      </caption>
      <tbody>
        {session.names.map((name, i) => (
          <tr key={i}>
            <td>{session.human[i] ? name : `${name} (bot)`}</td>
            <td>{signed(session.totals[i] ?? 0)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
