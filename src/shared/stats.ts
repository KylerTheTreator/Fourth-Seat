/**
 * Results history kept on this device (amj.stats.v1). Owner: App team.
 * `saveResult` is safe to call more than once for the same game: each (sessionId, gameNumber) counts once.
 * The app shell already records every finished game, so other modules need not.
 */
import { STORAGE_KEYS, loadJson, saveJson } from './storage';

/** The parts of a session's GameRecord that are kept. Arrays by player chair. */
export interface FinishedGame {
  gameNumber: number;
  /** Winning chair; null = wall game. */
  winner: number | null;
  handId: string | null;
  value: number;
  deltas: readonly number[];
}

export const MAX_SESSIONS = 20;

/** Same values as BotDifficulty, weakest first. */
export const BOT_LEVELS = ['beginner', 'intermediate', 'expert'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export interface Tally {
  games: number;
  wins: number;
}

/** Kept apart so that achievements can count only clean wins. */
export interface HintSplit {
  clean: Tally;
  assisted: Tally;
}

export interface PersonStats {
  games: number;
  wins: number;
  /** Running total of points won and lost. */
  points: number;
  /**
   * Games alone against three bots, by the weakest bot at the table. Games where nobody knows whether hints were used
   * (from before that was recorded) are in neither half.
   */
  bots?: Partial<Record<BotLevel, HintSplit>>;
}

export interface HandStats {
  /** Printed notation, or the hand id if that is not available. */
  label: string;
  cardName: string;
  value: number;
  count: number;
  /** Of `count`, made with hints. */
  assisted?: number;
}

/** The money tally of one sitting. Arrays by player chair. */
export interface SessionTally {
  id: string;
  at: number;
  cardName: string;
  games: number;
  /** Of `games`, those in which somebody used hints. */
  assisted?: number;
  /** Highest game number counted. */
  lastGame: number;
  names: string[];
  human: boolean[];
  totals: number[];
}

export interface Stats {
  version: 1;
  gamesPlayed: number;
  wallGames: number;
  /** Games won by a person rather than a bot. */
  gamesWon: number;
  /** People only, by name. */
  people: Record<string, PersonStats>;
  /** Hands that people have made, by card name and hand id. */
  hands: Record<string, HandStats>;
  /** Newest first. */
  sessions: SessionTally[];
}

export interface GameResult {
  /** The session's base seed, so that a restored game keeps its id. */
  sessionId: string;
  record: FinishedGame;
  /** By player chair. */
  players: { name: string; human: boolean; difficulty?: BotLevel }[];
  /** By player chair: true = used hints in this game. null or missing = not known. */
  assisted?: readonly (boolean | null)[];
  cardName: string;
  /** Notation of the winning hand; null for a wall game. */
  handLabel: string | null;
  at: number;
}

export const emptyStats = (): Stats => ({
  version: 1,
  gamesPlayed: 0,
  wallGames: 0,
  gamesWon: 0,
  people: {},
  hands: {},
  sessions: [],
});

/** The weakest bot at a table of one person and three bots; else null. */
function soloLevel(players: GameResult['players']): BotLevel | null {
  const levels = players.filter((p) => !p.human).map((p) => BOT_LEVELS.indexOf(p.difficulty as BotLevel));
  if (levels.length !== 3 || levels.includes(-1)) return null;
  return BOT_LEVELS[Math.min(...levels)]!;
}

function countSplit(bots: PersonStats['bots'], level: BotLevel, assisted: boolean, won: boolean): PersonStats['bots'] {
  const split = bots?.[level] ?? { clean: { games: 0, wins: 0 }, assisted: { games: 0, wins: 0 } };
  const half = assisted ? 'assisted' : 'clean';
  const { games, wins } = split[half];
  return { ...bots, [level]: { ...split, [half]: { games: games + 1, wins: wins + (won ? 1 : 0) } } };
}

export function recordResult(stats: Stats, result: GameResult): Stats {
  const { record, players } = result;
  const previous = stats.sessions.find((s) => s.id === result.sessionId);
  if (previous && record.gameNumber <= previous.lastGame) return stats;
  const winner = record.winner === null ? undefined : players[record.winner];

  const level = soloLevel(players);
  const people = { ...stats.people };
  players.forEach((player, i) => {
    if (!player.human) return;
    const before = Object.hasOwn(people, player.name) ? people[player.name]! : { games: 0, wins: 0, points: 0 };
    const won = record.winner === i;
    const used = result.assisted?.[i] ?? null;
    const bots = level !== null && used !== null ? countSplit(before.bots, level, used, won) : before.bots;
    people[player.name] = {
      games: before.games + 1,
      wins: before.wins + (won ? 1 : 0),
      points: before.points + (record.deltas[i] ?? 0),
      ...(bots && { bots }),
    };
  });

  const hands = { ...stats.hands };
  if (winner?.human && record.handId !== null) {
    const key = `${result.cardName}|${record.handId}`;
    const assisted = (hands[key]?.assisted ?? 0) + (result.assisted?.[record.winner!] ? 1 : 0);
    hands[key] = {
      label: result.handLabel ?? record.handId,
      cardName: result.cardName,
      value: record.value,
      count: (hands[key]?.count ?? 0) + 1,
      ...(assisted && { assisted }),
    };
  }

  const helped = players.some((p, i) => p.human && result.assisted?.[i]);
  const assisted = (previous?.assisted ?? 0) + (helped ? 1 : 0);
  const tally: SessionTally = {
    ...(assisted && { assisted }),
    id: result.sessionId,
    at: result.at,
    cardName: result.cardName,
    games: (previous?.games ?? 0) + 1,
    lastGame: record.gameNumber,
    names: players.map((p) => p.name),
    human: players.map((p) => p.human),
    totals: players.map((_, i) => (previous?.totals[i] ?? 0) + (record.deltas[i] ?? 0)),
  };

  return {
    version: 1,
    gamesPlayed: stats.gamesPlayed + 1,
    wallGames: stats.wallGames + (record.winner === null ? 1 : 0),
    gamesWon: stats.gamesWon + (winner?.human ? 1 : 0),
    people,
    hands,
    sessions: [tally, ...stats.sessions.filter((s) => s.id !== result.sessionId)].slice(0, MAX_SESSIONS),
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const entries = <T>(v: unknown, parse: (o: Obj) => T): Record<string, T> =>
  Object.fromEntries(
    Object.entries(isObj(v) ? v : {})
      .filter((e): e is [string, Obj] => isObj(e[1]))
      .map(([key, value]) => [key, parse(value)]),
  );

const tally = (v: unknown): Tally => (isObj(v) ? { games: num(v.games), wins: num(v.wins) } : { games: 0, wins: 0 });
/** `{ [key]: n }`, or nothing when n is not a positive number: these fields are absent in older stats. */
const some = <K extends string>(key: K, v: unknown) => (num(v) > 0 ? ({ [key]: num(v) } as Record<K, number>) : {});

function parsePerson(p: Obj): PersonStats {
  const person: PersonStats = { games: num(p.games), wins: num(p.wins), points: num(p.points) };
  if (!isObj(p.bots)) return person;
  const bots: NonNullable<PersonStats['bots']> = {};
  for (const level of BOT_LEVELS) {
    const split = p.bots[level];
    if (isObj(split)) bots[level] = { clean: tally(split.clean), assisted: tally(split.assisted) };
  }
  return { ...person, bots };
}

/** Stored data is untrusted: anything missing or of the wrong type becomes zero or is dropped. */
export function parseStats(stored: unknown): Stats {
  if (!isObj(stored) || stored.version !== 1) return emptyStats();
  return {
    version: 1,
    gamesPlayed: num(stored.gamesPlayed),
    wallGames: num(stored.wallGames),
    gamesWon: num(stored.gamesWon),
    people: entries(stored.people, parsePerson),
    hands: entries(stored.hands, (h) => ({
      label: str(h.label),
      cardName: str(h.cardName),
      value: num(h.value),
      count: num(h.count),
      ...some('assisted', h.assisted),
    })),
    sessions: list(stored.sessions)
      .filter(isObj)
      .map((s) => ({
        id: str(s.id),
        at: num(s.at),
        cardName: str(s.cardName),
        games: num(s.games),
        ...some('assisted', s.assisted),
        lastGame: num(s.lastGame),
        names: list(s.names).map(str),
        human: list(s.human).map((h) => h === true),
        totals: list(s.totals).map(num),
      }))
      .slice(0, MAX_SESSIONS),
  };
}

export const loadStats = (): Stats => parseStats(loadJson(STORAGE_KEYS.stats));

/** Add one finished game to the stored stats. */
export function saveResult(result: GameResult): void {
  const before = loadStats();
  const after = recordResult(before, result);
  if (after !== before) saveJson(STORAGE_KEYS.stats, after);
}
