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
/** Neighbouring tiles share one hole. */
function merge(boxes: Box[]): Box[] {
  const out: Box[] = [];
  for (const b of [...boxes].sort((p, q) => p.y - q.y || p.x - q.x)) {
    const near = out.find((o) => Math.abs(o.y - b.y) < 6 && Math.abs(o.h - b.h) < 6 && b.x - (o.x + o.w) < 8 && b.x >= o.x);
    if (near) near.w = Math.max(near.w, b.x + b.w - near.x);
    else out.push({ ...b });
  }
  return out;
}

/** Follows the targets while tiles move. */
export function useSpotlight(root: RefObject<HTMLElement | null>, glow: Glow | undefined, table: ScriptedTable | null): Box[] {
  const [boxes, setBoxes] = useState<Box[]>([]);
  useEffect(() => {
    if (!glow || !table) {
      setBoxes([]);
      return;
    }
    let last = '';
    let shown = false;
    const measure = () => {
      if (!root.current) return;
      const found = targets(root.current, glow, table);
      // The results scroll: bring the part we talk about into view, once.
      if (!shown && found.length > 0) {
        shown = true;
        const { top, bottom } = found[0].getBoundingClientRect();
        if (top < 0 || bottom > window.innerHeight) found[0].scrollIntoView({ block: 'center' });
      }
      const next = merge(
        found
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0)
          .map((r) => ({ x: Math.round(r.x) - PAD, y: Math.round(r.y) - PAD, w: Math.round(r.width) + 2 * PAD, h: Math.round(r.height) + 2 * PAD })),
      );
      const key = JSON.stringify(next);
      if (key !== last) setBoxes(next);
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
  return boxes;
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

