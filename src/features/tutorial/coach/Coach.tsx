/** The in-game coach: one line of advice, "Why?" and the hands you are closest to. Never covers the rack. */
import { useEffect, useMemo, useState } from 'react';
import type { TableSnapshot } from '../../../session';
import { HandNotationLine } from '../../../ui';
import { memoryFor } from './memory';
import type { Selection } from './memory';
import { handById } from './read';

export interface CoachProps {
  /** Rendered only when snapshot.view is not null. */
  snapshot: TableSnapshot;
  /** Highlight these rack tile ids on the table. */
  onSuggest: (tiles: number[]) => void;
  /** Lifted rack tiles, when the table reports them: adds "careful, that helps you" warnings. */
  selection?: Selection;
}

/** Survives the panel coming and going between private screens. */
let hidden = false;

export function Coach(props: CoachProps) {
  return props.snapshot.view === null ? null : <Panel {...props} />;
}

function Panel({ snapshot, onSuggest, selection }: CoachProps) {
  const [open, setOpen] = useState(false);
  const [away, setAway] = useState(hidden);
  // The memory returns the same advice object until something that matters has changed.
  const advice = useMemo(() => memoryFor(snapshot.viewer ?? 0).advise(snapshot, selection), [snapshot, selection]);
  const { hint, targets } = advice;

  const marked = away ? '' : advice.tiles.join(' ');
  useEffect(() => {
    if (!marked) return;
    onSuggest(marked.split(' ').map(Number));
    return () => onSuggest([]);
    // onSuggest may be a new function on every render of the table; only the tiles matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marked]);

  const hide = (next: boolean) => {
    hidden = next;
    setAway(next);
    setOpen(false);
  };

  if (away) {
    return (
      <button type="button" className="tut-coach-tab" onClick={() => hide(false)}>
        Coach
      </button>
    );
  }
  return (
    <aside className={`tut-coach tut-${hint.tone}`} aria-label="Coach">
      <button type="button" className="tut-coach-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span aria-live="polite">{hint.text}</span>
        <span className="tut-coach-more">{open ? 'Less' : 'Why?'}</span>
      </button>
      {open && (
        <div className="tut-coach-body">
          <p>{hint.why}</p>
          {targets.length > 0 && (
            <>
              <h3>Your closest hands</h3>
              <ul>
                {targets.map((t) => {
                  const hand = handById(snapshot.card, t.handId);
                  return (
                    <li key={t.handId}>
                      {hand && <HandNotationLine hand={hand} />}
                      <span className="tut-away">
                        {t.away === 0 ? 'Mahjong' : `${t.away} away`}, {t.concealed ? 'concealed' : 'exposed'}
                      </span>
                      {t.needs && <small>Needs {t.needs}</small>}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <button type="button" className="tut-btn tut-btn-quiet" onClick={() => hide(true)}>
            Hide coach
          </button>
        </div>
      )}
    </aside>
  );
}
