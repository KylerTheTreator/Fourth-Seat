/** The card during a game: above the player's own tiles while they can see them, else as a sheet over everything. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { analyzeCard } from '../../card';
import type { Card, HandAnalysis } from '../../card';
import { kindOf } from '../../core';
import type { Seat, TileKind } from '../../core';
import type { SeatView } from '../../engine/types';
import type { TableSnapshot } from '../../session/types';
import { CardView } from '../cardview/CardView';
import { closestHands, countTip, getPins, pinOwner, setPins, togglePin, usePins, wantsTip } from '../cardview/pins';
import { useHints } from '../hintsContract';
import { Button, Icon, IconButton, Sheet, Toggle } from '../kit';
import { slideCard } from './cardSlide';
import { useTable } from './context';
import { plural } from './describe';
import { legalOf } from './legal';
import './sheets.css';
import './cardpanel.css';

/** What the analysis depends on, as text: the bots play on behind the card, mostly without changing any of it. */
function tilesInPlay(snapshot: TableSnapshot, me: Seat): string | null {
  const { view } = snapshot;
  if (!view || view.phase.type === 'gameOver') return null;
  return JSON.stringify([view.rack.map(kindOf), exposedGroups(view), deadTiles(snapshot, me)]);
}

function analyse(card: Card, tiles: string | null): HandAnalysis[] {
  if (tiles === null) return [];
  const [rack, exposed, gone] = JSON.parse(tiles) as [TileKind[], ReturnType<typeof exposedGroups>, TileKind[]];
  return analyzeCard(card, rack, exposed, gone);
}

interface CardNote {
  text: string;
  /** The pins to go back to. */
  undo?: readonly string[];
}

