/** Lessons and in-game coach.  Owner: Tutorial team. Signatures are the contract. */
import type { TableSnapshot } from '../../session';

export function TutorialScreen(_props: { lessonId?: string }) {
  return <main>Learn to play</main>;
}

export interface CoachProps {
  /** Rendered only when snapshot.view is not null. */
  snapshot: TableSnapshot;
  /** Highlight these rack tile ids on the table. */
  onSuggest: (tiles: number[]) => void;
}
/** Compact hint panel, wired to TableScreen's renderCoach by the App shell. */
export function Coach(_props: CoachProps) {
  return null;
}
