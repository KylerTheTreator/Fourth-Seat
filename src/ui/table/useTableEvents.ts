import { useEffect, useRef, useState } from 'react';
import type { PassDirection, Seat, TileId } from '../../core';
import type { Claim, Exposure, GameEvent } from '../../engine/types';
import type { TableClient, TableUpdate } from '../../session/types';
import { playSound, vibrate } from '../feedback';
import type { SoundName } from '../feedback';
import { toast } from '../kit';
import { describeEvent, describeLostClaim, isToastWorthy, seatNames } from './describe';
import { isPassAndPlay, playerAt } from './legal';

export interface LogLine {
  seq: number;
  text: string;
  /** Anything but a discard. */
  major: boolean;
}

export interface CalledGroup {
  seq: number;
  seat: Seat;
  exposure: Exposure;
}

export interface TableEvents {
  /** This game since the table was opened, oldest first. */
  log: readonly LogLine[];
  /** Pass-and-play: what happened since this player last looked. */
  recap: readonly LogLine[];
  dismissRecap: () => void;
  /** Tiles the viewer got in the last Charleston or courtesy pass. */
  received: ReadonlySet<TileId>;
  /** The last completed pass, for the animation. */
  passed: { seq: number; direction: PassDirection } | null;
  /** The group another player has just shown, for the popup; null once it has been seen. */
  called: CalledGroup | null;
  dismissCalled: () => void;
  /** Remember what the viewer claimed, to explain it if they lose the tile. */
  noteClaim: (claim: Claim | null, seat?: Seat) => void;
}

const NONE: ReadonlySet<TileId> = new Set();
const RECAP_LINES = 6;

/**
 * The sound for an update: only the most telling event gets one, so fast bots do not rattle. A discard the player could
 * call sounds like any other: noticing it is part of the game.
 */
export function soundFor(update: TableUpdate): SoundName | null {
  const { events, snapshot } = update;
  const has = (type: GameEvent['type']) => events.some((event) => event.type === type);
  const me = snapshot.view?.seat;
  const end = events.find((event) => event.type === 'gameOver');
  if (end) return end.result.type === 'mahjong' ? 'mahjong' : 'end';
  if (has('handDead')) return 'end';
  if (has('exposed')) return 'expose';
  if (has('jokerExchanged') || has('blankExchanged')) return 'swap';
  if (has('charlestonPassed') || has('courtesyPassed')) return 'pass';
  const discard = events.find((event) => event.type === 'discarded');
  if (discard) {
    // Pass-and-play: whoever holds the phone put the tile down, even if the table is already the public one.
    const mine = discard.seat === me || (isPassAndPlay(snapshot) && playerAt(snapshot, discard.seat).kind === 'human');
    return mine ? 'discard' : 'discardOther';
  }
  if (events.some((event) => event.type === 'drew' && event.seat === me)) return 'yourTurn';
  if (has('drew')) return 'draw';
  return null;
}

/** The last group somebody other than `me` showed in these events. */
export function calledGroup(events: readonly GameEvent[], me: Seat | undefined): CalledGroup | null {
  const event = events.findLast((e) => e.type === 'exposed' && e.seat !== me);
  return event?.type === 'exposed' ? { seq: event.seq, seat: event.seat, exposure: event.exposure } : null;
}

