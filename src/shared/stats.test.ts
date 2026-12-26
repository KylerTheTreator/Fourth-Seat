import { describe, expect, it } from 'vitest';
import { emptyStats, MAX_SESSIONS, parseStats, recordResult } from './stats';
import type { GameResult } from './stats';

const players = [
  { name: 'You', human: true },
  { name: 'Rose', human: false },
  { name: 'Walt', human: false },
  { name: 'June', human: false },
];
const result = (over: Partial<GameResult['record']> = {}, sessionId = 's1'): GameResult => ({
  sessionId,
  players,
  cardName: 'Practice',
  handLabel: 'FF 222 444',
  at: 1,
  record: { gameNumber: 1, winner: 0, handId: 'h1', value: 25, deltas: [100, -50, -25, -25], ...over },
});

describe('recordResult', () => {
  it('counts wins, hands and the session tally', () => {
    let stats = recordResult(emptyStats(), result());
    stats = recordResult(stats, result({ gameNumber: 2 }));
    stats = recordResult(stats, result({ gameNumber: 3, winner: 1, deltas: [-50, 100, -25, -25] }));
    stats = recordResult(stats, result({ gameNumber: 4, winner: null, handId: null, value: 0, deltas: [0, 0, 0, 0] }));
    expect(stats).toMatchObject({ gamesPlayed: 4, gamesWon: 2, wallGames: 1 });
    expect(stats.people).toEqual({ You: { games: 4, wins: 2, points: 150 } });
    expect(stats.hands['Practice|h1']).toMatchObject({ count: 2, label: 'FF 222 444', value: 25 });
    expect(stats.sessions).toHaveLength(1);
    expect(stats.sessions[0]).toMatchObject({ games: 4, totals: [150, 0, -75, -75] });
  });
  it('handles names that collide with object properties', () => {
    const odd = { ...result(), players: [{ name: 'constructor', human: true }, ...players.slice(1)] };
    expect(recordResult(emptyStats(), odd).people['constructor']).toEqual({ games: 1, wins: 1, points: 100 });
  });
  it('counts each game once however often it is reported', () => {
    const once = recordResult(emptyStats(), result());
    expect(recordResult(once, result())).toBe(once);
    expect(recordResult(once, result({}, 's2')).gamesPlayed).toBe(2);
  });
  it('keeps the newest sessions only', () => {
    let stats = emptyStats();
    for (let i = 0; i < MAX_SESSIONS + 3; i++) stats = recordResult(stats, result({}, `s${i}`));
    expect(stats.sessions).toHaveLength(MAX_SESSIONS);
    expect(stats.sessions[0]?.id).toBe(`s${MAX_SESSIONS + 2}`);
  });
});

describe('parseStats', () => {
  it('round-trips and tolerates junk', () => {
    const stats = recordResult(emptyStats(), result());
    expect(parseStats(JSON.parse(JSON.stringify(stats)))).toEqual(stats);
    expect(parseStats('nope')).toEqual(emptyStats());
    expect(parseStats({ version: 1, gamesPlayed: 'x', people: { a: 3 }, sessions: [null] })).toEqual(emptyStats());
  });
});
