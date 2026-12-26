/** Whole-card editing: details, sections and the list of hands. One hand at a time opens in HandEditor. */
import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BUNDLED_CARDS, handNote } from '../../card';
import type { Card, CardHand, CardSection } from '../../card';
import { href, parseHash } from '../../shared';
import { Button, CardSheet, HandNotationLine, Icon, IconButton, ListRow, Sheet } from '../../ui';
import { HandEditor } from './HandEditor';
import { ShareDialog } from './ShareDialog';
import { TextSheet } from './TextSheet';
import { Field, Hint, Notice, Page, Toast, goBack, plural } from './parts';
import {
  addHand, addSection, duplicateHand, emptyHand, handsIn, moveHand, moveSection, moveToSection, removeHand,
  removeSection, renameSection, startsWithAnyNumbers, updateHand,
} from './cardOps';
import { canonicalSuits } from './handDraft';
import { copyCard, dispatchLibrary, getLibrary, libraryUnsaved, newCard, subscribeLibrary, uniqueName } from './library';
import { LIMITS } from './shape';
import { cardWarnings, handProblems, isPlayableHand, unplayableReason } from './validation';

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
      <Page title="Card not found" onBack={() => goBack({ name: 'cards' })}>
        <Hint>This card is no longer on this device.</Hint>
      </Page>
    );
  }
  return <Editor key={opened.card.id} initial={opened.card} />;
}

/**
 * The open hand is kept in history.state: the phone's Back button then closes the hand instead of the editor, and a
 * reload comes back to it.
 */
const HAND_KEY = 'cardsHand';
function handInHistory(): string | null {
  const id: unknown = typeof history === 'undefined' ? null : history.state?.[HAND_KEY];
  return typeof id === 'string' ? id : null;
}

interface Step {
  card: Card;
  handId: string | null;
}
type Dialog = 'menu' | 'details' | 'text' | 'share' | 'preview' | { section: string } | null;

