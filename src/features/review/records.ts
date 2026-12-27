/**
 * The last finished games on this device (amj.replays.v1), newest first. Cards are stored once each, since they are far
 * larger than the moves. The screen itself is not imported here: the app shell needs this file in its first download.
 */
import type { Card } from '../../card/types';
import { parseReplay } from '../../session';
import type { GameReplay } from '../../session';
import { STORAGE_KEYS, loadJson, removeKey, saveJson } from '../../shared';

export const MAX_REPLAYS = 10;
const VERSION = 1;

/** A record on the shelf: the card is a place in `cards`. */
type Stored = Omit<GameReplay, 'card'> & {
  card: number;
  /** The score of the review, once somebody has looked, by player. */
  scores?: Record<string, number>;
};
interface Shelf {
  version: typeof VERSION;
  cards: Card[];
  games: Stored[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function load(): Shelf {
  const stored = loadJson(STORAGE_KEYS.replays);
  if (!isObj(stored) || stored.version !== VERSION || !Array.isArray(stored.cards) || !Array.isArray(stored.games)) {
    return { version: VERSION, cards: [], games: [] };
  }
  const { cards } = stored;
  const games = stored.games.filter((g): g is Stored => isObj(g) && typeof g.id === 'string' && Array.isArray(g.players) && cards[g.card as number] !== undefined);
  return { version: VERSION, cards: cards as Card[], games: games.slice(0, MAX_REPLAYS) };
}

/** Write the shelf without cards nobody uses. If the device is full, older games make room. */
function store({ cards, games }: Shelf): void {
  for (let keep = Math.min(games.length, MAX_REPLAYS); keep > 0; keep--) {
    const kept = games.slice(0, keep);
    const used = [...new Set(kept.map((g) => g.card))];
    const shelf: Shelf = {
      version: VERSION,
      cards: used.map((i) => cards[i]),
      games: kept.map((g) => ({ ...g, card: used.indexOf(g.card) })),
    };
    if (saveJson(STORAGE_KEYS.replays, shelf)) return;
  }
}

/** The game that has just ended can be reviewed even if the device would not store it. */
let latest: GameReplay | null = null;

/** Keep a finished game. Safe to call twice for the same one. */
export function saveReplay(replay: GameReplay): void {
  latest = replay;
  const shelf = load();
  const { card, ...rest } = replay;
  const text = JSON.stringify(card);
  let at = shelf.cards.findIndex((c) => JSON.stringify(c) === text);
  if (at < 0) at = shelf.cards.push(card) - 1;
  store({ ...shelf, games: [{ ...rest, card: at }, ...shelf.games.filter((g) => g.id !== replay.id)] });
}

export const hasReplay = (id: string): boolean => latest?.id === id || load().games.some((g) => g.id === id);

/** The whole record, checked; null if it is gone or cannot be read. */
export function findReplay(id: string): GameReplay | null {
  if (latest?.id === id) return latest;
  const { cards, games } = load();
  const game = games.find((g) => g.id === id);
  if (!game) return null;
  const { scores: _, ...replay } = game;
  return parseReplay({ ...replay, card: cards[game.card] });
}

export interface ReplaySummary {
  id: string;
  gameNumber: number;
  finishedAt: number;
  cardName: string;
  /** Names of the bots or the other people at the table. */
  against: string[];
  /** Score of the first person at the table, if the game has been reviewed. */
  score: number | null;
}

/** The games that can be reviewed, newest first. */
export function listReplays(): ReplaySummary[] {
  const { cards, games } = load();
  return games.map((g) => {
    const me = Math.max(0, g.players.findIndex((p) => p?.kind === 'human'));
    const score = g.scores?.[me];
    return {
      id: g.id,
      gameNumber: Number(g.gameNumber) || 1,
      finishedAt: Number(g.finishedAt) || 0,
      cardName: String(cards[g.card].name),
      against: g.players.filter((_, i) => i !== me).map((p) => String(p?.name)),
      score: typeof score === 'number' ? score : null,
    };
  });
}

/** Remember the score of a review, for the list. */
export function noteScore(id: string, player: number, score: number): void {
  const shelf = load();
  if (!shelf.games.some((g) => g.id === id && g.scores?.[player] !== score)) return;
  store({ ...shelf, games: shelf.games.map((g) => (g.id === id ? { ...g, scores: { ...g.scores, [player]: score } } : g)) });
}

export function clearReplays(): void {
  latest = null;
  removeKey(STORAGE_KEYS.replays);
}
