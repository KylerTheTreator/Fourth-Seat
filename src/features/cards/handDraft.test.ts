import { describe, expect, it } from 'vitest';
import { EXAMPLE_CARD, RUN_HAND } from '../../card/fixtures';
import type { CardHand, HandGroup } from '../../card';
import { addHand, duplicateHand, moveHand, moveSection, removeHand, removeSection } from './cardOps';
import { canonicalSuits, fromDraft, insertGroup, removeGroup, toDraft } from './handDraft';
import { parseHandText } from './quickEntry';

const groups = (text: string): HandGroup[] => {
  const parsed = parseHandText(text);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.groups;
};
const hand = (patch: Partial<CardHand>): CardHand => ({ ...RUN_HAND, groups: [], ...patch });

describe('any-numbers editing', () => {
  it('turns sample digits into a run, whatever order they were typed', () => {
    const stored = fromDraft(hand({}), { groups: groups('555 3333 4444 DDDD'), anyNumbers: true, starts: null });
    expect(stored.groups.slice(0, 3).map((g) => (g.tile as { n: unknown }).n)).toEqual([
      { v: 'x', plus: 2 }, { v: 'x' }, { v: 'x', plus: 1 },
    ]);
    expect(stored.numberIn).toBeUndefined();
    expect(toDraft(stored).groups).toEqual(groups('333 1111 2222 DDDD'));
  });
  it('round-trips a stored run hand with a restriction', () => {
    const source = { ...RUN_HAND, numberIn: { x: [1, 3, 5, 7] as const } } as unknown as CardHand;
    const draft = toDraft(source);
    expect(draft.anyNumbers).toBe(true);
    expect(draft.starts).toEqual([1, 3, 5, 7]);
    expect(fromDraft(source, draft)).toEqual(source);
  });
  it('drops the restriction when numbers become fixed', () => {
    const source = { ...RUN_HAND, numberIn: { x: [1] as const } } as unknown as CardHand;
    const draft = toDraft(source);
    const fixed = fromDraft(source, { ...draft, anyNumbers: false });
    expect(fixed.numberIn).toBeUndefined();
    expect(fixed.groups[0].tile).toEqual({ t: 'number', suit: 'a', n: 1 });
  });
  it('leaves mixed hands as they are', () => {
    const mixed = hand({ groups: groups('222 444~ DDD') });
    const draft = toDraft(mixed);
    expect(draft.anyNumbers).toBe(false);
    expect(fromDraft(mixed, draft)).toEqual(mixed);
    for (const h of EXAMPLE_CARD.hands) expect(fromDraft(h, toDraft(h))).toEqual(h);
  });
});

describe('group editing', () => {
  it('joins consecutive singles of a kind', () => {
    let list: HandGroup[] = [];
    for (const g of groups('N E 1 0 FF 3')) list = insertGroup(list, { size: g.size, tile: g.tile }).groups;
    expect(list.map((g) => !!g.joined)).toEqual([false, true, false, true, false, false]);
  });
  it('inserts in the middle and keeps words apart after removal', () => {
    const inserted = insertGroup(groups('11 33'), groups('22')[0], 0);
    expect(inserted.index).toBe(1);
    expect(inserted.groups).toEqual(groups('11 22 33'));
    expect(removeGroup(groups('FF NEWS'), 1)).toEqual(groups('FF EWS'));
  });
  it('renames suits into order of appearance', () => {
    expect(canonicalSuits(groups('11c 22a DDDc 33.bam'))).toEqual(groups('11a 22b DDDa 33.bam'));
  });
});

describe('card edits', () => {
  const ids = (c: typeof EXAMPLE_CARD) => c.hands.map((h) => h.id);
  it('adds, duplicates, moves and removes hands', () => {
    const added = addHand(EXAMPLE_CARD, hand({ id: 'n', section: '2468' }));
    expect(ids(added)).toEqual(['evens-pungs', 'n', 'run-kongs', 'news-pairs']);
    const copy = duplicateHand(added, 'evens-pungs');
    expect(ids(copy.card)[1]).toBe(copy.id);
    expect(ids(moveHand(added, 'n', -1)).slice(0, 2)).toEqual(['n', 'evens-pungs']);
    expect(moveHand(added, 'n', 1)).toBe(added);
    expect(ids(removeHand(added, 'n'))).toEqual(ids(EXAMPLE_CARD));
  });
  it('reorders and removes sections', () => {
    expect(moveSection(EXAMPLE_CARD, 'run', -1).sections.map((s) => s.id)).toEqual(['run', '2468', 'pairs']);
    expect(removeSection(EXAMPLE_CARD, 'run').hands).toHaveLength(2);
  });
});
