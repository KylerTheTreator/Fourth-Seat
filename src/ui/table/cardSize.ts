/** How large the card panel is: its natural sizes, where a drag comes to rest, and what this device remembers. */
import { STORAGE_KEYS, loadJson, saveJson } from '../../shared';

/**
 * 'full' ends at the player's own tiles; 'short' leaves the latest discard and the middle of the table in view.
 * A number is a size of the player's own: 0 = the smallest, 1 = the largest that still shows the whole latest discard.
 */
export type CardSize = 'full' | 'short' | number;

/** In px along the way the panel slides: its height, or its width on a phone held sideways. */
export interface CardLimits {
  min: number;
  short: number;
  /** The largest size that leaves the whole latest discard in view. */
  reveal: number;
  full: number;
}

interface Room {
  /** The room the panel could take. */
  full: number;
  /** What the latest discard needs of it. */
  latest: number;
  sideways: boolean;
}

/** The section buttons and two hands; sideways, wide enough for the longest hand on one line. */
const LEAST = { upright: 212, sideways: 300 };
/** The part of the room that the short size gives back to the table. */
const TABLE = { upright: 0.3, sideways: 0.4 };
/** At least one row of earlier discards beside the latest. */
const ROW = 36;
/** This close to the short size, a released panel goes to it. */
const PULL = 18;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function cardLimits({ full, latest, sideways }: Room): CardLimits {
  const way = sideways ? 'sideways' : 'upright';
  // Where there is no room for both, the discard goes before the second hand.
  const reveal = Math.max(0, full - latest);
  const min = Math.min(LEAST[way], reveal);
  return { min, short: Math.round(clamp(full - Math.max(latest + ROW, full * TABLE[way]), min, reveal)), reveal, full };
}

export function sizeToPx(size: CardSize, { min, short, reveal, full }: CardLimits): number {
  if (size === 'full') return full;
  return size === 'short' ? short : Math.round(min + size * (reveal - min));
}

/** Where a panel let go at `px` comes to rest: never with half a discard showing. */
export function restingSize(px: number, { min, short, reveal, full }: CardLimits): CardSize {
  if (px > (reveal + full) / 2) return 'full';
  const seen = clamp(px, min, reveal);
  if (Math.abs(seen - short) <= PULL || reveal <= min) return 'short';
  return Math.round(((seen - min) / (reveal - min)) * 1000) / 1000;
}

/** One press of an arrow key: at least `STEP` px, and further where the next size is further away. */
const STEP = 32;
export function stepSize(size: CardSize, way: 1 | -1, limits: CardLimits): CardSize {
  const from = sizeToPx(size, limits);
  for (let by = STEP; by <= limits.full + STEP; by += STEP / 4) {
    const next = restingSize(clamp(from + way * by, limits.min, limits.full), limits);
    if ((sizeToPx(next, limits) - from) * way > 0) return next;
  }
  return size;
}

/** Stored data is untrusted. */
export function parseCardSize(value: unknown): CardSize {
  const size = typeof value === 'object' && value !== null && 'size' in value ? value.size : null;
  if (size === 'short') return size;
  return typeof size === 'number' && size >= 0 && size <= 1 ? size : 'full';
}

export const loadCardSize = (): CardSize => parseCardSize(loadJson(STORAGE_KEYS.cardPanel));
export const saveCardSize = (size: CardSize): boolean => saveJson(STORAGE_KEYS.cardPanel, { version: 1, size });
