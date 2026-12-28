import { useEffect, useState } from 'react';
import { playSound } from '../feedback';
import { plural } from './describe';

const RADIUS = 22;
const LENGTH = 2 * Math.PI * RADIUS;

/** Countdown ring for a waiting discard. `quiet`: the player has nothing to decide any more, so the last seconds do not tick. */
export function Timer({ endsAt, durationMs, quiet = false }: { endsAt: number; durationMs: number; quiet?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [endsAt]);
  const left = Math.max(0, endsAt - now);
  const share = durationMs > 0 ? Math.min(1, left / durationMs) : 0;
  const seconds = Math.ceil(left / 1000);
  const closing = seconds >= 1 && seconds <= 3;
  useEffect(() => {
    if (closing && !quiet) playSound('tick');
  }, [closing, seconds, quiet]);
  return (
    <span className="tbl-timer ui-num" role="timer" aria-label={`${plural(seconds, 'second')} left`}>
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r={RADIUS} />
        <circle className="is-left" cx="26" cy="26" r={RADIUS} strokeDasharray={`${share * LENGTH} ${LENGTH}`} />
      </svg>
      {seconds}
    </span>
  );
}
