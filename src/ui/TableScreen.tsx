import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { TileId } from '../core';
import type { SeatAction } from '../engine/types';
import type { TableClient, TableSnapshot } from '../session/types';
import { useSettings } from '../shared';
import { playSound, vibrate } from './feedback';
import { useHints } from './hintsContract';
import { ConfirmDialog, Icon, Toaster, toast } from './kit';
import { Board } from './table/Board';
import { Charleston } from './table/Charleston';
import { TableContext } from './table/context';
import type { Question, TableContextValue, TableSheet } from './table/context';
import { seatNames } from './table/describe';
import { HandoffScreen, PrivacyCover } from './table/Handoff';
import type { CoachToggle } from './table/Hud';
import { bottomSeat, isPassAndPlay, legalOf } from './table/legal';
import { Results } from './table/Results';
import { TableSheets } from './table/Sheets';
import { useRack } from './table/useRack';
import { useTableEvents } from './table/useTableEvents';

/** What the player has picked on their rack but not sent yet. */
export interface TableSelection {
  tiles: TileId[];
  blind: number;
}

export interface TableScreenProps {
  client: TableClient;
  /** Leave the table; the App shell disposes the client. */
  onExit: () => void;
  /** For the results: how to go over the given game again; undefined if that is not possible. */
  onReview?: (gameNumber: number) => (() => void) | undefined;
  /**
   * Slot for the coach (features/tutorial), supplied by the App shell when enabled. Rendered only while
   * snapshot.view is not null. Call `onSuggest` with rack tile ids to highlight. `selection` = the rack tiles
   * selected right now and the number of blind tiles.
   */
  renderCoach?: (snapshot: TableSnapshot, onSuggest: (tiles: number[]) => void, selection: TableSelection) => ReactNode;
  /**
   * Has the player the coach open? A change is followed. It shows only once HintsContext allows hints; turning it on
   * with the table's button asks first.
   */
  coachOn?: boolean;
  onCoachChange?: (on: boolean) => void;
  /** Called when the selected rack tiles or the number of blind tiles change (tutorial steps wait for this). */
  onSelectionChange?: (selection: TableSelection) => void;
}

const NO_TILES: ReadonlySet<TileId> = new Set();
/** Sheets that stop the bots while open. The card and a player's groups are part of normal play. */
const PAUSING: readonly TableSheet['type'][] = ['menu', 'settings', 'rules', 'log'];

/** Pass-and-play: cover a visible rack once the app has been in the background (R15.3). */
function usePrivacyCover(snapshot: TableSnapshot): [covered: boolean, reveal: () => void] {
  const [covered, setCovered] = useState(false);
  const hasSecrets = isPassAndPlay(snapshot) && snapshot.view !== null && snapshot.table.phase.type !== 'gameOver';
  useEffect(() => {
    if (!hasSecrets) return;
    const onChange = () => {
      if (document.hidden) setCovered(true);
    };
    document.addEventListener('visibilitychange', onChange);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
      setCovered(false);
    };
  }, [hasSecrets, snapshot.viewer]);
  return [covered && hasSecrets, () => setCovered(false)];
}

