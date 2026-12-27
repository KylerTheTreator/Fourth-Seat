import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { RATING_NAMES } from './ratings';
import type { ReviewMove } from './types';

/** Every move as a coloured bar: the worse the move, the taller the bar. Tap or slide to go there. */
export function Timeline({ moves, at, onPick }: { moves: readonly ReviewMove[]; at: number | null; onPick: (move: number) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  const pick = (event: PointerEvent) => {
    const box = strip.current!.getBoundingClientRect();
    const i = Math.floor(((event.clientX - box.left) / box.width) * moves.length);
    const next = Math.max(0, Math.min(moves.length - 1, i));
    if (next !== at) onPick(next);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const now = at ?? -1;
    const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, Home: 0, End: moves.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    if (moves[to]) onPick(to);
  };
  return (
    <div
      ref={strip}
      className="rev-strip"
      role="slider"
      tabIndex={0}
      aria-label="Your moves"
      aria-valuemin={1}
      aria-valuemax={moves.length}
      aria-valuenow={(at ?? 0) + 1}
      aria-valuetext={at === null ? 'Summary' : `Move ${at + 1}, ${RATING_NAMES[moves[at].rating]}`}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pick(event);
      }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && pick(event)}
      onKeyDown={onKeyDown}
    >
      {moves.map((move, i) => (
        <i key={i} className={`is-${move.rating}${i === at ? ' is-now' : ''}${i > 0 && move.part !== 'charleston' && moves[i - 1].part === 'charleston' ? ' is-play' : ''}`} />
      ))}
    </div>
  );
}
