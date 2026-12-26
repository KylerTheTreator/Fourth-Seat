/** Whole-card editing: details, sections and the list of hands. One hand at a time opens in HandEditor. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { BUNDLED_CARDS } from '../../card';
import type { Card, CardHand } from '../../card';
import { href, navigate } from '../../shared';
import { CardSheet, HandNotationLine } from '../../ui';
import { HandEditor } from './HandEditor';
import { ShareDialog } from './ShareDialog';
import { ScreenHeader, Toast, plural } from './parts';
import {
  addHand, addSection, duplicateHand, emptyHand, handsIn, moveHand, moveSection, removeHand, removeSection,
  renameSection, updateHand,
} from './cardOps';
import { canonicalSuits } from './handDraft';
import { copyCard, dispatchLibrary, getLibrary, isBundledId, libraryUnsaved, newCard, uniqueName } from './library';
import { LIMITS } from './shape';
import { cardWarnings, handProblems, isPlayableHand } from './validation';

const UNDO_STEPS = 100;

/** The card to edit. Bundled and new cards are not stored until the first change. */
function openCard(cardId: string): Card | null {
  const mine = getLibrary().cards;
  const names = [...BUNDLED_CARDS, ...mine].map((c) => c.name);
  if (cardId === 'new') return newCard(uniqueName('My card', names));
  const bundled = BUNDLED_CARDS.find((c) => c.id === cardId);
  if (bundled) return copyCard(bundled, names);
  return mine.find((c) => c.id === cardId) ?? null;
}

/** cardId 'new' = empty card. Bundled cards are opened as a copy. */
export function CardEditorScreen({ cardId }: { cardId: string }) {
  const [opened, setOpened] = useState(() => ({ cardId, card: openCard(cardId) }));
  // Reload only for a different card, not when our own URL update reaches the router.
  if (cardId !== opened.cardId && cardId !== opened.card?.id) setOpened({ cardId, card: openCard(cardId) });

  if (!opened.card) {
    return (
      <main className="cards-screen">
        <ScreenHeader back="Cards" onBack={() => navigate({ name: 'cards' })} title="Card not found" />
        <p className="cards-hint">This card is no longer on this device.</p>
      </main>
    );
  }
  return <Editor key={opened.card.id} initial={opened.card} />;
}

