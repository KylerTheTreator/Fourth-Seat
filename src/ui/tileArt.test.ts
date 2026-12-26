import { describe, expect, it } from 'vitest';
import { ALL_KINDS, idsOfKind } from '../core';
import sprite from '../assets/tiles/sprite.svg?raw';
import { tileSymbol } from './tileArt';

describe('tileSymbol', () => {
  it('names a symbol that exists in the sprite for every kind', () => {
    for (const kind of [...ALL_KINDS, null]) {
      const symbol = tileSymbol(kind);
      if (kind === 'X') expect(symbol).toBeNull();
      else expect(sprite).toContain(`id="${symbol}"`);
    }
  });

  it('gives the eight physical flowers eight drawings', () => {
    const drawings = new Set(idsOfKind('F').map((id) => tileSymbol('F', id)));
    expect(drawings.size).toBe(8);
    for (const symbol of drawings) expect(sprite).toContain(`id="${symbol}"`);
  });
});
