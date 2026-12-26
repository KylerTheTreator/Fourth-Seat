import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUNDLED_CARDS, validateCard } from '../../card';
import { EXAMPLE_CARD } from '../../card/fixtures';
import { STORAGE_KEYS } from '../../shared';
import {
  copyCard, dispatchLibrary, flushLibrary, getCard, getDefaultCardId, getLibrary, libraryReducer, listCards, newCard, parseLibrary,
  reloadLibrary, serializeLibrary, uniqueName,
} from './library';
import type { LibraryState } from './library';

const user = { ...EXAMPLE_CARD, id: 'user:one', name: 'Mine' };
const other = { ...EXAMPLE_CARD, id: 'user:two', name: 'Other' };
const state: LibraryState = { cards: [user, other], defaultCardId: 'user:one', unreadable: [] };

describe('libraryReducer', () => {
  it('saves new and existing cards, never bundled ids', () => {
    const renamed = libraryReducer(state, { type: 'save', card: { ...user, name: 'New name' } });
    expect(renamed.cards.map((c) => c.name)).toEqual(['New name', 'Other']);
    expect(libraryReducer(state, { type: 'save', card: newCard('x') }).cards).toHaveLength(3);
    expect(libraryReducer(state, { type: 'save', card: EXAMPLE_CARD })).toBe(state);
  });
  it('deletes and restores in place', () => {
    const gone = libraryReducer(state, { type: 'delete', id: 'user:one' });
    expect(gone.cards).toEqual([other]);
    expect(gone.defaultCardId).toBeNull();
    expect(libraryReducer(gone, { type: 'restore', card: user, index: 0, wasDefault: true })).toEqual(state);
    expect(libraryReducer(state, { type: 'delete', id: 'nope' })).toBe(state);
  });
  it('copies with a new id and a free name', () => {
    const copy = copyCard(user, ['Mine', 'Mine copy']);
    expect(copy.id).toMatch(/^user:/);
    expect(copy.id).not.toBe(user.id);
    expect(copy.name).toBe('Mine copy (2)');
    expect(copy.hands).toEqual(user.hands);
    expect(copy.hands).not.toBe(user.hands);
    expect(copyCard(BUNDLED_CARDS[0], []).author).toBeUndefined();
    expect(uniqueName('  ', [])).toBe('Untitled card');
  });
});

describe('stored library', () => {
  it('keeps what it cannot read', () => {
    const future = { schemaVersion: 99, id: 'user:f' };
    const parsed = parseLibrary({ v: 1, defaultCardId: 'user:one', cards: [user, future] });
    expect(parsed.cards).toEqual([user]);
    expect(serializeLibrary(parsed)).toEqual({ v: 1, defaultCardId: 'user:one', cards: [user, future] });
    expect(parseLibrary('garbage').unreadable).toEqual(['garbage']);
    expect(parseLibrary(null).cards).toEqual([]);
  });
  it('reads a bare array and fixes clashing ids', () => {
    const parsed = parseLibrary([user, user, EXAMPLE_CARD]);
    expect(new Set(parsed.cards.map((c) => c.id)).size).toBe(3);
    expect(parsed.cards.every((c) => c.id.startsWith('user:'))).toBe(true);
  });
});

describe('store', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
    reloadLibrary();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('persists and lists bundled cards first', () => {
    expect(dispatchLibrary({ type: 'save', card: user })).toBe(true);
    expect(data.get(STORAGE_KEYS.cards)).toContain('user:one');
    reloadLibrary();
    expect(getLibrary().cards).toEqual([user]);
    expect(listCards().map((c) => c.id)).toEqual([...BUNDLED_CARDS.map((c) => c.id), 'user:one']);
  });
  it('offers only finished hands for play', () => {
    const unfinished = { ...user.hands[0], id: 'half', groups: user.hands[0].groups.slice(0, 2) };
    dispatchLibrary({ type: 'save', card: { ...user, hands: [...user.hands, unfinished] } });
    expect(getCard('user:one')!.hands).toEqual(user.hands);
    expect(validateCard(getCard('user:one')).ok).toBe(true);
    dispatchLibrary({ type: 'save', card: { ...other, hands: [unfinished] } });
    expect(getCard('user:two')).toBeNull();
    expect(getLibrary().cards[1].hands).toEqual([unfinished]);
  });
  it('falls back to the bundled default', () => {
    expect(getDefaultCardId()).toBe(BUNDLED_CARDS[0].id);
    dispatchLibrary({ type: 'save', card: user });
    dispatchLibrary({ type: 'setDefault', id: user.id });
    expect(getDefaultCardId()).toBe(user.id);
    dispatchLibrary({ type: 'delete', id: user.id });
    expect(getDefaultCardId()).toBe(BUNDLED_CARDS[0].id);
  });
  it('reports a failed save', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    reloadLibrary();
    expect(dispatchLibrary({ type: 'save', card: user })).toBe(false);
    expect(getLibrary().cards).toEqual([user]);
  });
  it('writes the editor\'s changes together, and at once when something else is saved', () => {
    vi.useFakeTimers();
    const data = new Map<string, string>();
    const setItem = vi.fn((key: string, value: string) => void data.set(key, value));
    vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem });
    reloadLibrary();
    for (const name of ['a', 'ab', 'abc']) dispatchLibrary({ type: 'save', card: { ...user, name } }, { later: true });
    expect(getLibrary().cards[0].name).toBe('abc');
    expect(setItem).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(data.get(STORAGE_KEYS.cards)).toContain('"abc"');

    dispatchLibrary({ type: 'save', card: { ...user, name: 'abcd' } }, { later: true });
    flushLibrary();
    expect(data.get(STORAGE_KEYS.cards)).toContain('"abcd"');
    dispatchLibrary({ type: 'save', card: { ...user, name: 'abcde' } }, { later: true });
    dispatchLibrary({ type: 'delete', id: user.id });
    vi.runAllTimers();
    expect(setItem).toHaveBeenCalledTimes(3);
    expect(data.get(STORAGE_KEYS.cards)).not.toContain('abcde');
    vi.useRealTimers();
  });
});
