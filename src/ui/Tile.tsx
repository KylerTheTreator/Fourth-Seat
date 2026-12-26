import { memo, useInsertionEffect } from 'react';
import { kindName } from '../core';
import type { TileId, TileKind } from '../core';
import { ensureTileSprite, tileSymbol } from './tileArt';

export interface TileProps {
  /** null = face down. */
  kind: TileKind | null;
  /**
   * xs: exposures/discards of others, sm: discards and card editor, md: rack, lg: emphasis. Default md.
   * A container that sets the CSS variable --tw decides the width instead (rows of tiles that must fit do this).
   */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Physical tile: picks one of the eight flower drawings and is exposed as data-tile-id. */
  id?: TileId;
  /** Lifted, with a brass outline. */
  selected?: boolean;
  dimmed?: boolean;
  /** Just drawn, or suggested by the coach: a glowing brass outline. Also marks a tile you can act on. */
  highlighted?: boolean;
  /** Just drawn or received: a brass dot above the tile. */
  fresh?: boolean;
  /** Thinner edge for small tiles lying on the felt. */
  flat?: boolean;
  /** When set, the tile renders as a <button>. */
  onClick?: () => void;
  disabled?: boolean;
  /** Extra words for screen readers, after the tile name: 'just drawn', 'chosen'. */
  hint?: string;
  className?: string;
}

/** The one tile component for the whole app (table, editor, tutorial). Memoised: a table holds well over 100. */
export const Tile = memo(function Tile(props: TileProps) {
  const { kind, id, size = 'md', selected, dimmed, highlighted, fresh, flat, onClick, disabled, hint, className } = props;
  useInsertionEffect(ensureTileSprite, []);
  const symbol = tileSymbol(kind, id);
  const name = kind ? kindName(kind) : 'Face-down tile';
  const label = hint ? `${name}, ${hint}` : name;
  const classes = [
    'tile',
    `tile-${size}`,
    kind === null && 'is-back',
    flat && 'is-flat',
    selected && 'is-selected',
    dimmed && 'is-dim',
    highlighted && 'is-match',
    fresh && 'is-new',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const tileId = kind !== null && id !== undefined && id >= 0 ? id : undefined;
  const art = symbol && (
    <svg aria-hidden="true" focusable="false">
      <use href={`#${symbol}`} />
    </svg>
  );
  if (onClick) {
    return (
      <button type="button" data-tile-id={tileId} className={classes} aria-label={label} aria-pressed={selected} disabled={disabled} onClick={onClick}>
        {art}
      </button>
    );
  }
  return (
    <span data-tile-id={tileId} className={classes} role="img" aria-label={label}>
      {art}
    </span>
  );
});
