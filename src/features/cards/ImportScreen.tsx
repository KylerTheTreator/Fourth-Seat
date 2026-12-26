import { useEffect, useState } from 'react';
import { BUNDLED_CARDS } from '../../card';
import type { Card } from '../../card';
import { navigate } from '../../shared';
import { CardView } from '../../ui';
import { ScreenHeader, plural } from './parts';
import { dispatchLibrary, getLibrary, randomId, uniqueName } from './library';
import { MAX_CODE_CHARS, decodeCard } from './share';
import { isPlayableHand } from './validation';

type State =
  | { type: 'idle' }
  | { type: 'reading' }
  | { type: 'error'; message: string }
  | { type: 'preview'; card: Card };

/** Add someone else's card to the library under a fresh id and a free name. */
function addToLibrary(card: Card): void {
  const names = [...BUNDLED_CARDS, ...getLibrary().cards].map((c) => c.name);
  dispatchLibrary({ type: 'save', card: { ...card, id: randomId('user:'), name: uniqueName(card.name, names) } });
}

/**
 * Preview and save a card from a shared link (`code`), or from a pasted code or file when `code` is ''.
 * `onClose` overrides the default of going to the library (used when the library shows this inline).
 */
export function ImportCardScreen({ code, onClose }: { code: string; onClose?: () => void }) {
  const [state, setState] = useState<State>(code ? { type: 'reading' } : { type: 'idle' });
  const [pasted, setPasted] = useState('');
  const close = onClose ?? (() => navigate({ name: 'cards' }));

  const read = async (input: string) => {
    setState({ type: 'reading' });
    const result = await decodeCard(input);
    setState(result.ok ? { type: 'preview', card: result.card } : { type: 'error', message: result.error });
  };

  useEffect(() => {
    if (code) void read(code);
  }, [code]);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_CODE_CHARS) {
      setState({ type: 'error', message: 'That file is far too big to be a card' });
      return;
    }
    try {
      await read(await file.text());
    } catch {
      setState({ type: 'error', message: 'Could not open that file' });
    }
  };

  const card = state.type === 'preview' ? state.card : null;
  const unfinished = card ? card.hands.filter((h) => !isPlayableHand(h)).length : 0;

  return (
    <main className="cards-screen">
      <ScreenHeader back="Cards" onBack={close} title="Import a card" />
      {state.type === 'reading' && <p className="cards-hint">Reading…</p>}
      {state.type === 'error' && (
        <p className="cards-warning" role="alert">
          {state.message}
        </p>
      )}
      {card ? (
        <>
          <h2 className="cards-subtitle">{card.name || 'Untitled card'}</h2>
          <p className="cards-hint">
            {plural(card.hands.length, 'hand')}
            {card.author && ` · by ${card.author}`}
            {card.description && ` · ${card.description}`}
            {unfinished > 0 && ` · ${unfinished} unfinished (left out of games until fixed)`}
          </p>
          <div className="cards-row">
            <button
              type="button"
              className="cards-btn cards-btn-main cards-grow"
              onClick={() => {
                addToLibrary(card);
                close();
              }}
            >
              Add to my cards
            </button>
            <button type="button" className="cards-btn" onClick={close}>
              Cancel
            </button>
          </div>
          <CardView card={card} filterable />
        </>
      ) : (
        <form
          className="cards-column"
          onSubmit={(e) => {
            e.preventDefault();
            void read(pasted);
          }}
        >
          <label className="cards-label">
            Paste a card link or code
            <textarea
              className="cards-input cards-code"
              rows={4}
              value={pasted}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => setPasted(e.target.value)}
            />
          </label>
          <button type="submit" className="cards-btn cards-btn-main" disabled={!pasted.trim()}>
            Check card
          </button>
          <label className="cards-label">
            Or open a .json file
            <input
              className="cards-input"
              type="file"
              accept=".json,application/json,text/plain"
              onChange={(e) => {
                void readFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </form>
      )}
    </main>
  );
}