/** Listens to the game: keeps the log, and turns events into toasts, sounds and vibration. */
export function useTableEvents(client: TableClient): TableEvents {
  const [game, setGame] = useState(() => client.getSnapshot().gameNumber);
  const [log, setLog] = useState<readonly LogLine[]>([]);
  const [recap, setRecap] = useState<readonly LogLine[]>([]);
  const [received, setReceived] = useState(NONE);
  const [passed, setPassed] = useState<TableEvents['passed']>(null);
  const [called, setCalled] = useState<CalledGroup | null>(null);
  const claimed = useRef<{ claim: Claim; seat: Seat } | null>(null);
  /** Pass-and-play: why a player lost a tile, kept until they hold the phone again. */
  const owed = useRef(new Map<number, string>());

  useEffect(
    () =>
      client.onUpdate((update) => {
        const { events, snapshot, seat, recap: isRecap } = update;
        const names = seatNames(snapshot);
        const lines = events.flatMap((event): LogLine[] => {
          const text = describeEvent(event, names);
          return text ? [{ seq: event.seq, text, major: event.type !== 'discarded' }] : [];
        });
        const newGame = events.some((event) => event.type === 'dealt');
        if (newGame) {
          setGame(snapshot.gameNumber);
          claimed.current = null;
          owed.current.clear();
        }
        // Pass-and-play repeats events for each player, hence the merge by number.
        setLog((old) => {
          const known = new Set(newGame ? [] : old.map((line) => line.seq));
          const fresh = lines.filter((line) => !known.has(line.seq));
          return newGame ? lines : fresh.length ? [...old, ...fresh] : old;
        });

        for (const event of events) {
          if (event.type === 'charlestonPassed' || event.type === 'courtesyPassed') {
            setPassed({ seq: event.seq, direction: event.type === 'charlestonPassed' ? event.direction : 'across' });
            setReceived(new Set(seat !== null ? (event.received[seat] ?? []) : []));
          } else if (event.type === 'discarded' || event.type === 'dealt') setReceived(NONE);
        }

        // The next player of a handoff gets it with their recap.
        const group = snapshot.handoff ? null : calledGroup(events, snapshot.view?.seat);
        if (events.some((event) => event.type === 'dealt' || event.type === 'gameOver') || snapshot.handoff) setCalled(null);
        else if (group) setCalled(group);

        if (isRecap) {
          // Several lines get a card above the rack. One line fits in a toast, unless the table shows it anyway.
          const told = lines.filter((line) => line.major || lines.length <= RECAP_LINES).slice(-RECAP_LINES);
          const why = snapshot.viewer !== null && owed.current.get(snapshot.viewer);
          if (why) {
            owed.current.delete(snapshot.viewer!);
            toast(why, { tone: 'warn', durationMs: 5000 });
          }
          setRecap(told.length > 1 ? told : []);
          const only = told.length === 1 && events.find((event) => event.seq === told[0].seq);
          if (only && isToastWorthy(only)) toast(told[0].text, { durationMs: 4000 });
          return;
        }
        if (snapshot.view === null) setRecap([]);

        for (const event of events) {
          const lost = claimed.current && describeLostClaim(claimed.current.claim, claimed.current.seat, event, names);
          // Toasts do not show on a handoff screen, and it is that player's business: tell them when they are back.
          if (lost && snapshot.handoff) owed.current.set(snapshot.playerAtSeat[claimed.current!.seat], lost);
          else if (lost) toast(lost, { tone: 'warn', durationMs: 5000 });
          // During a handoff the next player gets a recap instead.
          else if (isToastWorthy(event) && !snapshot.handoff) {
            const text = describeEvent(event, names);
            const mine = 'seat' in event && event.seat === snapshot.view?.seat;
            if (text && !mine) toast(text, { tone: event.type === 'handDead' ? 'warn' : 'info' });
          }
          if (event.type === 'exposed' || event.type === 'drew' || event.type === 'gameOver') claimed.current = null;
        }

        const sound = soundFor(update);
        if (sound) playSound(sound);
        const { view } = snapshot;
        const myTurn = view?.phase.type === 'turn' && view.phase.seat === view.seat;
        if (myTurn && events.some((event) => event.type === 'drew' || event.type === 'exposed')) vibrate(12);
        if (sound === 'mahjong') vibrate([30, 50, 30, 50, 60]);
      }),
    [client],
  );

  return {
    log: game === client.getSnapshot().gameNumber ? log : [],
    recap,
    dismissRecap: () => setRecap([]),
    received,
    passed,
    called,
    dismissCalled: () => setCalled(null),
    noteClaim: (claim, seat) => {
      claimed.current = claim && seat !== undefined ? { claim, seat } : null;
    },
  };
}