/** Escape and the Android back gesture close it, as they do a dialog; otherwise back would leave the table. */
function useCloseRequest(onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if ('CloseWatcher' in window) {
      const watcher = new (window.CloseWatcher as new () => EventTarget & { destroy(): void })();
      watcher.addEventListener('close', () => close.current());
      return () => watcher.destroy();
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

/** Drag it to resize the card, tap it to switch between the full and the short size (cardSlide.ts). */
function Grip() {
  const grip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => (grip.current ? slideCard(grip.current) : undefined), []);
  return <div ref={grip} className="tbl-card-grip" data-anchor="card-grip" role="separator" tabIndex={0} aria-label="Size of the card" />;
}

/**
 * The frame of the card at the table: it hangs down over the opponents and the discards and ends above the player's
 * strip, rack and buttons, which stay live. Board and Charleston give it its place in their grids (cardpanel.css).
 */
interface PanelProps {
  name: string;
  /** Always at its full size, without a handle. */
  fixed: boolean;
  onClose: () => void;
  onTouch: () => void;
  /** A second button in the corner. */
  tool: ReactNode;
  children: ReactNode;
}

function Panel({ name, fixed, onClose, onTouch, tool, children }: PanelProps) {
  const box = useRef<HTMLElement>(null);
  useCloseRequest(onClose);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  return (
    <section ref={box} className="tbl-card tbl-card-sheet" aria-label={name} tabIndex={-1} onPointerDown={onTouch}>
      <div className="ui-sheet-body">{children}</div>
      <div className="tbl-card-corner">
        {tool}
        <IconButton icon="close" label="Close the card" onClick={onClose} />
      </div>
      {!fixed && <Grip />}
    </section>
  );
}

/** The card above the player's own tiles, for as long as it is open. `fixed`: there is nothing behind it to look at. */
export function DockedCard({ fixed = false }: { fixed?: boolean }) {
  const { cardOpen, showCard } = useTable();
  if (!cardOpen) return null;
  return (
    <>
      {!fixed && <div className="tbl-card-room" />}
      <CardSheet docked fixed={fixed} onClose={() => showCard(false)} />
    </>
  );
}

/** The printed card, the viewer's pins and, once they agree to hints, the marks. */
export function CardSheet({ onClose, docked = false, fixed = false }: { onClose: () => void; docked?: boolean; fixed?: boolean }) {
  const { client, snapshot, me } = useTable();
  const { card, table } = snapshot;
  const hints = useHints();
  const owner = pinOwner(snapshot);
  const [pinned, pin] = usePins(owner);
  const [note, setNote] = useState<CardNote | null>(null);
  /** Short screens: the hint controls wait behind a bulb, for every line of the card counts there (CSS shows one or the other). */
  const [unfolded, setUnfolded] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  // Lessons have no saved pins, and no hints to offer either.
  const real = !!owner?.saved;
  const tiles = tilesInPlay(snapshot, me);
  const marks = hints.allowed && hints.cardMarks && tiles !== null;
  const analysis = useMemo(() => (marks ? analyse(card, tiles) : undefined), [card, marks, tiles]);

  const [tip] = useState(() => real && pinned.length === 0 && wantsTip());
  useEffect(() => {
    if (tip) countTip();
  }, [tip]);

  const onToggle = useCallback(
    (handId: string) => {
      setNote(null);
      pin(togglePin(getPins(pinOwner(client.getSnapshot())), handId));
    },
    [client, pin],
  );
  const onClear = useCallback(() => {
    setNote({ text: pinned.length === 1 ? 'Hand unpinned.' : `${pinned.length} hands unpinned.`, undo: pinned });
    pin([]);
  }, [pin, pinned]);

  const showMarks = async (on: boolean) => {
    if (!on) hints.setCardMarks(false);
    else if (await hints.request()) hints.setCardMarks(true);
  };
  const pinClosest = async () => {
    if (!owner || !(await hints.request())) return;
    // The game may have moved on while the question was open.
    const now = client.getSnapshot();
    const still = pinOwner(now);
    if (still?.game !== owner.game || still.player !== owner.player) return;
    const before = getPins(still);
    const fresh = closestHands(analyse(card, tilesInPlay(now, me))).filter((id) => !before.includes(id));
    if (fresh.length) setPins(still, [...before, ...fresh]);
    setNote(fresh.length ? { text: `Pinned the closest ${plural(fresh.length, 'hand')}.`, undo: before } : { text: 'The closest hands are already pinned.' });
  };
  // The note and the pins it speaks of are at the top.
  useEffect(() => {
    if (note) top.current?.closest('.ui-sheet-body')?.scrollTo({ top: 0 });
  }, [note]);

  const pins = useMemo(() => ({ ids: pinned, onToggle, onClear }), [pinned, onToggle, onClear]);
  // Which hands are out is a hint too.
  const possible =
    analysis && table.seats[me].exposures.length > 0
      ? `${analysis.filter((hand) => hand.possible).length} of ${card.hands.length} hands still possible`
      : null;
  const offers = real && tiles !== null;
  const content = (
    <>
      <div ref={top} role="status">
        {note && (
          <p className="tbl-card-note">
            {note.text}
            {note.undo && (
              <button
                type="button"
                onClick={() => {
                  if (note.undo) pin(note.undo);
                  setNote(null);
                }}
              >
                Undo
              </button>
            )}
          </p>
        )}
      </div>
      <CardView card={card} filterable analysis={analysis} pins={owner ? pins : undefined}>
        {offers && (
          <div className={unfolded ? 'tbl-card-hints is-open' : 'tbl-card-hints'} role="group" aria-label="Hints">
            <Toggle label="Show how close I am" checked={marks} onChange={(on) => void showMarks(on)} />
            <Button icon="pin" onClick={() => void pinClosest()}>
              Pin the closest hands for me
            </Button>
          </div>
        )}
        {tip && pinned.length === 0 && (
          <p className="tbl-card-tip">
            Tap the pin <Icon name="pin" /> to keep a hand at the top.
          </p>
        )}
        {docked && possible && <p className="tbl-card-tip">{possible}</p>}
      </CardView>
    </>
  );
  if (docked) {
    // The countdown of a call goes on beside the card, until the player turns to the card to think about it.
    const think = () => {
      if (snapshot.timer && legalOf(snapshot.view, 'claim')) client.holdTimer();
    };
    return (
      <Panel
        name={card.name}
        fixed={fixed}
        onClose={onClose}
        onTouch={think}
        tool={
          offers && (
            <IconButton
              icon="bulb"
              label="Hints for the card"
              className={marks ? 'tbl-card-bulb is-on' : 'tbl-card-bulb'}
              aria-expanded={unfolded}
              onClick={() => {
                setUnfolded(!unfolded);
                top.current?.closest('.ui-sheet-body')?.scrollTo({ top: 0 });
              }}
            />
          )
        }
      >
        {content}
      </Panel>
    );
  }
  const facts = [possible ?? plural(card.hands.length, 'hand')];
  if (pinned.length) facts.push(`${pinned.length} pinned`);
  return (
    <Sheet open onClose={onClose} title={card.name} subtitle={facts.join(' · ')} tall className="tbl-card-sheet">
      {content}
    </Sheet>
  );
}

const exposedGroups = (view: SeatView) =>
  view.seats[view.seat].exposures.map((e) => ({
    kind: e.kind,
    size: e.tiles.length as 3 | 4 | 5 | 6,
    jokers: e.tiles.filter((id) => kindOf(id) === 'J').length,
  }));

/** Tiles seen lying elsewhere, as `analyzeCard` wants them: discards, and natural tiles in other exposures. */
function deadTiles(snapshot: TableSnapshot, me: Seat) {
  const { table, view } = snapshot;
  const open = view?.phase.type === 'callWindow' ? view.phase.tile : null;
  // With blanks in play a discard can still be fetched back.
  const lost = table.rules.blanks > 0 ? [] : table.discards;
  return [
    ...lost.filter((d) => d.claimedBy === null && d.tile !== open).map((d) => kindOf(d.swappedForBlank ?? d.tile)),
    ...table.seats.flatMap((seat, i) => (i === me ? [] : seat.exposures.flatMap((e) => e.tiles.map(kindOf)))).filter((kind) => kind !== 'J'),
  ];
}
