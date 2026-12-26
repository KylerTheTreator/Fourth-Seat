import { kindName } from '../core';
import type { TileKind } from '../core';

export interface TileProps {
  /** null = face down. */
  kind: TileKind | null;
  /** xs: exposures/discards of others, sm: discards and card editor, md: rack, lg: emphasis. Default md. */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  selected?: boolean;
  dimmed?: boolean;
  /** Just drawn, or suggested by the coach. */
  highlighted?: boolean;
  /** When set, the tile renders as a <button>. */
  onClick?: () => void;
  className?: string;
}

/** The one tile component for the whole app (table, editor, tutorial). TODO(UI): original SVG art. */
export function Tile({ kind, selected, onClick, className }: TileProps) {
  const label = kind ? kindName(kind) : 'Face-down tile';
  if (onClick) {
    return (
      <button type="button" className={className} aria-label={label} aria-pressed={selected} onClick={onClick}>
        {kind ?? '?'}
      </button>
    );
  }
  return (
    <span className={className} role="img" aria-label={label}>
      {kind ?? '?'}
    </span>
  );
}
