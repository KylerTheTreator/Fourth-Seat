import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { kindOf, tileName } from '../../core';
import type { TileId } from '../../core';
import { Tile } from '../Tile';
import { TIER } from './rackOrder';
import type { Slot } from './rackOrder';

const NONE: ReadonlySet<TileId> = new Set();
/** Movement in px before a press becomes a drag. */
const DRAG_START = 9;
/** Distance above the rack at which a dragged tile counts as thrown on the felt. */
const THROW_LINE = 26;

export interface RackProps {
  slots: readonly Slot[];
  /** Lifted. */
  selected?: ReadonlySet<TileId>;
  /** Brass outline: part of the exposure being built, or suggested by the coach. */
  marked?: ReadonlySet<TileId>;
  dimmed?: ReadonlySet<TileId>;
  /** Brass dot. */
  fresh?: ReadonlySet<TileId>;
  /** Lying elsewhere for now (the Charleston tray); leaves a dashed gap. */
  away?: ReadonlySet<TileId>;
  freshHint?: string;
  onTap?: (tile: TileId) => void;
  onMove: (from: number, to: number) => void;
  /** Dropping a tile above the rack. Omit when that means nothing. */
  onThrow?: (tile: TileId) => void;
  canThrow?: (tile: TileId) => boolean;
  /** Told while a tile is held over the felt, so the felt can invite the drop. */
  onHover?: (tile: TileId | null) => void;
}

interface Drag {
  tile: TileId;
  from: number;
  x: number;
  y: number;
  width: number;
  /** Slot under the finger, 'out' above the rack, null in between. */
  over: number | 'out' | null;
}

/** Tiles that changed slot slide from the old one to the new one. */
function useSlidingTiles(root: RefObject<HTMLDivElement | null>, slots: readonly Slot[]): void {
  const before = useRef<{ width: number; places: Map<string, { x: number; y: number }> }>({ width: 0, places: new Map() });
  useLayoutEffect(() => {
    const rack = root.current;
    if (!rack) return;
    const frame = rack.getBoundingClientRect();
    const old = before.current;
    const places = new Map<string, { x: number; y: number }>();
    const duration = parseFloat(getComputedStyle(rack).getPropertyValue('--t-move'));
    for (const tile of rack.querySelectorAll<HTMLElement>('[data-slot] > .tile')) {
      const id = tile.dataset.tileId ?? '';
      const slot = tile.parentElement!.getBoundingClientRect();
      const place = { x: slot.left - frame.left, y: slot.top - frame.top };
      places.set(id, place);
      const from = old.places.get(id);
      if (!from || old.width !== frame.width || !(duration > 1)) continue;
      const [dx, dy] = [from.x - place.x, from.y - place.y];
      if (dx || dy) tile.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    before.current = { width: frame.width, places };
  }, [root, slots]);
}

/** The player's own tiles on a two-tier wooden rack. Tap a tile, or drag it: along the rack to rearrange, up to throw. */
export function Rack(props: RackProps) {
  const { slots, selected = NONE, marked = NONE, dimmed = NONE, fresh = NONE, away = NONE, onTap, onMove } = props;
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const wasDragged = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => () => stop.current?.(), []);
  useSlidingTiles(root, slots);

  const press = (event: ReactPointerEvent<HTMLElement>, tile: TileId, from: number) => {
    if (event.button !== 0 || stop.current) return;
    wasDragged.current = false;
    const start = { x: event.clientX, y: event.clientY };
    const pointer = event.pointerId;
    const width = event.currentTarget.getBoundingClientRect().width;
    const rack = root.current!;
    let current: Drag | null = null;

    const targetAt = (x: number, y: number): Drag['over'] => {
      const { onThrow: throwTile, canThrow } = latest.current;
      if (y < rack.getBoundingClientRect().top - THROW_LINE) return throwTile && (canThrow?.(tile) ?? true) ? 'out' : null;
      let best: number | null = null;
      let distance = Infinity;
      for (const element of rack.querySelectorAll<HTMLElement>('[data-slot]')) {
        const box = element.getBoundingClientRect();
        const d = Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2));
        if (d < distance) [best, distance] = [Number(element.dataset.slot), d];
      }
      return distance < width * 1.4 ? best : null;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (!current && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_START) return;
      wasDragged.current = true;
      current = { tile, from, x: e.clientX, y: e.clientY, width, over: targetAt(e.clientX, e.clientY) };
      setDrag(current);
      latest.current.onHover?.(current.over === 'out' ? tile : null);
    };
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      stop.current?.();
      if (!current || e.type === 'pointercancel') return;
      if (current.over === 'out') latest.current.onThrow?.(tile);
      else if (current.over !== null && current.over !== from) latest.current.onMove(from, current.over);
    };
    stop.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      stop.current = null;
      setDrag(null);
      latest.current.onHover?.(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const onKey = (event: KeyboardEvent, from: number) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const target = from + step;
    if (!step || target < 0 || target >= slots.length) return;
    event.preventDefault();
    // Moving remounts the tile, so render first and then find it again.
    if (event.shiftKey) flushSync(() => onMove(from, target));
    root.current?.querySelector<HTMLElement>(`[data-slot="${target}"] button`)?.focus();
  };

  const cell = (tile: Slot, index: number) => {
    const over = drag && drag.over === index && drag.from !== index;
    const className = `tbl-slot${over ? ' is-over' : ''}`;
    if (tile === null) return <span key={index} data-slot={index} className={className} />;
    if (away.has(tile)) return <span key={index} data-slot={index} className={`${className} is-away`} />;
    const isFresh = fresh.has(tile);
    return (
      <span
        key={index}
        data-slot={index}
        className={drag?.tile === tile ? `${className} is-source` : className}
        onPointerDown={(event) => press(event, tile, index)}
        onKeyDown={(event) => onKey(event, index)}
      >
        <Tile
          key={tile}
          kind={kindOf(tile)}
          id={tile}
          selected={selected.has(tile)}
          highlighted={marked.has(tile)}
          dimmed={dimmed.has(tile)}
          fresh={isFresh}
          hint={isFresh ? (props.freshHint ?? 'just drawn') : undefined}
          onClick={() => {
            if (wasDragged.current) wasDragged.current = false;
            else onTap?.(tile);
          }}
        />
      </span>
    );
  };

  const tiers: Slot[][] = [];
  for (let i = 0; i < slots.length; i += TIER) tiers.push(slots.slice(i, i + TIER));
  // A 15th tile (never in a standard game) squeezes into the last tier instead of starting a third.
  if (tiers.length > 2) tiers.splice(1, tiers.length - 1, slots.slice(TIER));

  return (
    <div ref={root} data-anchor="rack" className={`tbl-rack${drag ? ' is-dragging' : ''}`} role="group" aria-label="Your rack">
      {tiers.map((tier, t) => (
        <div key={t} className="tbl-tier">
          {tier.map((tile, i) => cell(tile, t * TIER + i))}
        </div>
      ))}
      {drag && (
        <div
          className={`tbl-drag${drag.over === 'out' ? ' is-out' : ''}`}
          style={{ left: drag.x, top: drag.y, ['--tw' as string]: `${drag.width * 1.3}px` }}
          aria-hidden="true"
        >
          <Tile kind={kindOf(drag.tile)} id={drag.tile} />
        </div>
      )}
      <span className="ui-sr" aria-live="polite">
        {drag && drag.over === 'out' ? `Let go to discard ${tileName(drag.tile)}` : ''}
      </span>
    </div>
  );
}
