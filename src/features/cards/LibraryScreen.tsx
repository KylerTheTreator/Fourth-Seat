import { useState } from 'react';
import { BUNDLED_CARDS } from '../../card';
import type { Card } from '../../card';
import { navigate } from '../../shared';
import { CardSheet } from '../../ui';
import { ImportCardScreen } from './ImportScreen';
import { ShareDialog } from './ShareDialog';
import { ScreenHeader, Toast, plural } from './parts';
import { copyCard, dispatchLibrary, getDefaultCardId, isBundledId, libraryUnsaved, uniqueName, useLibrary } from './library';
import { LIMITS } from './shape';
import { isPlayableHand } from './validation';

interface Deleted {
  card: Card;
  index: number;
  wasDefault: boolean;
  at: number;
}

export function CardLibraryScreen() {
  const library = useLibrary();
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Card | null>(null);
  const [sharing, setSharing] = useState<Card | null>(null);
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleted, setDeleted] = useState<Deleted | null>(null);

  if (importing) return <ImportCardScreen code="" onClose={() => setImporting(false)} />;

  const cards = [...BUNDLED_CARDS, ...library.cards];
  const names = cards.map((c) => c.name);
  const defaultId = getDefaultCardId();

  const remove = (card: Card) => {
    const index = library.cards.findIndex((c) => c.id === card.id);
    setDeleted({ card, index, wasDefault: library.defaultCardId === card.id, at: Date.now() });
    dispatchLibrary({ type: 'delete', id: card.id });
  };

  const rename = () => {
    const card = library.cards.find((c) => c.id === renaming?.id);
    if (card && renaming) {
      const taken = names.filter((n) => n !== card.name);
      dispatchLibrary({ type: 'save', card: { ...card, name: uniqueName(renaming.name, taken) } });
    }
    setRenaming(null);
  };

  return (
    <main className="cards-screen">
      <ScreenHeader back="Home" onBack={() => navigate({ name: 'home' })} title="Cards" />
      <div className="cards-row">
        <button
          type="button"
          className="cards-btn cards-btn-main cards-grow"
          onClick={() => navigate({ name: 'cardEditor', cardId: 'new' })}
        >
          + New card
        </button>
        <button type="button" className="cards-btn cards-grow" onClick={() => setImporting(true)}>
          Import
        </button>
      </div>
      {libraryUnsaved() && (
        <p className="cards-warning" role="alert">
          Could not save on this device (storage full or blocked). Share your cards to keep them.
        </p>
      )}
      {library.unreadable.length > 0 && (
        <p className="cards-warning">{plural(library.unreadable.length, 'saved card')} could not be read.</p>
      )}

      <ul className="cards-list">
        {cards.map((card) => {
          const bundled = isBundledId(card.id);
          const unfinished = bundled ? 0 : card.hands.filter((h) => !isPlayableHand(h)).length;
          const open = openId === card.id;
          return (
            <li key={card.id} className="cards-item">
              <button
                type="button"
                className="cards-item-main"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : card.id)}
              >
                <span className="cards-item-name">{card.name || 'Untitled card'}</span>
                {card.id === defaultId && <span className="cards-badge">Default</span>}
                <span className="cards-item-meta">
                  {bundled ? 'Built in · ' : ''}
                  {plural(card.hands.length, 'hand')}
                  {unfinished > 0 && ` · ${unfinished} unfinished (left out of games)`}
                  {card.description && ` · ${card.description}`}
                </span>
              </button>
              {open && renaming?.id === card.id && (
                <form
                  className="cards-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    rename();
                  }}
                >
                  <input
                    className="cards-input cards-grow"
                    aria-label="Card name"
                    autoFocus
                    maxLength={LIMITS.name}
                    value={renaming.name}
                    onChange={(e) => setRenaming({ id: card.id, name: e.target.value })}
                  />
                  <button type="submit" className="cards-btn cards-btn-main">
                    Save
                  </button>
                </form>
              )}
              {open && (
                <div className="cards-actions">
                  <button type="button" className="cards-btn" onClick={() => setViewing(card)}>
                    View
                  </button>
                  <button
                    type="button"
                    className="cards-btn"
                    onClick={() => navigate({ name: 'cardEditor', cardId: card.id })}
                  >
                    {bundled ? 'Copy & edit' : 'Edit'}
                  </button>
                  <button
                    type="button"
                    className="cards-btn"
                    disabled={card.id === defaultId || (!bundled && card.hands.length === unfinished)}
                    onClick={() => dispatchLibrary({ type: 'setDefault', id: card.id })}
                  >
                    Use by default
                  </button>
                  <button type="button" className="cards-btn" onClick={() => setSharing(card)}>
                    Share
                  </button>
                  <button
                    type="button"
                    className="cards-btn"
                    onClick={() => dispatchLibrary({ type: 'save', card: copyCard(card, names) })}
                  >
                    Duplicate
                  </button>
                  {!bundled && (
                    <>
                      <button
                        type="button"
                        className="cards-btn"
                        onClick={() => setRenaming({ id: card.id, name: card.name })}
                      >
                        Rename
                      </button>
                      <button type="button" className="cards-btn cards-btn-danger" onClick={() => remove(card)}>
                        Delete
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {library.cards.length === 0 && (
        <p className="cards-hint">
          Have this year’s official card? Tap “New card” and type it in, or import one a friend typed.
        </p>
      )}

      {viewing && <CardSheet card={viewing} onClose={() => setViewing(null)} />}
      {sharing && <ShareDialog card={sharing} onClose={() => setSharing(null)} />}
      {deleted && (
        <Toast
          id={deleted.at}
          message={`Deleted “${deleted.card.name}”`}
          action="Undo"
          onAction={() => dispatchLibrary({ type: 'restore', ...deleted })}
          onClose={() => setDeleted(null)}
        />
      )}
    </main>
  );
}
