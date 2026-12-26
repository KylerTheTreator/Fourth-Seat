/** Darkens the table except for the parts a step is about. Purely visual: it never catches taps. */
import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { kindOf } from '../../core';
import type { Anchor, Glow } from './lessons';
import { kinds } from './rig';
import type { ScriptedTable } from './scriptedTable';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Parts of the table that have no `data-anchor` of their own yet. */
const STAND_INS: Partial<Record<Anchor, string>> = { 'call-options': '.tbl-options', 'winning-hand': '.tbl-won', payments: '.tbl-score' };

/** What the player is working with: the rack, the Charleston tray, the call panel. */
const OWN = '[data-anchor="rack"], .tbl-tray:not(.is-question), .tbl-prompt';

export interface Spot {
  /** What the step is about. */
  lit: Box[];
  /** The same without the discarded tile, which is only there to look at. */
  tap: Box[];
  /** Better not covered either. */
  own: Box[];
}
const DARK: Spot = { lit: [], tap: [], own: [] };

const boxOf = (e: Element, pad: number): Box => {
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.x) - pad, y: Math.round(r.y) - pad, w: Math.round(r.width) + 2 * pad, h: Math.round(r.height) + 2 * pad };
};
/** The scrolling part of the table that holds it (the results), or the screen. */
const windowOf = (e: Element): { top: number; bottom: number } =>
  e.closest('.tbl-results-scroll')?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
/** The part of a box that is not scrolled out of sight. */
const clip = (b: Box, { top, bottom }: { top: number; bottom: number }): Box => {
  const y = Math.max(b.y, Math.round(top));
  return { ...b, y, h: Math.max(0, Math.min(b.y + b.h, Math.round(bottom)) - y) };
};
const visible = (e: Element): boolean => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** Elements a glow points at. Anything not on screen is simply left out. */
function targets(root: HTMLElement, glow: Glow, table: ScriptedTable): Element[] {
  const { rack, seats } = table.view;
  const all = (selector: string): Element[] => [...root.querySelectorAll(selector)];
  const wanted = kinds(glow.tiles ?? '');
  const ids = rack.filter((t) => wanted.includes(kindOf(t)) || (glow.received && table.lastReceived.includes(t)));
  const out = ids.flatMap((t) => all(`[data-anchor="rack"] [data-tile-id="${t}"]`));
  if (glow.exposed) {
    const kindsThere = kinds(glow.exposed.tiles);
    const tiles = seats[glow.exposed.seat].exposures.flatMap((e) => e.tiles).filter((t) => kindsThere.includes(kindOf(t)));
    out.push(...tiles.flatMap((t) => all(`[data-tile-id="${t}"]`)));
  }
  for (const anchor of glow.anchors ?? []) {
    const named = all(`[data-anchor="${anchor}"]`);
    const standIn = STAND_INS[anchor];
    out.push(...(named.length > 0 || !standIn ? named : all(standIn)));
  }
  return out;
}

const PAD = 4;
/** Neighbouring tiles share one hole; so do the overlapping ones in a side player's column. */
function merge(boxes: Box[]): Box[] {
  const out: Box[] = [];
  for (const b of [...boxes].sort((p, q) => p.y - q.y || p.x - q.x)) {
    const near = out.find((o) => Math.abs(o.y - b.y) < 6 && Math.abs(o.h - b.h) < 6 && b.x - (o.x + o.w) < 8 && b.x >= o.x);
    const above = out.find((o) => Math.abs(o.x - b.x) < 6 && Math.abs(o.w - b.w) < 6 && b.y < o.y + o.h - 2 * PAD);
    if (near) near.w = Math.max(near.w, b.x + b.w - near.x);
    else if (above) above.h = Math.max(above.h, b.y + b.h - above.y);
    else out.push({ ...b });
  }
  return out;
}

/** Follows the targets while tiles move. */
export function useSpotlight(root: RefObject<HTMLElement | null>, glow: Glow | undefined, table: ScriptedTable | null): Spot {
  const [spot, setSpot] = useState(DARK);
  useEffect(() => {
    if (!table) {
      setSpot(DARK);
      return;
    }
    let last = '';
    let shown = false;
    const measure = () => {
      if (!root.current) return;
      const found = glow ? targets(root.current, glow, table) : [];
      // The results scroll: bring the part we talk about into view, once.
      if (!shown && found.length > 0) {
        shown = true;
        const { top, bottom } = found[0].getBoundingClientRect();
        const seen = windowOf(found[0]);
        if (top < seen.top || bottom > seen.bottom) found[0].scrollIntoView({ block: 'end' });
      }
      const boxes = (parts: Element[]) => merge(parts.filter(visible).map((e) => clip(boxOf(e, PAD), windowOf(e))));
      const next: Spot = {
        lit: boxes(found),
        tap: boxes(found.filter((e) => !e.matches('[data-anchor="last-discard"]'))),
        own: [...root.current.querySelectorAll(OWN)].filter(visible).map((e) => boxOf(e, 0)),
      };
      const key = JSON.stringify(next);
      if (key !== last) setSpot(next);
      last = key;
    };
    measure();
    const timer = setInterval(measure, 150);
    window.addEventListener('resize', measure);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', measure);
    };
  }, [root, glow, table]);
  return spot;
}

/** `act`: the lit parts are to be tapped. They get the brass outline, which means just that all over the app. */
export function Spotlight({ boxes, act }: { boxes: readonly Box[]; act: boolean }) {
  if (boxes.length === 0) return null;
  const hole = (b: Box, i: number, className?: string) => (
    <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={8} className={className} />
  );
  return (
    <svg className="tut-spotlight" aria-hidden="true">
      <defs>
        <mask id="tut-holes">
          <rect width="100%" height="100%" fill="#fff" />
          {boxes.map((b, i) => hole(b, i))}
        </mask>
      </defs>
      <rect width="100%" height="100%" className="tut-shade" mask="url(#tut-holes)" />
      {boxes.map((b, i) => hole(b, i, act ? 'tut-ring tut-ring-act' : 'tut-ring'))}
    </svg>
  );
}