function Editor({ initial }: { initial: Card }) {
  const [card, setCard] = useState(initial);
  const [steps, setSteps] = useState<Step[]>([]);
  const [handId, setHandId] = useState<string | null>(() => {
    const id = handInHistory();
    return initial.hands.some((h) => h.id === id) ? id : null;
  });
  /** Bumped on undo so the hand editor reloads. */
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [arranging, setArranging] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [typing, setTyping] = useState(false);
  const [textDraft, setTextDraft] = useState<string | null>(null);
  const lastTag = useRef<string | null>(null);
  // The whole-card check may lag behind the keys.
  const settled = useDeferredValue(card);
  const warnings = useMemo(() => cardWarnings(settled), [settled]);
  const refusal = useMemo(() => (handId ? null : unplayableReason(settled)), [settled, handId]);

  // The section the page is showing: the main button adds to that one.
  const [viewed, setViewed] = useState<string | null>(null);
  /** Set by a jump to a section that may be too near the end of the page to reach the top. */
  const jumped = useRef(0);
  useEffect(() => {
    if (handId) return;
    const look = () => {
      if (Date.now() - jumped.current < 200) return;
      const left = document.documentElement.scrollHeight - innerHeight - scrollY;
      // Just under the section buttons; near the end of the page the line moves down with what is left to scroll.
      const line = 130 + Math.max(0, innerHeight - 230 - left);
      const sections = [...document.querySelectorAll<HTMLElement>('.cards-section')];
      // Where typing stopped goes first, as long as its heading can be seen.
      const last = document.querySelector('.cards-section li.is-last')?.closest('.cards-section');
      const at = last ? last.getBoundingClientRect().top : -1;
      const shown = at > 50 && at < innerHeight - 180 ? last : sections.find((s) => s.getBoundingClientRect().bottom > line);
      const { id } = shown ?? sections.at(-1) ?? {};
      if (id) setViewed(id.slice('cards-section-'.length));
    };
    document.addEventListener('scroll', look, { passive: true });
    return () => document.removeEventListener('scroll', look);
  }, [handId]);

  // Back on the list, stay at the hand that was just edited instead of the top of a long card.
  const [lastHand, setLastHand] = useState<string | null>(handId);
  if (handId && handId !== lastHand) setLastHand(handId);
  useEffect(() => {
    if (handId || !lastHand) return;
    jumped.current = Date.now();
    setViewed(card.hands.find((h) => h.id === lastHand)?.section ?? null);
    document.getElementById(`cards-hand-${lastHand}`)?.scrollIntoView({ block: 'center' });
  }, [handId]);

  // ── History entries

  const showHand = (id: string) => {
    const state = { ...history.state, [HAND_KEY]: id };
    if (handInHistory()) history.replaceState(state, '');
    else history.pushState(state, '');
    setHandId(id);
  };
  const showList = () => {
    setHandId(null);
    if (handInHistory()) history.back();
  };

  // ── Changes

  const persist = (next: Card) => {
    setCard(next);
    dispatchLibrary({ type: 'save', card: next }, { later: true });
    const url = href({ name: 'cardEditor', cardId: next.id });
    if (location.hash !== url && parseHash(location.hash).name === 'cardEditor') history.replaceState(history.state, '', url);
  };

  /** Apply a change. Consecutive changes with the same `tag` (typing in one box) undo together. */
  const commit = (next: Card, tag: string | null = null) => {
    if (next === card) return;
    if (tag === null || tag !== lastTag.current) setSteps((s) => [...s.slice(1 - UNDO_STEPS), { card, handId }]);
    lastTag.current = tag;
    persist(next);
  };

  const undo = () => {
    const previous = steps.at(-1);
    if (!previous) return;
    setSteps(steps.slice(0, -1));
    lastTag.current = null;
    setToast(null);
    persist(previous.card);
    setRevision((r) => r + 1);
    if (!handId) return;
    const there = (id: string | null) => previous.card.hands.some((h) => h.id === id);
    if (there(previous.handId)) showHand(previous.handId!);
    else if (!there(handId)) showList();
  };

  const announce = (message: string) => setToast({ id: Date.now(), message });

  /** Leaving a hand: tidy its colours, or drop it if nothing was typed. */
  const tidy = (): Card => {
    const hand = card.hands.find((h) => h.id === handId);
    if (!hand) return card;
    if (hand.groups.length === 0 && !hand.note) return removeHand(card, hand.id);
    const groups = canonicalSuits(hand.groups);
    return groups.some((g, i) => g !== hand.groups[i]) ? updateHand(card, { ...hand, groups }) : card;
  };
  /** Leave the open hand for another one, or for the list. `then` receives the tidied card and may add to it. */
  const leave = (then: (tidied: Card) => Step) => {
    setToast(null);
    const next = then(tidy());
    commit(next.card);
    if (!next.handId) return showList();
    // The list's own history entry needs the stored card's address before a hand is put on top of it.
    if (next.card === card && !getLibrary().cards.some((c) => c.id === card.id)) persist(card);
    showHand(next.handId);
  };
  const toList = () => leave((base) => ({ card: base, handId: null }));
  const addTo = (base: Card, sectionId: string, after?: CardHand): Step => {
    const section = base.sections.find((s) => s.id === sectionId);
    if (!section) return { card: base, handId: null };
    const hand = emptyHand(section, after ?? handsIn(base, sectionId).at(-1));
    const next = addHand(base, hand, after?.id);
    if (next === base) announce(`A card can have at most ${LIMITS.hands} hands`);
    return { card: next, handId: next === base ? null : hand.id };
  };

  // Back or Forward on the phone.
  const onPop = useRef(() => {});
  onPop.current = () => {
    const id = handInHistory();
    if (id && card.hands.some((h) => h.id === id)) setHandId(id);
    else if (handId) {
      commit(tidy());
      setHandId(null);
    }
  };
  useEffect(() => {
    const listen = () => onPop.current();
    window.addEventListener('popstate', listen);
    listen(); // Back may have been pressed while the page was loading.
    return () => window.removeEventListener('popstate', listen);
  }, []);

  // ── Drawing

  const toastView = toast && (
    <Toast id={toast.id} message={toast.message} action="Undo" onAction={undo} onClose={() => setToast(null)} />
  );
  // Only when there is something to undo: the title needs the room.
  const undoButton = steps.length > 0 && (
    <button type="button" className="cards-undo" onClick={undo}>
      Undo
    </button>
  );
  const unsaved = useSyncExternalStore(subscribeLibrary, libraryUnsaved, libraryUnsaved) && <Notice>Could not save on this device. Share the card to keep it.</Notice>;

  const open = card.hands.find((h) => h.id === handId);
  if (open) {
    const peers = handsIn(card, open.section);
    const at = peers.findIndex((h) => h.id === open.id);
    const before = peers[at - 1];
    const section = card.sections.find((s) => s.id === open.section);
    const nextSection = card.sections[card.sections.findIndex((s) => s.id === open.section) + 1];
    return (
      <>
        <HandEditor
          key={`${open.id}:${revision}`}
          card={card}
          hand={open}
          position={{ index: at, count: peers.length }}
          before={before}
          anyNumbers={startsWithAnyNumbers(section, before)}
          warning={warnings.get(open.id)}
          typing={typing}
          onTyping={setTyping}
          undoButton={undoButton}
          notice={unsaved}
          onChange={(hand, tag) => commit(updateHand(card, hand), tag ? `${hand.id}:${tag}` : null)}
          onList={toList}
          onPrevious={before && (() => leave((base) => ({ card: base, handId: before.id })))}
          onNext={() =>
            leave((base) =>
              at < peers.length - 1 ? { card: base, handId: peers[at + 1].id } : addTo(base, open.section, open),
            )
          }
          onInsert={() => leave((base) => addTo(base, open.section, open))}
          nextSection={
            nextSection && { name: nextSection.name, open: () => leave((base) => addTo(base, nextSection.id)) }
          }
          onDuplicate={() => {
            const copy = duplicateHand(card, open.id);
            if (copy.id === open.id || copy.card === card) return;
            commit(copy.card);
            showHand(copy.id);
            setToast({ id: Date.now(), message: 'This is the copy. Change what differs.' });
          }}
          onMove={(step) => commit(moveHand(card, open.id, step))}
          onSection={(id) => commit(moveToSection(card, open.id, id))}
          onDelete={() => {
            commit(removeHand(card, open.id));
            showList();
            announce('Hand deleted');
          }}
        />
        {toastView}
      </>
    );
  }

  const unfinished = card.hands.filter((h) => !isPlayableHand(h));
  const refused = card.hands.length > unfinished.length ? refusal : null;
  const jumpTo = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start' });
  const jumpToSection = (id: string) => {
    jumped.current = Date.now();
    setViewed(id);
    jumpTo(`cards-section-${id}`);
  };
  const current = card.sections.find((s) => s.id === viewed) ?? card.sections[0];
  const full = card.hands.length >= LIMITS.hands;
  const close = () => setDialog(null);

  return (
    <Page
      title={card.name || 'Untitled card'}
      onBack={() => goBack({ name: 'cards' })}
      className="cards-editor"
      actions={
        <>
          {undoButton}
          <IconButton icon="menu" label="Card menu" onClick={() => setDialog('menu')} />
        </>
      }
      footer={
        current && (
          <Button variant="primary" icon="plus" disabled={full} onClick={() => leave((base) => addTo(base, current.id))}>
            <span className="cards-ellipsis">Add hand to {current.name || 'this section'}</span>
          </Button>
        )
      }
    >
      {unsaved}
      {refused && <Notice>This card cannot be played yet. {refused}</Notice>}
      <p className="cards-hint">
        {card.hands.length === 0
          ? 'Go section by section, one hand at a time. Everything is saved as you go.'
          : `${plural(card.hands.length, 'hand')} · saved as you go`}
        {unfinished.length > 0 && (
          <button type="button" className="cards-link" onClick={() => jumpTo(`cards-hand-${unfinished[0].id}`)}>
            {unfinished.length} unfinished
          </button>
        )}
      </p>
      {card.sections.length > 1 && (
        <nav className="cards-jump" aria-label="Jump to section">
          {card.sections.map((section) => (
            <button key={section.id} type="button" onClick={() => jumpToSection(section.id)}>
              {section.name || '—'}
              {handsIn(card, section.id).length > 0 && <small>{handsIn(card, section.id).length}</small>}
            </button>
          ))}
        </nav>
      )}

      {card.sections.map((section) => {
        const hands = handsIn(card, section.id);
        const moving = arranging === section.id;
        return (
          <section key={section.id} id={`cards-section-${section.id}`} className="cards-section cv-paper cv-suits">
            <header>
              <h2 className="cv-heading">{section.name || 'Unnamed section'}</h2>
              {moving ? (
                <button type="button" className="cards-link" onClick={() => setArranging(null)}>
                  Done
                </button>
              ) : (
                <IconButton
                  icon="edit"
                  label={`Edit section ${section.name}`}
                  onClick={() => setDialog({ section: section.id })}
                />
              )}
            </header>
            <ul className="cv-hands">
              {hands.map((hand, i) => {
                const problem = handProblems(hand)[0]?.message ?? warnings.get(hand.id);
                return (
                  <li key={hand.id} id={`cards-hand-${hand.id}`} className={lastHand === hand.id ? 'is-last' : undefined}>
                    <button type="button" className="cv-hand" onClick={() => leave((base) => ({ card: base, handId: hand.id }))}>
                      {hand.groups.length ? <HandNotationLine hand={hand} /> : <span className="cv-notation">Empty hand</span>}
                      <span className="cv-score">
                        {hand.value}
                        <span className={hand.concealed ? 'cv-type cv-type-c' : 'cv-type'}>
                          <span aria-hidden="true">{hand.concealed ? 'C' : 'X'}</span>
                          <span className="ui-sr">{hand.concealed ? 'concealed' : 'may be exposed'}</span>
                        </span>
                      </span>
                      {problem ? (
                        <span className="cards-problem">
                          <Icon name="alert" /> {problem}
                        </span>
                      ) : (
                        <span className="cv-note">{handNote(hand)}</span>
                      )}
                    </button>
                    {moving && (
                      <>
                        <IconButton
                          icon="up"
                          label={`Move hand ${i + 1} up`}
                          disabled={i === 0}
                          onClick={() => commit(moveHand(card, hand.id, -1))}
                        />
                        <IconButton
                          icon="down"
                          label={`Move hand ${i + 1} down`}
                          disabled={i === hands.length - 1}
                          onClick={() => commit(moveHand(card, hand.id, 1))}
                        />
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              className="cards-add"
              disabled={full}
              onClick={() => leave((base) => addTo(base, section.id))}
            >
              <Icon name="plus" /> Add hand
            </button>
          </section>
        );
      })}
      <Button
        variant="quiet"
        icon="plus"
        block
        disabled={card.sections.length >= LIMITS.sections}
        onClick={() => {
          const next = addSection(card, 'New section');
          commit(next);
          setDialog({ section: next.sections.at(-1)!.id });
        }}
      >
        Add section
      </Button>

      {dialog === 'menu' && (
        <Sheet open onClose={close} title={card.name || 'Untitled card'} subtitle={plural(card.hands.length, 'hand')}>
          <ListRow icon="eye" title="Look at the card" disabled={!card.hands.length} onClick={() => setDialog('preview')} />
          <ListRow
            icon="list"
            title="Edit as text"
            hint="Type or paste many hands at once"
            onClick={() => setDialog('text')}
          />
          <ListRow icon="edit" title="Name and details" onClick={() => setDialog('details')} />
          <ListRow icon="share" title="Share" disabled={!card.hands.length} onClick={() => setDialog('share')} />
        </Sheet>
      )}
      {dialog === 'preview' && <CardSheet card={card} onClose={close} />}
      {dialog === 'share' && <ShareDialog card={card} onClose={close} />}
      {dialog === 'text' && (
        <TextSheet
          card={card}
          draft={textDraft}
          onDraft={setTextDraft}
          onApply={(next) => {
            commit(next);
            announce('Card updated');
          }}
          onClose={close}
        />
      )}
      {dialog === 'details' && (
        <Sheet open onClose={close} title="Name and details">
          <div className="cards-form">
            <Field
              label="Name"
              maxLength={LIMITS.name}
              value={card.name}
              onChange={(e) => commit({ ...card, name: e.target.value }, 'name')}
            />
            <Field
              label="Notes"
              maxLength={LIMITS.description}
              value={card.description ?? ''}
              placeholder="Year, league, table rules"
              onChange={(e) => commit({ ...card, description: e.target.value || undefined }, 'description')}
            />
            <Field
              label="Typed in by"
              maxLength={LIMITS.author}
              value={card.author ?? ''}
              onChange={(e) => commit({ ...card, author: e.target.value || undefined }, 'author')}
            />
          </div>
        </Sheet>
      )}
      {dialog !== null && typeof dialog === 'object' && (
        <SectionSheet
          card={card}
          section={card.sections.find((s) => s.id === dialog.section)}
          onChange={commit}
          onArrange={() => {
            setArranging(dialog.section);
            close();
          }}
          onRemove={(section) => {
            commit(removeSection(card, section.id));
            close();
            announce(`Removed “${section.name}”`);
          }}
          onClose={close}
        />
      )}
      {toastView}
    </Page>
  );
}

function SectionSheet({
  card,
  section,
  onChange,
  onArrange,
  onRemove,
  onClose,
}: {
  card: Card;
  section: CardSection | undefined;
  onChange: (card: Card, tag?: string) => void;
  onArrange: () => void;
  onRemove: (section: CardSection) => void;
  onClose: () => void;
}) {
  if (!section) return null;
  const index = card.sections.indexOf(section);
  const count = handsIn(card, section.id).length;
  return (
    <Sheet open onClose={onClose} title="Section" subtitle={plural(count, 'hand')}>
      <form
        className="cards-form"
        onSubmit={(e) => {
          e.preventDefault();
          onClose();
        }}
      >
        <Field
          label="Name on the card"
          maxLength={LIMITS.sectionName}
          value={section.name}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => onChange(renameSection(card, section.id, e.target.value), `section:${section.id}`)}
        />
      </form>
      <ListRow
        icon="up"
        title="Move section up"
        trailing=""
        disabled={index === 0}
        onClick={() => onChange(moveSection(card, section.id, -1))}
      />
      <ListRow
        icon="down"
        title="Move section down"
        trailing=""
        disabled={index === card.sections.length - 1}
        onClick={() => onChange(moveSection(card, section.id, 1))}
      />
      <ListRow icon="sort" title="Change the order of its hands" disabled={count < 2} onClick={onArrange} />
      <ListRow
        icon="trash"
        title={count ? `Remove with its ${plural(count, 'hand')}` : 'Remove section'}
        trailing=""
        danger
        onClick={() => onRemove(section)}
      />
    </Sheet>
  );
}
