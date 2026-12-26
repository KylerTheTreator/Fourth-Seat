/**
 * The user's card library: a pure reducer plus a small persisted store.
 * Stored under `amj.cards.v1` as { v: 1, defaultCardId, cards }. A bare Card[] is read too.
 */
import { useSyncExternalStore } from 'react';
import { BUNDLED_CARDS, CARD_SCHEMA_VERSION } from '../../card';
import type { Card } from '../../card';
import { STORAGE_KEYS, loadJson, saveJson } from '../../shared';
import { randomId } from './ids';
import { LIMITS, parseCardShape } from './shape';
import { playableCard } from './validation';

export interface LibraryState {
  /** User cards only, oldest first. May contain unfinished hands. */
  cards: Card[];
  defaultCardId: string | null;
  /** Stored entries this version cannot read. Written back untouched so nothing is lost. */
  unreadable: unknown[];
}

export type LibraryAction =
  /** Insert, or replace the card with the same id. */
  | { type: 'save'; card: Card }
  | { type: 'delete'; id: string }
  /** Undo a delete. */
  | { type: 'restore'; card: Card; index: number; wasDefault: boolean }
  | { type: 'setDefault'; id: string };

export function libraryReducer(state: LibraryState, action: LibraryAction): LibraryState {
  switch (action.type) {
    case 'save': {
      if (isBundledId(action.card.id)) return state;
      const index = state.cards.findIndex((c) => c.id === action.card.id);
      const cards = index < 0 ? [...state.cards, action.card] : state.cards.map((c, i) => (i === index ? action.card : c));
      return { ...state, cards };
    }
    case 'delete': {
      const cards = state.cards.filter((c) => c.id !== action.id);
      if (cards.length === state.cards.length) return state;
      return { ...state, cards, defaultCardId: state.defaultCardId === action.id ? null : state.defaultCardId };
    }
    case 'restore': {
      if (state.cards.some((c) => c.id === action.card.id)) return state;
      const cards = [...state.cards];
      cards.splice(action.index, 0, action.card);
      return { ...state, cards, defaultCardId: action.wasDefault ? action.card.id : state.defaultCardId };
    }
    case 'setDefault':
      return { ...state, defaultCardId: action.id };
  }
}

export const isBundledId = (id: string): boolean => id.startsWith('bundled:');

export function uniqueName(name: string, taken: readonly string[]): string {
  const base = name.trim().slice(0, LIMITS.name - 5) || 'Untitled card';
  let candidate = base;
  for (let i = 2; taken.includes(candidate); i++) candidate = `${base} (${i})`;
  return candidate;
}

const STARTER_SECTIONS = [
  'Year',
  '2468',
  'Any Like Numbers',
  'Quints',
  'Consecutive Run',
  '13579',
  'Winds & Dragons',
  '369',
  'Singles & Pairs',
];

/** A blank card with the usual category headings, ready for typing. */
export function newCard(name: string): Card {
  return {
    schemaVersion: CARD_SCHEMA_VERSION,
    id: randomId('user:'),
    name,
    sections: STARTER_SECTIONS.map((title, i) => ({ id: `s${i + 1}`, name: title })),
    hands: [],
  };
}

/** An independent, editable copy with a new id. */
export function copyCard(source: Card, takenNames: readonly string[], name = `${source.name} copy`): Card {
  const copy = { ...structuredClone(source), id: randomId('user:'), name: uniqueName(name, takenNames) };
  if (isBundledId(source.id)) {
    // Once edited it is the player's card, not the app's.
    delete copy.author;
    delete copy.description;
  }
  return copy;
}

/** Add someone else's card under a fresh id and a free name. */
export function addImported(card: Card): Card {
  const names = [...BUNDLED_CARDS, ...getLibrary().cards].map((c) => c.name);
  const added = { ...card, id: randomId('user:'), name: uniqueName(card.name, names) };
  dispatchLibrary({ type: 'save', card: added });
  return added;
}