function Editor({ initial }: { initial: Card }) {
  const [card, setCard] = useState(initial);
  const [history, setHistory] = useState<Card[]>([]);
  const [handId, setHandId] = useState<string | null>(null);
  /** Bumped on undo so the hand editor reloads. */
  const [revision, setRevision] = useState(0);
  const [sectionTools, setSectionTools] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [typing, setTyping] = useState(false);
  const lastTag = useRef<string | null>(null);
  const warnings = useMemo(() => cardWarnings(card), [card]);

  // Back on the list, stay at the hand that was just edited instead of the top of a long card.
  const lastHand = useRef<string | null>(null);
  useEffect(() => {
    if (handId) lastHand.current = handId;
    else if (lastHand.current) {
      document.getElementById(`cards-hand-${lastHand.current}`)?.scrollIntoView({ block: 'center' });
    }
  }, [handId]);

  const persist = (next: Card) => {
    setCard(next);
    dispatchLibrary({ type: 'save', card: next });
    const url = href({ name: 'cardEditor', cardId: next.id });
    if (location.hash !== url && !isBundledId(next.id)) window.history.replaceState(window.history.state, '', url);
  };

  /** Apply a change. Consecutive changes with the same `tag` (typing in one box) undo together. */
  const commit = (next: Card, tag: string | null = null) => {
    if (next === card) return;
    if (tag === null || tag !== lastTag.current) setHistory((h) => [...h.slice(1 - UNDO_STEPS), card]);
    lastTag.current = tag;
    persist(next);
  };

  const undo = () => {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(history.slice(0, -1));
    lastTag.current = null;
    persist(previous);
    setRevision((r) => r + 1);
    if (handId && !previous.hands.some((h) => h.id === handId)) setHandId(null);
  };

  const announce = (message: string) => setToast({ id: Date.now(), message });
  const toastView = toast && (
    <Toast id={toast.id} message={toast.message} action="Undo" onAction={undo} onClose={() => setToast(null)} />
  );
  const undoButton = (
    <button type="button" className="cards-btn cards-btn-quiet" disabled={!history.length} onClick={undo}>
      Undo
    </button>
  );
  const unsaved = libraryUnsaved() && (
    <p className="cards-warning" role="alert">
      Could not save on this device. Share the card to keep it.
    </p>
  );

  /**
   * Leave the open hand for another one (or the list): tidy its colours, and drop it if nothing was typed.
   * `then` receives the tidied card, so callers can add to it in the same step.
   */
  const leave = (then: (tidied: Card) => { card: Card; handId: string | null }) => {
    const hand = card.hands.find((h) => h.id === handId);
    let tidied = card;
    if (hand && hand.groups.length === 0 && !hand.note) tidied = removeHand(card, hand.id);
    else if (hand) {
      const groups = canonicalSuits(hand.groups);
      if (groups.some((g, i) => g !== hand.groups[i])) tidied = updateHand(card, { ...hand, groups });
    }
    const next = then(tidied);
    commit(next.card);
    setHandId(next.handId);
    setToast(null);
  };

  const addTo = (base: Card, section: string, like?: CardHand) => {
    const hand = emptyHand(section, like ?? handsIn(base, section).at(-1));
    const next = addHand(base, hand);
    return { card: next, handId: next === base ? null : hand.id };
  };

  const open = card.hands.find((h) => h.id === handId);
  if (open) {
    const peers = handsIn(card, open.section);
    const at = peers.findIndex((h) => h.id === open.id);
    return (
      <>
        <HandEditor
          key={`${open.id}:${revision}`}
          card={card}
          hand={open}
          position={{ index: at, count: peers.length }}
          typing={typing}
          onTyping={setTyping}
          undoButton={undoButton}
          notice={unsaved}
          onChange={(hand, tag) => commit(updateHand(card, hand), tag ? `${hand.id}:${tag}` : null)}
          onList={() => leave((base) => ({ card: base, handId: null }))}
          onPrevious={at > 0 ? () => leave((base) => ({ card: base, handId: peers[at - 1].id })) : undefined}
          onNext={() =>
            leave((base) =>
              at < peers.length - 1
                ? { card: base, handId: peers[at + 1].id }
                : addTo(base, open.section, open),
            )
          }
          onDuplicate={() => {
            const copy = duplicateHand(card, open.id);
            commit(copy.card);
            setHandId(copy.id);
          }}
          onMove={(step) => commit(moveHand(card, open.id, step))}
          onDelete={() => {
            commit(removeHand(card, open.id));
            setHandId(null);
            announce('Hand deleted');
          }}
        />
        {toastView}
      </>
    );
  }

  const unfinished = card.hands.filter((h) => !isPlayableHand(h)).length;
  const jumpTo = (id: string) => document.getElementById(`cards-section-${id}`)?.scrollIntoView({ block: 'start' });

  return (
    <main className="cards-screen">
      <ScreenHeader back="Cards" onBack={() => navigate({ name: 'cards' })} title={card.name || 'Untitled card'}>
        {undoButton}
      </ScreenHeader>
      {unsaved}
      <details className="cards-details" open={card.hands.length === 0}>
        <summary className="cards-summary">Card name and details</summary>
        <label className="cards-label">
          Name
          <input
            className="cards-input"
            maxLength={LIMITS.name}
            value={card.name}
            onChange={(e) => commit({ ...card, name: e.target.value }, 'name')}
          />
        </label>
        <label className="cards-label">
          Year / notes
          <input
            className="cards-input"
            maxLength={LIMITS.description}
            value={card.description ?? ''}
            placeholder="e.g. 2026"
            onChange={(e) => commit({ ...card, description: e.target.value || undefined }, 'description')}
          />
        </label>
        <label className="cards-label">
          Typed in by
          <input
            className="cards-input"
            maxLength={LIMITS.author}
            value={card.author ?? ''}
            onChange={(e) => commit({ ...card, author: e.target.value || undefined }, 'author')}
          />
        </label>
      </details>
      <div className="cards-row">
        <span className="cards-grow cards-hint">
          {plural(card.hands.length, 'hand')}
          {unfinished > 0 && `, ${unfinished} unfinished`} · saved as you go
        </span>
        <button type="button" className="cards-btn" disabled={!card.hands.length} onClick={() => setPreview(true)}>
          Preview
        </button>
        <button type="button" className="cards-btn" disabled={!card.hands.length} onClick={() => setSharing(true)}>
          Share
        </button>
      </div>
      <nav className="cards-jump" aria-label="Jump to section">
        {card.sections.map((section) => (
          <button key={section.id} type="button" className="cards-btn" onClick={() => jumpTo(section.id)}>
            {section.name || '—'}
          </button>
        ))}
      </nav>

      {card.sections.map((section, sectionIndex) => (
        <section key={section.id} id={`cards-section-${section.id}`} className="cards-section">
          <div className="cards-row">
            <h2 className="cards-subtitle cards-grow">{section.name || 'Unnamed section'}</h2>
            <button
              type="button"
              className="cards-btn cards-btn-quiet"
              aria-expanded={sectionTools === section.id}
              aria-label={`Edit section ${section.name}`}
              onClick={() => setSectionTools(sectionTools === section.id ? null : section.id)}
            >
              ⋯
            </button>
          </div>
          {sectionTools === section.id && (
            <div className="cards-row cards-wrap">
              <input
                className="cards-input cards-grow"
                aria-label="Section name"
                maxLength={LIMITS.sectionName}
                value={section.name}
                onChange={(e) => commit(renameSection(card, section.id, e.target.value), `section:${section.id}`)}
              />
              <button
                type="button"
                className="cards-btn"
                disabled={sectionIndex === 0}
                onClick={() => commit(moveSection(card, section.id, -1))}
              >
                ↑ Up
              </button>
              <button
                type="button"
                className="cards-btn"
                disabled={sectionIndex === card.sections.length - 1}
                onClick={() => commit(moveSection(card, section.id, 1))}
              >
                ↓ Down
              </button>
              <button
                type="button"
                className="cards-btn cards-btn-danger"
                onClick={() => {
                  commit(removeSection(card, section.id));
                  announce(`Removed “${section.name}” and its hands`);
                }}
              >
                Remove
              </button>
            </div>
          )}
          <ul className="cards-list">
            {handsIn(card, section.id).map((hand) => {
              const problem = handProblems(hand)[0]?.message ?? warnings.get(hand.id);
              return (
                <li key={hand.id} id={`cards-hand-${hand.id}`}>
                  <button type="button" className="cards-hand cv-suits" onClick={() => setHandId(hand.id)}>
                    <HandNotationLine hand={hand} />
                    <span className="cards-hand-score">
                      {hand.concealed ? 'C' : 'X'} {hand.value}
                    </span>
                    {problem && <span className="cards-problem">⚠ {problem}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="cards-btn cards-add"
            disabled={card.hands.length >= LIMITS.hands}
            onClick={() => leave((base) => addTo(base, section.id))}
          >
            + Add hand
          </button>
        </section>
      ))}
      <button
        type="button"
        className="cards-btn cards-add"
        disabled={card.sections.length >= LIMITS.sections}
        onClick={() => {
          const next = addSection(card, 'New section');
          commit(next);
          setSectionTools(next.sections.at(-1)!.id);
        }}
      >
        + Add section
      </button>

      {preview && <CardSheet card={card} onClose={() => setPreview(false)} />}
      {sharing && <ShareDialog card={card} onClose={() => setSharing(false)} />}
      {toastView}
    </main>
  );
}