/** The whole in-game screen for every mode, including the handoff, public and results screens. */
export function TableScreen({ client, onExit, onReview, renderCoach, coachOn = false, onCoachChange, onSelectionChange }: TableScreenProps) {
  const settings = useSettings();
  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  const events = useTableEvents(client);
  const rack = useRack(snapshot);
  const [sheet, setSheet] = useState<TableSheet | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const hints = useHints();
  // The player's own switch. The app may change it: in pass-and-play each player has their own.
  const [coachSwitch, setCoachSwitch] = useState({ given: coachOn, on: coachOn });
  if (coachSwitch.given !== coachOn) setCoachSwitch({ given: coachOn, on: coachOn });
  const coachOpen = coachSwitch.on && hints.allowed;
  /** Sideways phone: the moment whose hint is unfolded. */
  const [hintFor, setHintFor] = useState<string | null>(null);
  const [suggested, setSuggested] = useState(NO_TILES);
  const [finalBoard, setFinalBoard] = useState<number | null>(null);
  const [covered, reveal] = usePrivacyCover(snapshot);
  const busy = useRef(false);
  const { view, table, handoff, viewer } = snapshot;

  // A question or suggestion belongs to the moment it was asked in.
  const moment = `${snapshot.gameNumber}:${viewer}:${table.eventCount}:${table.phase.type}`;
  useEffect(() => {
    setQuestion(null);
  }, [moment]);

  // A sheet belongs to one player and one game, and makes way when somebody is asked something.
  const asked = handoff !== null || snapshot.claimPrompt !== null;
  const over = table.phase.type === 'gameOver';
  useEffect(() => {
    setCardOpen(false);
    // A sheet that pauses the game stays: closing it here would leave the game paused with nothing to resume it.
    setSheet((open) => (open && PAUSING.includes(open.type) ? open : null));
    if (viewer === null) setSuggested(NO_TILES);
  }, [viewer, snapshot.gameNumber, asked, over]);

  // A call that comes up behind an open sheet (the card, a player's groups) waits until it is closed.
  const hiddenCall = sheet !== null && snapshot.timer !== null && legalOf(view, 'claim') !== undefined;
  useEffect(() => {
    if (hiddenCall) client.holdTimer();
  }, [hiddenCall, client]);

  // A new table screen has no sheet open, so a pause left by the menu of the previous one (Back was pressed) is over.
  // This must stay in TableScreen: a child's effect runs before the App's route starts and resumes the session.
  useEffect(() => {
    if (client.getSnapshot().paused) client.setPaused(false);
  }, [client]);

  const { noteClaim } = events;
  const act = useCallback(
    async (action: SeatAction): Promise<boolean> => {
      if (busy.current) {
        // Only online: a local game answers at once.
        toast('Still sending your last move');
        return false;
      }
      busy.current = true;
      try {
        if (action.type === 'claim') noteClaim(action.claim, action.seat);
        const result = await client.submit(action);
        if (!result.ok) {
          if (action.type === 'claim') noteClaim(null);
          toast(result.message, { tone: 'warn' });
          playSound('refused');
          vibrate(40);
        }
        return result.ok;
      } finally {
        busy.current = false;
      }
    },
    // noteClaim only writes a ref, so any instance of it will do.
    [client],
  );

  /** The player sees their own tiles: then the card goes above them, not over everything. */
  const showsRack = view !== null && !handoff && !covered && !(over && finalBoard !== snapshot.gameNumber);
  const rackShown = useRef(showsRack);
  useEffect(() => {
    rackShown.current = showsRack;
  });
  const openSheet = useCallback(
    (next: TableSheet | null) => {
      if (next?.type === 'card' && rackShown.current) {
        if (client.getSnapshot().paused) client.setPaused(false);
        setCardOpen(true);
        setSheet(null);
        return;
      }
      const pause = next !== null && PAUSING.includes(next.type);
      if (pause !== client.getSnapshot().paused) client.setPaused(pause);
      if (next && client.getSnapshot().timer) client.holdTimer();
      setSheet(next);
    },
    [client],
  );

  const selectionListener = useRef(onSelectionChange);
  useEffect(() => {
    selectionListener.current = onSelectionChange;
  });
  const reported = useRef('|0');
  const [selection, setSelection] = useState<TableSelection>({ tiles: [], blind: 0 });
  const reportSelection = useCallback((tiles: readonly TileId[], blind: number) => {
    const key = `${tiles.join()}|${blind}`;
    if (key === reported.current) return;
    reported.current = key;
    const next = { tiles: [...tiles], blind };
    setSelection(next);
    selectionListener.current?.(next);
  }, []);

  const coached = renderCoach !== undefined && coachOpen;
  const advice = hints.allowed && (coached || hints.cardMarks);
  const value = useMemo<TableContextValue>(
    () => ({
      client,
      snapshot,
      names: seatNames(snapshot),
      me: bottomSeat(snapshot),
      passAndPlay: isPassAndPlay(snapshot),
      act,
      ask: setQuestion,
      openSheet,
      cardOpen: cardOpen && showsRack,
      showCard: setCardOpen,
      suggested,
      coached,
      advice,
      reportSelection,
    }),
    [client, snapshot, act, openSheet, cardOpen, showsRack, suggested, coached, advice, reportSelection],
  );

  const suggest = useCallback((tiles: number[]) => {
    setSuggested((old) => (tiles.length === old.size && tiles.every((id) => old.has(id)) ? old : new Set(tiles)));
  }, []);
  const toggleCoach = async () => {
    const on = !coachOpen;
    if (on && !(await hints.request())) return;
    setCoachSwitch((old) => ({ ...old, on }));
    onCoachChange?.(on);
  };
  const coach: CoachToggle | null = renderCoach ? { open: coachOpen, toggle: toggleCoach } : null;
  const coachNode = coachOpen && view && renderCoach?.(snapshot, suggest, selection);
  const recap = events.recap.length > 0 && view && (
    <aside className="tbl-recap">
      <b>Since you last looked</b>
      <ul>
        {events.recap.map((line) => (
          <li key={line.seq}>{line.text}</li>
        ))}
      </ul>
      <button type="button" onClick={events.dismissRecap}>
        Got it
      </button>
    </aside>
  );
  // The recap goes first; the coach speaks once it has been read.
  const foldable = !recap && !!coachNode;
  const slot = (recap || coachNode) && (
    <div className={`tbl-coach${foldable && hintFor !== moment ? ' is-folded' : ''}`}>
      {recap || coachNode}
      {/* Phone held sideways: no room for a card, so the hint waits behind a button (CSS shows one or the other). */}
      {foldable && (
        <button type="button" className="tbl-hint" aria-expanded={hintFor === moment} onClick={() => setHintFor(hintFor === moment ? null : moment)}>
          <Icon name={hintFor === moment ? 'close' : 'bulb'} />
          {hintFor === moment ? 'Close' : 'Hint'}
        </button>
      )}
    </div>
  );

  const phase = view?.phase ?? table.phase;
  let screen: ReactNode;
  if (handoff) screen = <HandoffScreen handoff={handoff} />;
  else if (covered && viewer !== null) screen = <PrivacyCover player={viewer} onReveal={reveal} />;
  else if (phase.type === 'gameOver' && finalBoard !== snapshot.gameNumber) {
    screen = <Results result={phase.result} onSeeTable={() => setFinalBoard(snapshot.gameNumber)} onReview={onReview?.(snapshot.gameNumber)} onExit={onExit} />;
  } else if (view && (phase.type === 'charleston' || phase.type === 'charlestonVote' || phase.type === 'courtesy')) {
    screen = <Charleston rack={rack} coach={coach} coachSlot={slot} received={events.received} passed={events.passed} />;
  } else {
    screen = <Board rack={rack} coach={coach} coachSlot={slot} onResults={phase.type === 'gameOver' ? () => setFinalBoard(null) : undefined} />;
  }

  return (
    <TableContext.Provider value={value}>
      <div
        className="tbl-screen"
        data-motion={snapshot.speed === 'instant' ? 'off' : undefined}
        data-labels={settings.tileLabels || settings.largeTiles ? undefined : 'off'}
      >
        {screen}
        <TableSheets sheet={handoff || covered ? null : sheet} log={events.log} onExit={onExit} />
        <ConfirmDialog
          open={question !== null && !handoff && !covered}
          title={question?.title ?? ''}
          confirmLabel={question?.confirmLabel ?? ''}
          cancelLabel={question?.cancelLabel}
          tone={question?.tone}
          onCancel={() => setQuestion(null)}
          onConfirm={() => {
            setQuestion(null);
            question?.onConfirm();
          }}
        >
          <p>{question?.body}</p>
        </ConfirmDialog>
        <Toaster />
      </div>
    </TableContext.Provider>
  );
}
