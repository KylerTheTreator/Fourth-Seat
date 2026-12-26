import { describe, expect, it } from 'vitest';
import { EXAMPLE_CARD } from '../../card/fixtures';
import { parseHash } from '../../shared';
import { cardFileName, decodeCard, encodeCard, extractCode, shareUrl } from './share';

const card = { ...EXAMPLE_CARD, id: 'user:abc', name: 'Test ✓ card', description: '2026' };
const big = {
  ...card,
  hands: Array.from({ length: 60 }, (_, i) => ({ ...EXAMPLE_CARD.hands[i % 3], id: `h${i}`, value: 25 + i })),
};

describe('share codes', () => {
  it('joins a wrapped code, and is quick with a very long run of spaces', async () => {
    expect(extractCode('see amj1z.AB\r\n  CD-E\n_F "end"')).toBe('amj1z.ABCD-E_F');
    expect(extractCode('amj1z.AB CD !x yz')).toBe('amj1z.ABCD');
    expect(extractCode('amj1z.AB CD', false)).toBe('amj1z.AB');
    const started = performance.now();
    expect(await decodeCard(`amj1z.A${' '.repeat(390_000)}!`)).toMatchObject({ ok: false });
    expect(performance.now() - started).toBeLessThan(1_000);
  });
  it('refuses a card no game would accept', async () => {
    const wild = [
      ...(['a', 'b', 'c'] as const).map((suit) => ({ size: 1, tile: { t: 'number', suit, n: { v: 'x' } } })),
      ...(['any1', 'any2', 'any3', 'any4'] as const).map((wind) => ({ size: 1, tile: { t: 'wind', wind } })),
      ...(['any1', 'any2', 'any3'] as const).map((dragon) => ({ size: 2, tile: { t: 'dragon', dragon } })),
      { size: 1, tile: { t: 'flower' } },
    ];
    const hands = Array.from({ length: 20 }, (_, i) => ({ ...EXAMPLE_CARD.hands[0], id: `h${i}`, groups: wild }));
    expect(await decodeCard(JSON.stringify({ ...card, hands }))).toMatchObject({ ok: false, error: expect.stringContaining('too many hands') });
  });

  it('round-trips through code, link and JSON', async () => {
    const code = await encodeCard(card);
    expect(code).toMatch(/^amj1z\.[\w-]+$/);
    const link = shareUrl(code, 'https://example.github.io/mahjong/#/cards');
    expect(link).toBe(`https://example.github.io/mahjong/#/import/${code}`);
    expect(parseHash(new URL(link).hash)).toEqual({ name: 'importCard', code });
    const wrapped = `Try my card:\n${code.slice(0, 30)}\n${code.slice(30)}`;
    const chat = `Here it is: ${link}\nSee you Tuesday at 7!`;
    for (const input of [chat, code, link, wrapped, JSON.stringify(card, null, 2)]) {
      expect(await decodeCard(input)).toEqual({ ok: true, card, problems: [] });
    }
  });
  it('keeps a 60-hand card short', async () => {
    const code = await encodeCard(big);
    expect(code.length).toBeLessThan(3000);
    expect(await decodeCard(code)).toEqual({ ok: true, card: big, problems: [] });
  });
  it('rejects junk without throwing', async () => {
    const code = await encodeCard(card);
    const junk = ['', 'hello', 'amj1z.!!!!', code.slice(0, 20), 'amj1j.aGVsbG8', '{"schemaVersion":1}', '{oops', 'x'.repeat(500_000)];
    for (const input of junk) {
      const result = await decodeCard(input);
      expect(result.ok, input.slice(0, 40)).toBe(false);
    }
  });
  it('refuses a decompression bomb', async () => {
    const stream = new Blob([new Uint8Array(5_000_000)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = '';
    for (const byte of packed) binary += String.fromCharCode(byte);
    const result = await decodeCard(`amj1z.${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_')}`);
    expect(result.ok).toBe(false);
  });
  it('reads plain card text and says which lines are bad', async () => {
    const result = await decodeCard('Card: Ours\nBy: Rose\n# Evens\nFF 2222 44 6666 88 X 25\nFF 22Q X 25');
    expect(result).toMatchObject({ ok: true, card: { name: 'Ours', author: 'Rose' }, problems: [{ line: 5, skipped: true }] });
  });
  it('refuses a card built to freeze the app', async () => {
    const tile = [
      { t: 'number', suit: 'a', n: { v: 'x' } }, { t: 'number', suit: 'b', n: { v: 'y' } }, { t: 'wind', wind: 'any1' },
      { t: 'wind', wind: 'any2' }, { t: 'wind', wind: 'any3' }, { t: 'dragon', dragon: 'any1' }, { t: 'dragon', dragon: 'any2' },
    ];
    const groups = tile.map((t) => ({ size: 2, tile: t }));
    const hands = Array.from({ length: 200 }, (_, i) => ({ id: `h${i}`, section: 's', value: 25, concealed: false, groups }));
    const evil = { schemaVersion: 1, id: 'user:e', name: 'Evil', sections: [{ id: 's', name: 'S' }], hands };
    const started = performance.now();
    expect((await decodeCard(JSON.stringify(evil))).ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
  });
  it('extracts codes and names files', () => {
    expect(extractCode('  https://x/#/import/amj1z.ab-_cd  ')).toBe('amj1z.ab-_cd');
    expect(cardFileName(card)).toBe('test-card.json');
    expect(cardFileName({ ...card, name: '✓' })).toBe('mahjong-card.json');
  });
});
