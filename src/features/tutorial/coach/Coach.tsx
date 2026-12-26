/** The in-game coach: one line of advice, "Why?" and the hands you are closest to. The table has the on/off button. */
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { TableSnapshot } from '../../../session';
import { handNote } from '../../../card';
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

export function Coach(props: CoachProps) {
  return props.snapshot.view === null ? null : <Panel key={props.snapshot.viewer} {...props} />;
}

function Panel({ snapshot, onSuggest, selection }: CoachProps) {
  const [open, setOpen] = useState(false);
  // The memory returns the same advice object until something that matters has changed.
  // Reading the whole card takes a while: the table draws its move first, the advice follows one render later. Both
  // values are deferred as one, so an interrupted render never shows the memory an older position.
  const now = useMemo(() => ({ snapshot, selection }), [snapshot, selection]);
  const shown = useDeferredValue(now);
  const advice = useMemo(() => memoryFor(shown.snapshot.viewer ?? 0).advise(shown.snapshot, shown.selection), [shown]);
  const { hint, targets } = advice;

  const marked = advice.tiles.join(' ');
  useEffect(() => {
    if (!marked) return;
    onSuggest(marked.split(' ').map(Number));
    return () => onSuggest([]);
    // onSuggest may be a new function on every render of the table; only the tiles matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marked]);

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
                      <HandNotationLine hand={t.plan} />
                      {hand && <small>{handNote(hand)}</small>}
                      <span className="tut-away">
                        {t.away === 0 ? 'Mahjong' : `${t.away} away`}, {t.concealed ? 'concealed' : 'may call'}
                      </span>
                      {t.needs && <small>Needs {t.needs}</small>}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
