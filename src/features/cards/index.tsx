/** Card library and editor.  Owner: Card editor team. Signatures are the contract. */
import { BUNDLED_CARDS } from '../../card';
import type { Card } from '../../card';

/** Bundled cards first, then the user's. */
export function listCards(): Card[] {
  return [...BUNDLED_CARDS]; // TODO(Cards): add user cards from STORAGE_KEYS.cards
}
export const getCard = (id: string): Card | null => listCards().find((c) => c.id === id) ?? null;

/** Library screen: view, create, duplicate, delete, share, import. */
export function CardLibraryScreen() {
  return <main>Card library</main>;
}
/** cardId 'new' = empty card. Bundled cards are opened as a copy. */
export function CardEditorScreen(_props: { cardId: string }) {
  return <main>Card editor</main>;
}
/** Preview and save a card from a shared link. */
export function ImportCardScreen(_props: { code: string }) {
  return <main>Import card</main>;
}
