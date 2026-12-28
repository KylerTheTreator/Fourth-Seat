import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { acrossFrom, isJoker, leftOf, rightOf, tileName } from '../../core';
import type { TileId } from '../../core';
import { Avatar, Button, Icon, toast } from '../kit';
import type { IconName } from '../kit';
import { CallActions, CallPrompt, ClaimButtons } from './CallPrompt';
import { useReportSelection, useSettled, useTable } from './context';
import { describeStatus } from './describe';
import { DockedCard } from './CardSheet';
import { Hud } from './Hud';
import type { CoachToggle } from './Hud';
import { jokerSwaps, legalOf, playerAt, windOf } from './legal';
import { Pool } from './Pool';
import { Rack } from './Rack';
import { signed } from './outcome';
import { Timer } from './Timer';
import { Meld, Opponent } from './Seats';
import { useCall, useCallWait } from './useCall';
import type { RackControl } from './useRack';
import './table.css';

const NO_TILES: ReadonlySet<TileId> = new Set();

const inside = (selector: string, x: number, y: number): boolean => {
  const box = document.querySelector(selector)?.getBoundingClientRect();
  return !!box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
};

interface ToolProps {
  icon: IconName;
  label: string;
  badge?: number;
  glow?: boolean;
  /** For a button that opens and closes something. */
  open?: boolean;
  anchor?: string;
  onClick: () => void;
}

export function Tool({ icon, badge, label, onClick, glow, open, anchor }: ToolProps) {
  return (
    <button type="button" data-anchor={anchor} className={`tbl-tool${glow ? ' is-glow' : ''}${open ? ' is-open' : ''}`} aria-expanded={open} onClick={onClick}>
      <Icon name={icon} />
      {label}
      {badge ? <span className="ui-badge">{badge}</span> : null}
    </button>
  );
}

export function SortTool({ rack }: { rack: RackControl }) {
  return (
    <Tool
      icon="sort"
      anchor="sort"
      label="Sort"
      onClick={() => toast(rack.pressSort() === 'suit' ? 'Sorted by suit' : 'Sorted by number', { durationMs: 1400 })}
    />
  );
}

export function CardTool() {
  const { cardOpen, showCard } = useTable();
  return <Tool icon="card" anchor="card" label="Card" open={cardOpen} onClick={() => showCard(!cardOpen)} />;
}

export interface BoardProps {
  rack: RackControl;
  coach: CoachToggle | null;
  coachSlot: ReactNode;
  /** After the game: a way back to the results. */
  onResults?: () => void;
}

