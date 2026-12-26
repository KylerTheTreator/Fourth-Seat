import { useDeferredValue, useMemo, useRef, useState } from 'react';
import type { Card } from '../../card';
import { Button, Sheet } from '../../ui';
import { applyCardText, formatCardText, parseCardText } from './cardText';
import type { TextProblem } from './cardText';
import { ProblemList } from './ImportScreen';
import { SyntaxHelp } from './SyntaxHelp';
import { plural } from './parts';

/** The whole card as editable text: the fast way with a keyboard, and for pasting many hands at once. */
export function TextSheet({
  card,
  draft,
  onDraft,
  onApply,
  onClose,
}: {
  card: Card;
  /** Text left behind when the sheet was closed without saving. */
  draft: string | null;
  onDraft: (text: string | null) => void;
  onApply: (card: Card) => void;
  onClose: () => void;
}) {
  const original = useMemo(() => formatCardText(card), [card]);
  const [help, setHelp] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const text = draft ?? original;
  const settled = useDeferredValue(text);
  const { hands, problems } = useMemo(() => parseCardText(settled), [settled]);
  const leftOut = problems.filter((p) => p.skipped);
  const unfinished = problems.filter((p) => !p.skipped);
  const skipped = leftOut.length;

  const jump = (problem: TextProblem) => {
    const lines = text.split('\n');
    const start = lines.slice(0, problem.line - 1).reduce((n, l) => n + l.length + 1, 0);
    const end = start + (lines[problem.line - 1]?.length ?? 0);
    const area = box.current;
    if (!area) return;
    area.focus();
    area.setSelectionRange(start, end);
    area.scrollTop = (problem.line - 3) * parseFloat(getComputedStyle(area).lineHeight);
  };

  return (
    <Sheet
      open
      tall
      onClose={onClose}
      title="Card as text"
      subtitle={`${plural(hands.length, 'hand')}${skipped ? `, ${plural(skipped, 'line')} left out` : ''}${unfinished.length ? `, ${unfinished.length} unfinished` : ''}`}
      className="cards-text-sheet"
      footer={
        <>
          <Button onClick={() => setHelp(true)}>How to type</Button>
          <Button
            variant="primary"
            disabled={text === original}
            onClick={() => {
              onApply(applyCardText(card, parseCardText(text)));
              onDraft(null);
              onClose();
            }}
          >
            {skipped ? `Save without ${plural(skipped, 'line')}` : 'Save'}
          </Button>
        </>
      }
    >
      <textarea
        ref={box}
        className="cards-input cards-code"
        aria-label="Card text"
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        value={text}
        onChange={(e) => onDraft(e.target.value === original ? null : e.target.value)}
      />
      {problems.length > 0 && (
        <div className="cards-found">
          {skipped > 0 && (
            <>
              <h3>Will be left out</h3>
              <ProblemList problems={leftOut} onPick={jump} />
            </>
          )}
          {unfinished.length > 0 && (
            <>
              <h3>Saved, but unfinished</h3>
              <ProblemList problems={unfinished} onPick={jump} />
            </>
          )}
        </div>
      )}
      <SyntaxHelp open={help} onClose={() => setHelp(false)} />
    </Sheet>
  );
}
