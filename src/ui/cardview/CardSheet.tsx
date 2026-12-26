import { Sheet } from '../kit';
import { CardView } from './CardView';
import type { CardViewProps } from './CardView';

export interface CardSheetProps extends CardViewProps {
  onClose: () => void;
}

/** The card as a full-height sheet. Render it while open; `onClose` should unmount it. */
export function CardSheet({ onClose, filterable = true, ...view }: CardSheetProps) {
  const { card } = view;
  const count = card.hands.length;
  const by = card.author ? ` · by ${card.author}` : '';
  return (
    <Sheet
      open
      tall
      onClose={onClose}
      title={card.name || 'Untitled card'}
      subtitle={`${count} ${count === 1 ? 'hand' : 'hands'}${by}`}
      className="cv-sheet"
    >
      <CardView {...view} filterable={filterable} />
    </Sheet>
  );
}
