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
/** A press that ends on its own slot within this distance was meant as a tap. */
const SHAKY = 20;
/** The click belonging to a press comes within this many ms of its end. */
const QUIET = 500;
/** Width of the strip along both screen edges where iOS listens for its back swipe. */
const EDGE = 24;
const atEdge = (x: number) => x < EDGE || x > window.innerWidth - EDGE;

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
  canThrow?: (tile: TileId, x: number, y: number) => boolean;
  /** Told while a tile is held over the felt, so the felt can invite the drop. */
  onHover?: (tile: TileId | null) => void;
  /** What throwing a tile does, for screen readers: 'Let go to discard 3 Bam'. */
  throwHint?: string;
}

interface Drag {
  tile: TileId;
  from: number;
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
    // Measure everything first, then animate: mixing the two makes the browser lay out again for every tile.
    const moved: { tile: HTMLElement; dx: number; dy: number }[] = [];
    const duration = parseFloat(getComputedStyle(rack).getPropertyValue('--t-move'));
    for (const tile of rack.querySelectorAll<HTMLElement>('[data-slot] > .tile')) {
      const id = tile.dataset.tileId ?? '';
      const slot = tile.parentElement!.getBoundingClientRect();
      const place = { x: slot.left - frame.left, y: slot.top - frame.top };
      places.set(id, place);
      const from = old.places.get(id);
      if (!from || old.width !== frame.width || !(duration > 1)) continue;
      const [dx, dy] = [from.x - place.x, from.y - place.y];
      if (dx || dy) moved.push({ tile, dx, dy });
    }
    for (const { tile, dx, dy } of moved) {
      tile.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    before.current = { width: frame.width, places };
  }, [root, slots]);
}

/** The player's own tiles on a two-tier wooden rack. Tap a tile, or drag it: along the rack to rearrange, up to throw. */
export function Rack(props: RackProps) {
  const { slots, selected = NONE, marked = NONE, dimmed = NONE, fresh = NONE, away = NONE, onTap, onMove } = props;
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Finger position while dragging; moves the ghost without a render. */
  const at = useRef({ x: 0, y: 0 });
  const ghost = useRef<HTMLDivElement>(null);
  const place = () => `calc(${at.current.x}px - 50%) calc(${at.current.y}px - 78%)`;
  /** Until then a click only repeats a press that was already dealt with. */
  const quietUntil = useRef(0);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => {
    const rack = root.current;
    // iOS reads a drag from the screen edge as 'back'. A touch taken over here never gets that far (nor becomes a click).
    if (!rack || !('standalone' in navigator)) return;
    const guard = (event: TouchEvent) => {
      if (atEdge(event.touches[0].clientX) && event.cancelable) event.preventDefault();
    };
    rack.addEventListener('touchstart', guard, { passive: false });
    return () => rack.removeEventListener('touchstart', guard);
  }, []);
  useSlidingTiles(root, slots);

  const press = (event: ReactPointerEvent<HTMLElement>, tile: TileId, from: number) => {
    if (event.button !== 0 || !event.isPrimary) return;
    stop.current?.(); // a drag whose end never arrived
    quietUntil.current = 0;
    const start = { x: event.clientX, y: event.clientY };
    const pointer = event.pointerId;
    const width = event.currentTarget.getBoundingClientRect().width;
    const rack = root.current!;
    // Fingers: read the tap from the end of the press. Chrome drops the click right after a flick, and the edge guard
    // above stops it too.
    const touch = event.pointerType === 'touch';
    let current: Drag | null = null;
    let line = 0;
    let centres: { slot: number; x: number; y: number }[] = [];
    // Once per drag: nothing in the rack moves while a tile is held.
    const measure = () => {
      line = rack.getBoundingClientRect().top - THROW_LINE;
      centres = [...rack.querySelectorAll<HTMLElement>('[data-slot]')].map((element) => {
        const box = element.getBoundingClientRect();
        return { slot: Number(element.dataset.slot), x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
    };

    const targetAt = (x: number, y: number): Drag['over'] => {
      const { onThrow: throwTile, canThrow } = latest.current;
      if (y < line) return throwTile && (canThrow?.(tile, x, y) ?? true) ? 'out' : null;
      let best: number | null = null;
      let distance = Infinity;
      for (const centre of centres) {
        const d = Math.hypot(x - centre.x, y - centre.y);
        if (d < distance) [best, distance] = [centre.slot, d];
      }
      return distance < width * 1.4 ? best : null;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (!current && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_START) return;
      if (!current) measure();
      at.current = { x: e.clientX, y: e.clientY };
      if (ghost.current) ghost.current.style.translate = place();
      const over = targetAt(e.clientX, e.clientY);
      if (current?.over === over) return;
      current = { tile, from, width, over };
      setDrag(current);
      latest.current.onHover?.(over === 'out' ? tile : null);
    };
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      stop.current?.();
      if (e.type === 'pointercancel') return;
      if (current || touch) quietUntil.current = performance.now() + QUIET;
      const slid = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      // A shaky tap is still a tap.
      if (current ? current.over === from && slid < SHAKY : touch) {
        latest.current.onTap?.(tile);
      } else if (current?.over === 'out') latest.current.onThrow?.(tile);
      else if (current && current.over !== null) {
        // The rack may have changed under the finger: look the tile up again.
        const slot = latest.current.slots.indexOf(tile);
        if (slot >= 0 && slot !== current.over) latest.current.onMove(slot, current.over);
      }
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
            if (performance.now() > quietUntil.current) onTap?.(tile);
          }}
        />
      </span>
    );
  };

  const tiers: Slot[][] = [];
  if (slots.length === TIER + 1) tiers.push([...slots]);
  else for (let i = 0; i < slots.length; i += TIER) tiers.push(slots.slice(i, i + TIER));
  // A 15th tile (never in a standard game) squeezes into the last tier instead of starting a third.
  if (tiers.length > 2) tiers.splice(1, tiers.length - 1, slots.slice(TIER));

  return (
    <div ref={root} data-anchor="rack" className={`tbl-rack${slots.length === TIER + 1 ? ' is-eight' : ''}${drag ? ' is-dragging' : ''}`} role="group" aria-label="Your rack">
      {tiers.map((tier, t) => (
        <div key={t} className="tbl-tier">
          {tier.map((tile, i) => cell(tile, t * TIER + i))}
        </div>
      ))}
      {drag && (
        <div
          className={`tbl-drag${drag.over === 'out' ? ' is-out' : ''}`}
          ref={ghost}
          style={{ translate: place(), ['--tw' as string]: `${drag.width * 1.3}px` }}
          aria-hidden="true"
        >
          <Tile kind={kindOf(drag.tile)} id={drag.tile} />
        </div>
      )}
      <span className="ui-sr" aria-live="polite">
        {drag && drag.over === 'out' ? `Let go to ${props.throwHint ?? 'discard'} ${tileName(drag.tile)}` : ''}
      </span>
    </div>
  );
}
