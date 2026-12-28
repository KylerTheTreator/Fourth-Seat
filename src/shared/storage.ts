/** All localStorage access goes through here: prefixed keys, JSON, and never throws (private mode, quota). */

export const STORAGE_KEYS = {
  settings: 'amj.settings.v1',
  /** User-made and imported cards: Card[] (features/cards). */
  cards: 'amj.cards.v1',
  /** SavedSession (session). */
  resumableGame: 'amj.game.v1',
  /** Games played/won etc. (app). */
  stats: 'amj.stats.v1',
  /** The last finished games, to go over again (features/review). */
  replays: 'amj.replays.v1',
  /** Last new-game choices (app). */
  newGame: 'amj.newGame.v1',
  /** Finished lessons (features/tutorial). */
  tutorial: 'amj.tutorial.v1',
  /** Name and reconnect token (net). */
  net: 'amj.net.v1',
  /** Hands pinned on the in-game card, for the last few games (ui/cardview). */
  pins: 'amj.pins.v1',
  /** How large the in-game card is (ui/table/cardSize). */
  cardPanel: 'amj.cardPanel.v1',
  /** Hints used in the saved game (app). */
  hints: 'amj.hints.v1',
} as const;
export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/** Parsed value, or null if missing or unreadable. The caller must validate it: it may come from an older version. */
export function loadJson(key: StorageKey): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** true if something is stored under `key`, readable or not. */
export function hasItem(key: StorageKey): boolean {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

/** false if it could not be saved. */
export function saveJson(key: StorageKey, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: StorageKey): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to remove.
  }
}
