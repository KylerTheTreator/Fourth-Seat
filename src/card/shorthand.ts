/**
 * Compact shorthand for the bundled cards, expanded once to the plain JSON schema:
 *   F3        three Flowers              NEWS      four joined singles
 *   a2*4      four 2s in suit a          a[2468]   joined singles in suit a
 *   ax+1*3    three of (x + 1) in suit a (also y)  ax[4]   joined singles x, x + 1, x + 2, x + 3 in suit a
 *   aD*4      dragon matching suit a     D1*4      any dragon (D2, D3: other ones)      Rd Gd  named dragons
 *   N*3       three Norths               W1*4      any wind (W2 ...: other ones)        0*3    Soap as zero
 * Every "any" choice follows the placeholder rule in types.ts.
 */
import type { TileNumber, Wind } from '../core';
import type { Card, CardHand, DragonVar, GroupSize, HandGroup, NumberVar, SuitVar, TilePattern, WindVar } from './types';

function tileOf(code: string): TilePattern {
  let m: RegExpExecArray | null;
  if (code === 'F') return { t: 'flower' };
  if (code === '0') return { t: 'zero' };
  if (code === 'Rd') return { t: 'dragon', dragon: 'red' };
  if (code === 'Gd') return { t: 'dragon', dragon: 'green' };
  if (/^[NEWS]$/.test(code)) return { t: 'wind', wind: code as Wind };
  if ((m = /^W([1-4])$/.exec(code))) return { t: 'wind', wind: `any${m[1]}` as WindVar };
  if ((m = /^D([1-3])$/.exec(code))) return { t: 'dragon', dragon: `any${m[1]}` as DragonVar };
  if ((m = /^([abc])D$/.exec(code))) return { t: 'dragon', suit: m[1] as SuitVar };
  if ((m = /^([abc])([1-9])$/.exec(code))) return { t: 'number', suit: m[1] as SuitVar, n: Number(m[2]) as TileNumber };
  if ((m = /^([abc])([xy])(?:\+([1-8]))?$/.exec(code))) {
    const v = m[2] as NumberVar;
    return { t: 'number', suit: m[1] as SuitVar, n: m[3] ? { v, plus: Number(m[3]) } : { v } };
  }
  throw new Error(`Bad tile code: ${code}`);
}

const joined = (codes: readonly string[]): HandGroup[] =>
  codes.map((c, i) => ({ size: 1, tile: tileOf(c), ...(i > 0 ? { joined: true } : {}) }));

export function line(text: string): HandGroup[] {
  return text.split(' ').flatMap((token) => {
    if (token === 'NEWS') return joined([...token]);
    const singles = /^([abc])\[([1-9]+)\]$/.exec(token);
    if (singles) return joined([...singles[2]].map((n) => singles[1] + n));
    const run = /^([abc]x)\[([2-9])\]$/.exec(token);
    if (run) return joined(Array.from({ length: Number(run[2]) }, (_, i) => run[1] + (i > 0 ? `+${i}` : '')));
    const group = /^(F(?=\d$)|.+(?=\*))\*?([1-6])$/.exec(token);
    if (!group) throw new Error(`Bad group: ${token}`);
    return [{ size: Number(group[2]) as GroupSize, tile: tileOf(group[1]) }];
  });
}

export type Row = [id: string, type: 'X' | 'C', value: number, line: string, note?: string, numberIn?: CardHand['numberIn']];

export type SectionRows = [id: string, name: string, rows: Row[]];

/** Builds a card from its sections; ids of sections and hands must be unique within the card. */
export function cardFrom(info: Pick<Card, 'id' | 'name' | 'description'>, sections: readonly SectionRows[]): Card {
  return {
    schemaVersion: 1,
    id: info.id,
    name: info.name,
    author: 'American Mahjong app',
    description: info.description,
    sections: sections.map(([id, name]) => ({ id, name })),
    hands: sections.flatMap(([section, , rows]) =>
      rows.map(([id, type, value, text, note, numberIn]): CardHand => ({
        id, section, groups: line(text), value, concealed: type === 'C',
        ...(numberIn ? { numberIn } : {}), ...(note ? { note } : {}),
      })),
    ),
  };
}
