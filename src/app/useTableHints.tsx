/** The hints of the table on screen: what HintsContext says, the "are you sure" dialog, and the coach's switch. */
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { HintsControl } from '../ui/hintsContract';
import { ConfirmDialog } from '../ui/kit';
import type { ActiveGame } from './game';
import { HINTS_QUESTION, NO_HINTS, requestHints } from './hints';

export interface TableHints {
  control: HintsControl;
  /** The player holding the device has the coach open. */
  coach: boolean;
  setCoach(on: boolean): void;
  /** Chairs that have used hints in this game, for the result screen. */
  assisted: readonly number[];
  question: ReactNode;
}

export function useTableHints(game: ActiveGame): TableHints {
  const { client, hints } = game;
  const viewer = () => client.getSnapshot().viewer;
  const number = () => client.getSnapshot().gameNumber;
  const player = useSyncExternalStore(client.subscribe, viewer, viewer);
  const gameNumber = useSyncExternalStore(client.subscribe, number, number);
  const version = useSyncExternalStore(hints.subscribe, hints.version, hints.version);
  const mine = player === null ? NO_HINTS : hints.get(player, gameNumber);

  const [answer, setAnswer] = useState<((yes: boolean) => void) | null>(null);
  const pending = useRef<Promise<boolean> | null>(null);
  const request = useCallback(() => {
    // Two taps, one question.
    pending.current ??= requestHints(game, (signal) => {
      return new Promise<boolean>((resolve) => {
        const close = (yes: boolean) => {
          setAnswer(null);
          resolve(yes);
        };
        signal.addEventListener('abort', () => close(false));
        setAnswer(() => close);
      });
    }).finally(() => {
      pending.current = null;
    });
    return pending.current;
  }, [game]);

  const control = useMemo<HintsControl>(
    () => ({
      allowed: mine.allowed,
      request,
      cardMarks: mine.cardMarks,
      setCardMarks: (on) => {
        if (player !== null) hints.update(player, gameNumber, { cardMarks: on });
      },
    }),
    [mine, request, hints, player, gameNumber],
  );
  const assisted = useMemo(
    () => hints.assisted(gameNumber).flatMap((used, chair) => (used ? [chair] : [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` stands for the contents of `hints`.
    [hints, gameNumber, version],
  );

  return {
    control,
    coach: mine.coach,
    setCoach: (on) => {
      if (player !== null) hints.update(player, gameNumber, { coach: on });
    },
    assisted,
    question: answer && (
      <ConfirmDialog
        open
        title={HINTS_QUESTION.title}
        confirmLabel={HINTS_QUESTION.yes}
        cancelLabel={HINTS_QUESTION.no}
        onConfirm={() => answer(true)}
        onCancel={() => answer(false)}
      >
        <p>{HINTS_QUESTION.text}</p>
      </ConfirmDialog>
    ),
  };
}