export function parseLibrary(stored: unknown): LibraryState {
  const state: LibraryState = { cards: [], defaultCardId: null, unreadable: [] };
  if (stored === null || stored === undefined) return state;
  let entries: unknown[];
  if (Array.isArray(stored)) entries = stored;
  else {
    const source = stored as Record<string, unknown>;
    if (typeof source !== 'object' || source.v !== 1 || !Array.isArray(source.cards)) {
      state.unreadable.push(stored);
      return state;
    }
    entries = source.cards;
    if (typeof source.defaultCardId === 'string') state.defaultCardId = source.defaultCardId;
  }
  const ids = new Set<string>();
  for (const entry of entries) {
    const parsed = parseCardShape(entry);
    if (!parsed.ok) {
      state.unreadable.push(entry);
      continue;
    }
    const card = parsed.card;
    if (isBundledId(card.id) || ids.has(card.id)) card.id = randomId('user:');
    ids.add(card.id);
    state.cards.push(card);
  }
  return state;
}

export const serializeLibrary = (state: LibraryState): unknown => ({
  v: 1,
  defaultCardId: state.defaultCardId,
  cards: [...state.cards, ...state.unreadable],
});

// ───────────────────────────── Store

let current: LibraryState | null = null;
let playable: { from: LibraryState; cards: Card[] } | null = null;
let saveFailed = false;
const listeners = new Set<() => void>();

export const getLibrary = (): LibraryState => (current ??= parseLibrary(loadJson(STORAGE_KEYS.cards)));

const emit = () => {
  for (const listener of [...listeners]) listener();
};

/** The editor changes a card on every key press; writing all cards each time would make a slow phone stutter. */
const SAVE_DELAY_MS = 400;
let waiting: ReturnType<typeof setTimeout> | null = null;

function cancelWaiting(): void {
  if (waiting !== null) clearTimeout(waiting);
  waiting = null;
}

function write(): void {
  cancelWaiting();
  saveFailed = !saveJson(STORAGE_KEYS.cards, serializeLibrary(getLibrary()));
}

/** Write now what is still waiting. */
export function flushLibrary(): void {
  if (waiting === null) return;
  write();
  emit();
}

/**
 * Apply and persist. false = it could not be written (storage full or blocked); it is still kept in memory.
 * `later`: write in a moment, together with what follows. The result is then in `libraryUnsaved()`.
 */
export function dispatchLibrary(action: LibraryAction, { later = false } = {}): boolean {
  const before = getLibrary();
  const next = libraryReducer(before, action);
  if (next === before) return true;
  current = next;
  if (later) {
    cancelWaiting();
    waiting = setTimeout(flushLibrary, SAVE_DELAY_MS);
  } else write();
  emit();
  return !saveFailed;
}

/** true if the last write failed. */
export const libraryUnsaved = (): boolean => saveFailed;

/** Forget the in-memory copy (another tab wrote, or a test changed storage). */
export function reloadLibrary(): void {
  cancelWaiting();
  current = null;
  playable = null;
  saveFailed = false;
  emit();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === STORAGE_KEYS.cards) reloadLibrary();
  });
  // The page may never run again after either of these.
  window.addEventListener('pagehide', flushLibrary);
  window.addEventListener('visibilitychange', () => {
    if (document.hidden) flushLibrary();
  });
}

export function subscribeLibrary(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useLibrary = (): LibraryState => useSyncExternalStore(subscribeLibrary, getLibrary, getLibrary);

/** Bundled cards, then the playable part of each user card that has at least one finished hand. */
export function listCards(): Card[] {
  const state = getLibrary();
  if (playable?.from !== state) {
    playable = { from: state, cards: state.cards.flatMap((card) => playableCard(card) ?? []) };
  }
  return [...BUNDLED_CARDS, ...playable.cards];
}

export const getCard = (id: string): Card | null => listCards().find((c) => c.id === id) ?? null;

/** The card to preselect for a new game. Always an id that `getCard` knows. */
export function getDefaultCardId(): string {
  const chosen = getLibrary().defaultCardId;
  return chosen && getCard(chosen) ? chosen : BUNDLED_CARDS[0].id;
}
