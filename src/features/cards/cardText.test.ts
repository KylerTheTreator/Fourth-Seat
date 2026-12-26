import { describe, expect, it } from 'vitest';
import { BUNDLED_CARDS, validateCard } from '../../card';
import type { Card, CardHand } from '../../card';
import { EXAMPLE_CARD } from '../../card/fixtures';
import { MAX_TEXT_CHARS, applyCardText, formatCardText, formatHandLine, parseCardText, parseHandLine } from './cardText';

const line = (text: string) => {
  const parsed = parseHandLine(text);
  if (!parsed.ok) throw new Error(`${text}: ${parsed.error}`);
  return parsed.hand;
};
const build = (text: string): Card => {
  const parsed = parseCardText(text);
  const { problems, ...rest } = parsed;
  expect(problems).toEqual([]);
  return { schemaVersion: 1, id: 'user:t', name: parsed.name ?? '', sections: rest.sections, hands: rest.hands };
};
/** Everything that matters about a card except its ids. */
const content = (card: Card) =>
  card.sections.map((s) => [
    s.name,
    card.hands.filter((h) => h.section === s.id).map(({ id: _, section: __, ...hand }) => hand),
  ]);

describe('card text', () => {
  it.each([...BUNDLED_CARDS, EXAMPLE_CARD].map((c) => [c.name, c] as const))('round-trips %s', (_, card) => {
    const text = formatCardText(card);
    const back = build(text);
    expect(content(back)).toEqual(content(card));
    expect(back.name).toBe(card.name);
    const checked = validateCard(back);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(content(checked.card)).toEqual(content(back));
    expect(formatCardText({ ...card, ...back, id: card.id })).toBe(text);
  });

  it('round-trips random hands', () => {
    let seed = 7;
    const pick = <T,>(list: readonly T[]): T => list[(seed = (seed * 48271) % 2147483647) % list.length];
    const tile = (): CardHand['groups'][number]['tile'] => {
      const suit = pick(['a', 'b', 'c', 'bam', 'crak', 'dot'] as const);
      switch (pick(['n', 'n', 'v', 'v', 'w', 'd', 's', '0', 'F'])) {
        case 'n':
          return { t: 'number', suit, n: pick([1, 2, 5, 9] as const) };
        case 'v': {
          const plus = pick([-8, -1, 0, 1, 8]);
          const v = pick(['x', 'y'] as const);
          return { t: 'number', suit, n: plus ? { v, plus } : { v } };
        }
        case 'w':
          return { t: 'wind', wind: pick(['N', 'S', 'any1', 'any4'] as const) };
        case 'd':
          return { t: 'dragon', dragon: pick(['red', 'white', 'any1', 'any3'] as const) };
        case 's':
          return { t: 'dragon', suit };
        case '0':
          return { t: 'zero' };
        default:
          return { t: 'flower' };
      }
    };
    for (let i = 0; i < 3000; i++) {
      const groups = Array.from({ length: pick([1, 3, 5, 14]) }, (_, g) => ({
        size: pick([1, 1, 2, 3, 6] as const),
        tile: tile(),
        ...(g > 0 && pick([true, false]) ? { joined: true } : {}),
      }));
      const uses = (v: string) => groups.some((g) => g.tile.t === 'number' && typeof g.tile.n !== 'number' && g.tile.n.v === v);
      const numberIn = { ...(uses('x') ? { x: pick([[1, 3, 5, 7, 9], [4]] as never[]) } : {}), ...(uses('y') ? { y: [2, 7] } : {}) };
      const hand = {
        groups, value: pick([1, 25, 999]), concealed: pick([true, false]),
        ...(Object.keys(numberIn).length && pick([true, false]) ? { numberIn } : {}),
        ...(pick([true, false]) ? { note: 'Any (2) suits [odd] X 30' } : {}),
      } as unknown as CardHand;
      const text = formatHandLine(hand);
      expect(line(text), text).toEqual(hand);
    }
  });

  it('reads points, X/C and notes in the ways people write them', () => {
    for (const text of ['FF 2222 44 6666 88 X 25', 'ff 2222 44 6666 88 25X', 'FF, 2222, 44, 6666, 88 | x25', 'FF 2222 + 44 6666 88 25 X']) {
      expect(line(text), text).toEqual({ groups: line('FF 2222 44 6666 88').groups, value: 25, concealed: false });
    }
    expect(line('NEWS 2468 (Any 1 suit) C 50')).toMatchObject({ value: 50, concealed: true, note: 'Any 1 suit' });
    // A suit mark is not a score.
    expect(line('FF 11 22b 33c').value).toBeUndefined();
    expect(line('FF 11 22b 33c').groups).toHaveLength(4);
  });
  it('reads [any] limits', () => {
    expect(line('444 555 666b [any]').groups.map((g) => (g.tile as { n: unknown }).n)).toEqual([
      { v: 'x' }, { v: 'x', plus: 1 }, { v: 'x', plus: 2 },
    ]);
    expect(line('33 33b [any odd]').numberIn).toEqual({ x: [1, 3, 5, 7, 9] });
    expect(line('33 33b [any numbers from 3 1]').numberIn).toEqual({ x: [1, 3] });
    expect(line('11~ 11^ [x odd][y 2 4]').numberIn).toEqual({ x: [1, 3, 5, 7, 9], y: [2, 4] });
    for (const bad of ['11 [some]', '11 [any 0]', 'FF [any]', '11 [x]', '11 [']) expect(parseHandLine(bad).ok, bad).toBe(false);
  });

  it('finds headings with or without a mark', () => {
    const card = build(`My notes: x
2468
FF 2222 44 6666 88 X 25
Any Like Numbers
FF 1111 1111b 1111c [any] X 30
== Winds - Dragons ==
NNNN EEEE WWWW SS C 40
Quints:
11111 22 33333 FF [any] X 45`.replace('My notes: x\n', ''));
    expect(card.sections.map((s) => s.name)).toEqual(['2468', 'Any Like Numbers', 'Winds - Dragons', 'Quints']);
    expect(card.hands).toHaveLength(4);
  });
  it('gives "or" lines the points of the line above', () => {
    const card = build('# R\nFF 1111 2222 3333 [any] C 35\n-or- FF 1111 2222b 3333c [any]');
    expect(card.hands[1]).toMatchObject({ value: 35, concealed: true });
  });
  it('reports bad lines and keeps the rest', () => {
    const parsed = parseCardText('# A\nFF 2222 44 6666 88 X 25\nFF 2222 44Q 66 X 25\nFF 2222 44 6666 88\nFF 22 X 25\nFF X 0');
    expect(parsed.problems.map((p) => [p.line, p.skipped])).toEqual([[3, true], [4, true], [5, false], [6, true]]);
    expect(parsed.hands).toHaveLength(2);
  });

  it('is quick with lines made to be slow, and skips lines that cannot be a hand', () => {
    const started = performance.now();
    const slow = ['='.repeat(3000) + ' '.repeat(3000) + 'x\u2028x', '==x' + ' '.repeat(150_000) + 'x', '= '.repeat(90_000)];
    for (const text of slow) parseCardText(text);
    expect(performance.now() - started).toBeLessThan(1_000);
    const parsed = parseCardText(`# A\n${'='.repeat(800)}\nFF 2222 44 6666 88 X 25`);
    expect(parsed.problems).toEqual([{ line: 2, message: 'This line is far too long for a hand', skipped: true }]);
    expect(parsed.hands).toHaveLength(1);
  });
  it('reads headings between = signs', () => {
    for (const [text, name] of [['== A ==', 'A'], ['==A', 'A'], ['=== A = B =', 'A = B'], ['====', 'Unnamed section']]) {
      expect(parseCardText(text).sections.map((s) => s.name), text).toEqual([name]);
    }
  });

  it('survives junk', () => {
    const junk = [
      '', '\u0000\uffff', '((((', '[[[[', ')(', '####', 'X 25', '<x+9>', '1<x', '_', '__', '{"a":1}', 'or', '-or-', '# '.repeat(500),
      'a'.repeat(MAX_TEXT_CHARS + 1), 'F '.repeat(50_000), '\n'.repeat(50_000), 'FF X 25\n'.repeat(5000), '# a\n'.repeat(5000), '['.repeat(100_000),
      ' '.repeat(100_000), '1'.repeat(690),
    ];
    for (const text of junk) {
      const parsed = parseCardText(text);
      expect(parsed.hands.length).toBeLessThanOrEqual(200);
      expect(parsed.sections.length).toBeLessThanOrEqual(40);
    }
  });

  it('keeps ids when a card is edited as text', () => {
    const card = BUNDLED_CARDS[0];
    const same = applyCardText(card, parseCardText(formatCardText(card)));
    expect(same.hands).toEqual(card.hands);
    expect(same.sections).toEqual(card.sections);
    const text = formatCardText(card).replace('# 2468\n', '# 2468\nFF 2222 44 6666 88 X 25\n').replace('# Quints', '# Five');
    const next = applyCardText(card, parseCardText(text));
    expect(next.hands).toHaveLength(card.hands.length + 1);
    expect(next.hands.slice(1).map((h) => h.id)).toEqual(card.hands.map((h) => h.id));
    expect(validateCard(next).ok).toBe(true);
  });

  it('keeps a card without a name in one piece', () => {
    const card = { ...EXAMPLE_CARD, name: '', author: 'Rose' };
    const back = applyCardText(card, parseCardText(formatCardText(card)));
    expect(back.sections).toEqual(card.sections);
    expect(back.author).toBe('Rose');
  });
});
