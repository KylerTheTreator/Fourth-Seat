import { useEffect, useRef } from 'react';
import { CardView } from './CardView';
import type { CardViewProps } from './CardView';

export interface CardSheetProps extends CardViewProps {
  onClose: () => void;
}

/** The card as a bottom sheet, for use during play. Render it while open; `onClose` should unmount it. */
export function CardSheet({ onClose, filterable = true, ...view }: CardSheetProps) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="cv-sheet-layer">
      <div className="cv-backdrop" onClick={onClose} />
      <div className="cv-sheet" role="dialog" aria-modal="true" aria-label={view.card.name}>
        <header className="cv-sheet-header">
          <h2 className="cv-sheet-title">{view.card.name}</h2>
          <button ref={close} type="button" className="cv-chip" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="cv-sheet-body">
          <CardView {...view} filterable={filterable} />
        </div>
      </div>
    </div>
  );
}
