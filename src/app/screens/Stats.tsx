import { useState } from 'react';
import { clearReplays, listReplays } from '../../features/review/records';
import type { ReplaySummary } from '../../features/review/records';
import { BOT_LEVELS, STORAGE_KEYS, href, loadStats, navigate, removeKey } from '../../shared';
import type { PersonStats, SessionTally, Tally } from '../../shared';
import { Avatar, Button, ListRow, Tile } from '../../ui';
import { useConfirm } from '../components/confirm';
import { LinkButton, Section } from '../components/parts';
import { Screen } from '../components/Screen';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n).replace('-', '−'));
const tone = (n: number) => (n > 0 ? 'is-plus' : n < 0 ? 'is-minus' : undefined);

export function Stats() {
  const [stats, setStats] = useState(loadStats);
  const [replays, setReplays] = useState(listReplays);
  const [ask, question] = useConfirm();
  const clear = async () => {
    if (!(await ask({ title: 'Clear all stats and history?', yes: 'Clear', no: 'Keep them', danger: true }))) return;
    removeKey(STORAGE_KEYS.stats);
    clearReplays();
    setReplays([]);
    setStats(loadStats());
  };

  if (stats.gamesPlayed === 0) {
    return (
      <Screen title="Stats">
        <div className="app-empty">
          <div className="app-empty-tiles" aria-hidden="true">
            <Tile kind={null} />
            <Tile kind={null} />
            <Tile kind={null} />
            <Tile kind="F" />
          </div>
          <h2>No finished games yet</h2>
          <p>Your wins, your hands and your points will show up here.</p>
          <LinkButton variant="primary" icon="play" href={href({ name: 'newGame' })}>
            Play a game
          </LinkButton>
        </div>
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

      {replays.length > 0 && (
        <Section title="Review a game">
          {replays.map((replay) => (
            <ReplayRow key={replay.id} replay={replay} />
          ))}
        </Section>
      )}

      <Section title="Players">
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
                <th scope="row">{name}</th>
                <td>{person.games}</td>
                <td>{person.wins}</td>
                <td className={tone(person.points)}>{signed(person.points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <AgainstBots people={people.map(([, person]) => person)} />

      <Section title="Hands you have made">
        {hands.length === 0 ? (
          <p className="app-block app-muted">None yet. Your first Mahjong will show up here.</p>
        ) : (
          <ul className="app-hands">
            {hands.map(([key, hand]) => (
              <li key={key}>
                <span>
                  <b className="app-notation">{hand.label}</b>
                  <small>{hand.cardName}</small>
                </span>
                <span>
                  <b>{hand.count === 1 ? 'Once' : `${hand.count} times`}</b>
                  <small>{hand.value} points</small>
                  {hand.assisted && <small>{hand.count === 1 ? 'with hints' : `${hand.assisted} with hints`}</small>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Scores by sitting">
        {stats.sessions.slice(0, 5).map((session) => (
          <Sitting key={session.id} session={session} />
        ))}
      </Section>

      <Button icon="trash" variant="quiet" onClick={clear}>
        Clear stats
      </Button>
      {question}
    </Screen>
  );
}

function ReplayRow({ replay }: { replay: ReplaySummary }) {
  const when = new Date(replay.finishedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <ListRow
      title={when}
      hint={`With ${replay.against.join(', ')}`}
      trailing={replay.score === null ? undefined : <b>{replay.score}/100</b>}
      onClick={() => navigate({ name: 'review', id: replay.id })}
    />
  );
}

/** Wins when playing alone against three bots, with and without hints. */
function AgainstBots({ people }: { people: PersonStats[] }) {
  const rows = BOT_LEVELS.flatMap((level) => {
    const splits = people.flatMap((person) => person.bots?.[level] ?? []);
    if (splits.length === 0) return [];
    const sum = (half: 'clean' | 'assisted'): Tally => ({
      games: splits.reduce((n, split) => n + split[half].games, 0),
      wins: splits.reduce((n, split) => n + split[half].wins, 0),
    });
    return [{ level, clean: sum('clean'), assisted: sum('assisted') }];
  });
  if (rows.length === 0) return null;
  const cell = ({ games, wins }: Tally) => (games === 0 ? '–' : `${wins} of ${games}`);
  return (
    <Section title="Wins against bots" note="Games on your own against three bots, by the easiest bot at the table.">
      <table className="app-table">
        <thead>
          <tr>
            <th scope="col">Bots</th>
            <th scope="col">No hints</th>
            <th scope="col">With hints</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.level}>
              <th scope="row">{row.level.charAt(0).toUpperCase() + row.level.slice(1)}</th>
              <td>{cell(row.clean)}</td>
              <td>{cell(row.assisted)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/** The four chairs side by side, as on a score pad. */
function Sitting({ session }: { session: SessionTally }) {
  const date = new Date(session.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return (
    <div className="app-sitting">
      <p>
        <b>{date}</b> {session.games === 1 ? '1 game' : `${session.games} games`}
        {session.assisted && (session.games === 1 ? ' with hints' : ` (${session.assisted} with hints)`)}, {session.cardName}
      </p>
      <ul className="app-seats">
        {session.names.map((name, i) => (
          <li key={i}>
            <Avatar name={name} chair={i} />
            <span className="app-seat-name">{session.human[i] ? name : `${name} (bot)`}</span>
            <b className={tone(session.totals[i] ?? 0)}>{signed(session.totals[i] ?? 0)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
