import type { Card, CardHand } from '../../card';

export interface CardViewProps {
  card: Card;
  /** Hand ids to emphasise, e.g. the winning hand or the coach's best matches. */
  highlight?: string[];
  /** Hand ids to grey out, e.g. hands no longer possible. */
  dimmed?: string[];
  onSelectHand?: (hand: CardHand) => void;
}

/** Read-only paper-style card, shared by table, library, editor and tutorial. Owner: Card editor team. TODO. */
export function CardView({ card }: CardViewProps) {
  return <section aria-label={card.name}>{card.name}</section>;
}
