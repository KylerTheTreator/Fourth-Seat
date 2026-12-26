import { useEffect, useRef, useState } from 'react';
import type { Card } from '../../card';
import { Button, CardView, Toggle } from '../../ui';
import type { TextProblem } from './cardText';
import { SyntaxHelp } from './SyntaxHelp';
import { Hint, Notice, Page, goBack, plural, replaceWith } from './parts';
import { addImported, dispatchLibrary, getDefaultCardId, isBundledId } from './library';
import { MAX_CODE_CHARS, decodeCard } from './share';
import { isPlayableHand, unplayableReason } from './validation';

type State =
  | { type: 'idle'; error?: string }
  | { type: 'reading' }
  | { type: 'preview'; card: Card; problems: TextProblem[] };

/** Safari on an iPhone or iPad, where links open here and not in the Home Screen app. */
const isBrowserTabOnIos = () => (navigator as Navigator & { standalone?: boolean }).standalone === false;

/**
 * Preview and save a card from a shared link (`code`), or from pasted text or a file when `code` is ''.
 * `onClose` overrides the default of going to the library (used when the library shows this inline).
 */
export function ImportCardScreen({ code, onClose }: { code: string; onClose?: () => void }) {
  const [state, setState] = useState<State>(code ? { type: 'reading' } : { type: 'idle' });
  const [pasted, setPasted] = useState('');
  const [help, setHelp] = useState(false);
  const [useIt, setUseIt] = useState(() => isBundledId(getDefaultCardId()));
  const file = useRef<HTMLInputElement>(null);
  const close = onClose ?? (() => replaceWith({ name: 'cards' }));
  const back = onClose ?? (() => goBack({ name: 'cards' }));

  const read = async (input: string) => {
    setState({ type: 'reading' });
    const result = await decodeCard(input);
    setState(result.ok ? { type: 'preview', ...result } : { type: 'idle', error: result.error });
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    if (code) void read(code);
  }, [code]);

  const readFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > MAX_CODE_CHARS) {
      setState({ type: 'idle', error: 'That file is far too big to be a card' });
      return;
    }
    try {
      await read(await chosen.text());
    } catch {
      setState({ type: 'idle', error: 'Could not open that file' });
    }
  };

  if (state.type === 'preview') {
    const { card, problems } = state;
    const unfinished = card.hands.filter((h) => !isPlayableHand(h)).length;
    const reason = unplayableReason(card);
    const skipped = problems.filter((p) => p.skipped);
    return (
      <Page
        title="Add this card?"
        onBack={pasted ? () => setState({ type: 'idle' }) : back}
        footer={
          <Button
            variant="primary"
            icon="plus"
            block
            onClick={() => {
              const added = addImported(card);
              if (useIt && !reason) dispatchLibrary({ type: 'setDefault', id: added.id });
              close();
            }}
          >
            Add to my cards
          </Button>
        }
      >
        <div className="cards-import-head">
          <h2 className="cards-name">{card.name || 'Untitled card'}</h2>
          <p>
            {plural(card.hands.length, 'hand')}
            {card.author && ` · by ${card.author}`}
            {card.description && ` · ${card.description}`}
          </p>
        </div>
        {code && isBrowserTabOnIos() && (
          <Notice role="status">
            Using the Home Screen app? It keeps its own cards. Copy this link, open the app, then go to My cards, Import,
            and paste it there.
          </Notice>
        )}
        {skipped.length > 0 && (
          <Notice role="status">
            <b>{plural(skipped.length, 'line')} could not be read and will be left out:</b>
            <ProblemList problems={skipped} />
          </Notice>
        )}
        {unfinished > 0 && (
          <Notice role="status">
            {plural(unfinished, 'hand')} {unfinished === 1 ? 'is' : 'are'} not complete. You can finish{' '}
            {unfinished === 1 ? 'it' : 'them'} in the editor; games leave {unfinished === 1 ? 'it' : 'them'} out until then.
          </Notice>
        )}
        {reason && unfinished < card.hands.length && <Notice>This card cannot be played yet. {reason}</Notice>}
        {!reason && (
          <div className="cards-panel">
            <Toggle
              label="Use in new games"
              hint="You can pick another card each time"
              checked={useIt}
              onChange={setUseIt}
            />
          </div>
        )}
        <CardView card={card} filterable />
      </Page>
    );
  }

  return (
    <Page title="Import a card" onBack={back}>
      {state.type === 'reading' ? (
        <Hint>Reading…</Hint>
      ) : (
        <>
          {state.error && <Notice>{state.error}</Notice>}
          <form
            className="cards-panel"
            onSubmit={(e) => {
              e.preventDefault();
              void read(pasted);
            }}
          >
            <label className="cards-label">
              Paste a card link, a code or card text
              <textarea
                className="cards-input cards-code"
                rows={6}
                value={pasted}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                placeholder={'# 2468\nFF 2222 44 6666 88 X 25'}
                onChange={(e) => setPasted(e.target.value)}
              />
            </label>
            <Button type="submit" variant="primary" block disabled={!pasted.trim()}>
              Check card
            </Button>
          </form>
          <Button icon="down" block onClick={() => file.current?.click()}>
            Open a card file
          </Button>
          <input
            ref={file}
            hidden
            type="file"
            accept=".json,.txt,application/json,text/plain"
            onChange={(e) => {
              void readFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button variant="quiet" block onClick={() => setHelp(true)}>
            How to write a card as text
          </Button>
        </>
      )}
      <SyntaxHelp open={help} onClose={() => setHelp(false)} />
    </Page>
  );
}

/** Problems with card text, one per line; tappable when `onPick` is given. */
export function ProblemList({ problems, onPick }: { problems: TextProblem[]; onPick?: (problem: TextProblem) => void }) {
  const shown = problems.slice(0, 20);
  return (
    <ul className="cards-problems">
      {shown.map((p) => (
        <li key={`${p.line}:${p.message}`}>
          {onPick ? (
            <button type="button" onClick={() => onPick(p)}>
              <b>Line {p.line}</b> {p.message}
            </button>
          ) : (
            <>
              <b>Line {p.line}</b> {p.message}
            </>
          )}
        </li>
      ))}
      {problems.length > shown.length && <li>and {problems.length - shown.length} more</li>}
    </ul>
  );
}
