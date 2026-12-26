import { useState } from 'react';
import { BUNDLED_CARDS } from '../../card';
import type { Card } from '../../card';
import { navigate } from '../../shared';
import { Button, CardSheet, Icon, ListRow, Sheet } from '../../ui';
import { ImportCardScreen } from './ImportScreen';
import { ShareDialog } from './ShareDialog';
import { Field, Hint, Notice, Page, Toast, goBack, plural } from './parts';
import { copyCard, dispatchLibrary, getDefaultCardId, isBundledId, libraryUnsaved, uniqueName, useLibrary } from './library';
import { LIMITS } from './shape';
import { isPlayableHand, unplayableReason } from './validation';

interface Deleted {
  card: Card;
  index: number;
  wasDefault: boolean;
  at: number;
}
type Dialog = { type: 'menu' | 'view' | 'share'; id: string } | { type: 'rename'; id: string; name: string } | null;

export function CardLibraryScreen() {
  const library = useLibrary();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [importing, setImporting] = useState(false);
  const [deleted, setDeleted] = useState<Deleted | null>(null);

  if (importing) return <ImportCardScreen code="" onClose={() => setImporting(false)} />;

  // Your own cards first: that is what people come here for.
  const cards = [...library.cards, ...BUNDLED_CARDS];
  const names = cards.map((c) => c.name);
  const defaultId = getDefaultCardId();
  const chosen = dialog && cards.find((c) => c.id === dialog.id);
  const close = () => setDialog(null);
  const edit = (id: string) => navigate({ name: 'cardEditor', cardId: id });

  const remove = (card: Card) => {
    const index = library.cards.findIndex((c) => c.id === card.id);
    setDeleted({ card, index, wasDefault: library.defaultCardId === card.id, at: Date.now() });
    dispatchLibrary({ type: 'delete', id: card.id });
    close();
  };
  const duplicate = (card: Card) => {
    const copy = copyCard(card, names);
    dispatchLibrary({ type: 'save', card: copy });
    return copy;
  };

  const menu = (card: Card) => {
    const bundled = isBundledId(card.id);
    const reason = unplayableReason(card);
    return (
      <Sheet open onClose={close} title={card.name || 'Untitled card'} subtitle={plural(card.hands.length, 'hand')}>
        <ListRow icon="eye" title="Look at the card" onClick={() => setDialog({ type: 'view', id: card.id })} />
        {bundled ? (
          <ListRow icon="edit" title="Make a copy to edit" onClick={() => edit(duplicate(card).id)} />
        ) : (
          <ListRow icon="edit" title="Edit hands" onClick={() => edit(card.id)} />
        )}
        <ListRow
          icon="check"
          title="Use in new games"
          hint={card.id === defaultId ? 'Already your card' : (reason ?? undefined)}
          disabled={card.id === defaultId || !!reason}
          onClick={() => {
            dispatchLibrary({ type: 'setDefault', id: card.id });
            close();
          }}
        />
        <ListRow icon="share" title="Share" onClick={() => setDialog({ type: 'share', id: card.id })} />
        {!bundled && (
          <>
            <ListRow
              icon="card"
              title="Duplicate"
              onClick={() => {
                duplicate(card);
                close();
              }}
            />
            <ListRow icon="list" title="Rename" onClick={() => setDialog({ type: 'rename', id: card.id, name: card.name })} />
            <ListRow icon="trash" title="Delete" danger trailing="" onClick={() => remove(card)} />
          </>
        )}
      </Sheet>
    );
  };

  const rename = (card: Card, name: string) => {
    dispatchLibrary({ type: 'save', card: { ...card, name: uniqueName(name, names.filter((n) => n !== card.name)) } });
    close();
  };

  return (
    <Page
      title="My cards"
      onBack={() => goBack({ name: 'home' })}
      footer={
        <>
          <Button icon="down" onClick={() => setImporting(true)}>
            Import
          </Button>
          <Button variant="primary" icon="plus" onClick={() => edit('new')}>
            Type in a card
          </Button>
        </>
      }
    >
      {libraryUnsaved() && (
        <Notice>Could not save on this device (storage full or blocked). Share your cards to keep them.</Notice>
      )}
      {library.unreadable.length > 0 && <Notice>{plural(library.unreadable.length, 'saved card')} could not be read.</Notice>}

      {library.cards.length === 0 && (
        <Hint>
          Have this year’s card? Type it in once, or import it from a friend who did, and play every game with it.
        </Hint>
      )}
      <ul className="cards-list">
        {cards.map((card) => {
          const bundled = isBundledId(card.id);
          const unfinished = bundled ? 0 : card.hands.filter((h) => !isPlayableHand(h)).length;
          const reason = card.hands.length ? unplayableReason(card) : null;
          const details = [plural(card.hands.length, 'hand')];
          if (unfinished) details.push(`${unfinished} unfinished`);
          if (bundled) details.push('comes with the app');
          else if (card.author) details.push(`by ${card.author}`);
          return (
            <li key={card.id}>
              <button type="button" className="cards-slab" onClick={() => setDialog({ type: 'menu', id: card.id })}>
                <span className="cards-slab-text">
                  <b className="cards-name">{card.name || 'Untitled card'}</b>
                  <small>{details.join(' · ')}</small>
                  {reason && <span className="cards-problem">Not used in games yet. {reason}</span>}
                  {card.id === defaultId && (
                    <span className="cards-badge">
                      <Icon name="check" /> Used in new games
                    </span>
                  )}
                </span>
                <Icon name="chevron" />
              </button>
            </li>
          );
        })}
      </ul>

      {chosen && dialog?.type === 'menu' && menu(chosen)}
      {chosen && dialog?.type === 'view' && <CardSheet card={chosen} onClose={close} />}
      {chosen && dialog?.type === 'share' && <ShareDialog card={chosen} onClose={close} />}
      {chosen && dialog?.type === 'rename' && (
        <Sheet
          open
          variant="dialog"
          onClose={close}
          title="Rename card"
          footer={
            <>
              <Button onClick={close}>Cancel</Button>
              <Button variant="primary" onClick={() => rename(chosen, dialog.name)}>
                Save
              </Button>
            </>
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              rename(chosen, dialog.name);
            }}
          >
            <Field
              label="Card name"
              maxLength={LIMITS.name}
              value={dialog.name}
              onChange={(e) => setDialog({ ...dialog, name: e.target.value })}
            />
          </form>
        </Sheet>
      )}
      {deleted && (
        <Toast
          id={deleted.at}
          message={`Deleted “${deleted.card.name}”`}
          action="Undo"
          onAction={() => dispatchLibrary({ type: 'restore', ...deleted })}
          onClose={() => setDeleted(null)}
        />
      )}
    </Page>
  );
}