/** The table from the deal to the last discard. Without a private view it is the public screen of pass-and-play. */
export function Board({ rack, coach, coachSlot, onResults }: BoardProps) {
  const { client, snapshot, me, passAndPlay, act, ask, openSheet, cardOpen, suggested, advice } = useTable();
  const { view, table } = snapshot;
  const [selected, setSelected] = useState<TileId | null>(null);
  const [hovering, setHovering] = useState<TileId | null>(null);
  const call = useCall();
  const wait = useCallWait();
  // A Pass meant for the last discard must not pass on the one that has just landed.
  const landed = useSettled(`${snapshot.gameNumber}:${table.discards.length}`, 250);
  const calling = call?.tile ?? null;
  // A tile lifted before the call must not be one tap from the table after it.
  useEffect(() => {
    if (calling !== null) setSelected(null);
  }, [calling]);

  const phase = view?.phase ?? table.phase;
  const myTurn = view !== null && phase.type === 'turn' && phase.seat === view.seat;
  const discards = legalOf(view, 'discard');
  const mahjong = legalOf(view, 'mahjong');
  // With autoDraw the session takes the tile in a moment: a Draw button would only flash up.
  const canDraw = snapshot.autoDraw ? null : legalOf(view, 'draw');
  const blanks = legalOf(view, 'exchangeBlank');
  const swaps = jokerSwaps(view);
  const swapCount = swaps.length + (blanks?.blanks.length ? 1 : 0);
  const strict = table.rules.mahjongMode === 'strict';
  const lifted = selected !== null && view?.rack.includes(selected) ? selected : null;
  const status = describeStatus(snapshot, advice);
  useReportSelection(call ? [...call.picked] : lifted !== null ? [lifted] : []);
  const mine = table.seats[me];
  const self = playerAt(snapshot, me);

  const discard = (tile: TileId) => {
    if (!view || !discards?.tiles.includes(tile)) return;
    // A refused tile stays lifted.
    const send = async () => {
      if (await act({ type: 'discard', seat: view.seat, tile })) setSelected((old) => (old === tile ? null : old));
    };
    if (mahjong?.matches.length && !strict) {
      ask({
        title: 'Pass on Mahjong?',
        body: 'Your hand is complete. If you discard, you play on.',
        confirmLabel: 'Discard',
        cancelLabel: 'Go back',
        onConfirm: () => void send(),
      });
    } else if (isJoker(tile)) {
      ask({
        title: 'Discard a joker?',
        body: 'Nobody can pick it up again, not even you.',
        confirmLabel: 'Discard it',
        cancelLabel: 'Keep it',
        onConfirm: () => void send(),
      });
    } else void send();
  };

  const declare = () => {
    if (!view) return;
    const send = () => void act({ type: 'mahjong', seat: view.seat });
    if (!strict) send();
    else {
      ask({
        title: 'Declare Mahjong?',
        body: 'Check your tiles against the card first. A wrong call makes your hand dead.',
        confirmLabel: 'Mahjong!',
        cancelLabel: 'Go back',
        tone: 'mahjong',
        onConfirm: send,
      });
    }
  };

  const tap = (tile: TileId) => {
    if (call) {
      if (call.claimable.has(tile)) call.toggle(tile);
    } else if (lifted !== tile) setSelected(tile);
    else if (discards) discard(tile);
    else setSelected(null);
  };

  const drawn = phase.type === 'turn' && phase.drawn !== null ? new Set([phase.drawn]) : NO_TILES;
  const swapIds = new Set(swaps.map((swap) => swap.exposureId));
  const dim = view && call ? new Set(view.rack.filter((id) => !call.claimable.has(id))) : NO_TILES;

  const drawButton = (
    <Button variant="primary" data-anchor="draw" icon="down" onClick={() => view && void act({ type: 'draw', seat: view.seat })}>
      Draw
    </Button>
  );
  const discardButton = (
    <Button
      data-anchor="discard"
      variant={mahjong ? 'plain' : 'primary'}
      icon={mahjong ? undefined : 'up'}
      disabled={!discards || lifted === null || !discards.tiles.includes(lifted)}
      aria-label={lifted !== null ? `Discard ${tileName(lifted)}` : 'Discard'}
      onClick={() => lifted !== null && discard(lifted)}
    >
      Discard
    </Button>
  );

  const classes = ['tbl', 'tbl-board', 'ui-felt'];
  if (call) classes.push('is-call');
  if (!view) classes.push('is-public');
  if (cardOpen) classes.push('is-card');
  if (view && mine.dead) classes.push('is-my-hand-dead');

  return (
    <div className={classes.join(' ')}>
      <Hud coach={coach} />
      <Opponent seat={acrossFrom(me)} position="across" swappable={swapIds} />
      <Opponent seat={leftOf(me)} position="left" swappable={swapIds} />
      <Pool hovering={hovering} hideLatest={call !== null} />
      <Opponent seat={rightOf(me)} position="right" swappable={swapIds} />
      {call && !cardOpen && <div className="tbl-scrim" />}
      <DockedCard />

      <section data-anchor={`seat-${me}`} className={`tbl-mine${mine.exposures.length > 1 ? ' is-stacked' : ''}${mine.exposures.length > 2 ? ' is-crowded' : ''}${myTurn ? ' is-turn' : ''}`}>
        {!view && <Avatar name={self.name} avatar={self.avatar} chair={self.index} wind={windOf(me)} />}
        <div className="tbl-say" role="status">
          <b>{view ? status.title : self.name}</b>
          <span>{view ? status.detail : `${signed(self.score)} · ${status.title}`}</span>
        </div>
        {/* The card hides the discards, and the clock beside the latest one. */}
        {view && cardOpen && !passAndPlay && !call && snapshot.timer && <Timer {...snapshot.timer} quiet />}
        {mine.exposures.length > 0 && (
          <button type="button" data-anchor={`exposures-${me}`} className="tbl-melds" aria-label="Your exposed groups. Look closer" onClick={() => openSheet({ type: 'seat', seat: me })}>
            {mine.exposures.map((exposure) => (
              <Meld key={exposure.id} exposure={exposure} canSwap={swapIds.has(exposure.id)} />
            ))}
          </button>
        )}
      </section>

      <div className="tbl-dock">
        {call && <CallPrompt call={call} />}
        {view && coachSlot}
        {view ? (
          <Rack
            slots={rack.slots}
            selected={lifted !== null && !call ? new Set([lifted]) : NO_TILES}
            marked={call ? call.picked : suggested}
            dimmed={dim}
            fresh={drawn}
            onTap={tap}
            onMove={rack.move}
            onThrow={discards ? discard : undefined}
            // With the card open only the discards beside it are felt to throw it on.
            canThrow={(tile, x, y) => !!discards?.tiles.includes(tile) && (!cardOpen || (inside('.tbl-pool', x, y) && !inside('.tbl-card', x, y)))}
            onHover={setHovering}
          />
        ) : (
          <div className="tbl-rack is-closed">{!onResults && <ClaimButtons />}</div>
        )}
      </div>

      {call && passAndPlay ? (
        <CallActions call={call} />
      ) : onResults ? (
        <footer className="tbl-acts is-single">
          <Button variant="primary" onClick={onResults}>
            Back to the result
          </Button>
        </footer>
      ) : view && !passAndPlay ? (
        <footer className="tbl-acts is-play">
          <div className="tbl-tools">
            <SortTool rack={rack} />
            <CardTool />
            <Tool icon="swap" anchor="swap" label="Swap" badge={swapCount} glow={swapCount > 0} onClick={() => openSheet({ type: 'swap' })} />
            {mahjong && !call && (
              <Button variant="mahjong" data-anchor="mahjong" onClick={declare}>
                Mahjong!
              </Button>
            )}
          </div>
          {call ? (
            <CallActions call={call} />
          ) : (
            <div className="tbl-moves">
              <Button data-anchor="claim-pass" disabled={!wait.live} onClick={() => landed() && wait.pass()}>
                Pass
              </Button>
              <Button data-anchor="call" disabled={!wait.live || wait.spent} onClick={() => landed() && wait.call()}>
                Call
              </Button>
              {canDraw ? drawButton : discardButton}
            </div>
          )}
        </footer>
      ) : view ? (
        <footer className="tbl-acts">
          {!(mahjong && swapCount) && <SortTool rack={rack} />}
          <CardTool />
          {(!mahjong || swapCount > 0) && (
            <Tool icon="swap" anchor="swap" label="Swap" badge={swapCount} glow={swapCount > 0} onClick={() => openSheet({ type: 'swap' })} />
          )}
          {canDraw ? (
            drawButton
          ) : view.legal.length === 0 && phase.type !== 'gameOver' ? (
            <Button onClick={client.hideRack}>Hide my tiles</Button>
          ) : (
            discardButton
          )}
          {mahjong && (
            <Button variant="mahjong" data-anchor="mahjong" onClick={declare}>
              Mahjong!
            </Button>
          )}
        </footer>
      ) : null}
    </div>
  );
}
