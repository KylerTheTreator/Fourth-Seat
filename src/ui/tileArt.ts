/** Maps tiles to the symbols in src/assets/tiles/sprite.svg and puts that sprite in the page. */
import { idsOfKind, tileInfo } from '../core';
import type { TileId, TileKind } from '../core';
import sprite from '../assets/tiles/sprite.svg?raw';

/** Symbol id for a tile; null = face down. Flowers have eight drawings: pass the physical id to pick one. */
export function tileSymbol(kind: TileKind | null, id?: TileId): string | null {
  if (kind === null) return 'tile-back';
  const info = tileInfo(kind);
  switch (info.type) {
    case 'suited':
      return `tile-${info.suit}-${info.number}`;
    case 'wind':
      return `tile-wind-${info.wind.toLowerCase()}`;
    case 'dragon':
      return `tile-dragon-${info.dragon}`;
    case 'flower': {
      const first = idsOfKind('F')[0];
      return `tile-flower-${id === undefined ? 1 : ((id - first) % 8) + 1}`;
    }
    case 'joker':
      return 'tile-joker';
    case 'blank':
      return null; // a bare ivory face, as on a real blank
  }
}

let injected = false;

/** Inline the sprite once. Inlined (not linked) art is what lets the theme's ink variables reach it. */
export function ensureTileSprite(): void {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  holder.setAttribute('aria-hidden', 'true');
  holder.innerHTML = sprite;
  document.body.prepend(holder);
}
