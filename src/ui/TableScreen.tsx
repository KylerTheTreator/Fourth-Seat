import type { ReactNode } from 'react';
import type { TableClient, TableSnapshot } from '../session/types';

export interface TableScreenProps {
  client: TableClient;
  /** Leave the table; the App shell disposes the client. */
  onExit: () => void;
  /**
   * Slot for the coach (features/tutorial), supplied by the App shell when enabled. Rendered only while
   * snapshot.view is not null. Call `onSuggest` with rack tile ids to highlight.
   */
  renderCoach?: (snapshot: TableSnapshot, onSuggest: (tiles: number[]) => void) => ReactNode;
}

/** The whole in-game screen for every mode, including the handoff, public and results screens. TODO(UI). */
export function TableScreen({ onExit }: TableScreenProps) {
  return (
    <main>
      <p>The table goes here.</p>
      <button type="button" onClick={onExit}>
        Leave
      </button>
    </main>
  );
}
