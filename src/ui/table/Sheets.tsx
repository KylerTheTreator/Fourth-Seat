import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyzeCard } from '../../card';
import type { Card, HandAnalysis } from '../../card';
import { kindOf, sortTiles, tileName } from '../../core';
import type { Seat, TileId, TileKind } from '../../core';
import type { SeatView } from '../../engine/types';
import type { GameSpeed, TableSnapshot } from '../../session/types';
import { updateSettings, useSettings } from '../../shared';
import type { Settings, SoundVolume } from '../../shared';
import { CardView } from '../cardview/CardView';
import { VOLUMES, changeVolume } from '../feedback';
import { closestHands, countTip, getPins, pinOwner, setPins, togglePin, usePins, wantsTip } from '../cardview/pins';
import { useHints } from '../hintsContract';
import { Button, Icon, ListRow, SegmentedControl, Sheet, Toggle } from '../kit';
import { Tile } from '../Tile';
import { useTable } from './context';
import type { TableSheet } from './context';
import { DEAD_REASONS, plural, possessive } from './describe';
import { GROUP_NAMES, jokerSwaps, legalOf, playerAt, poolOf, windOf } from './legal';
import { signed } from './outcome';
import { RulesSummary } from './RulesSummary';
import type { LogLine } from './useTableEvents';
import './sheets.css';

const WINDS: Record<string, string> = { E: 'East', S: 'South', W: 'West', N: 'North' };

function MenuSheet({ onClose, onExit }: { onClose: () => void; onExit: () => void }) {
  const { snapshot, openSheet, ask } = useTable();
  const saved = snapshot.players.every((player) => player.kind !== 'remote');
  // Only the host's own player is 'human' in an online game; the table lives on the host's device.
  const hosting = !saved && snapshot.players[snapshot.perspective].kind === 'human';
  const leave = () => {
    if (!hosting) return onExit();
    ask({
      title: 'End the game for everyone?',
      body: 'You are the host. If you leave, the table closes for all players and the game cannot be continued.',
      confirmLabel: 'End the game',
      cancelLabel: 'Stay',
      tone: 'mahjong',
      onConfirm: onExit,
    });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={snapshot.paused ? 'Paused' : 'Menu'}
      subtitle={`Game ${snapshot.gameNumber}, ${snapshot.card.name}`}
      footer={
        <Button variant="primary" onClick={onClose}>
          Resume
        </Button>
      }
    >
      <ListRow icon="list" title="What happened" hint="Every discard, call and swap" onClick={() => openSheet({ type: 'log' })} />
      <ListRow icon="card" title="The card" onClick={() => openSheet({ type: 'card' })} />
      <ListRow icon="book" title="Rules at a glance" onClick={() => openSheet({ type: 'rules' })} />
      <ListRow icon="gear" title="Settings" onClick={() => openSheet({ type: 'settings' })} />
      <ListRow
        icon="exit"
        title="Leave the table"
        hint={
          saved ? 'Your game is kept, so you can come back to it' : hosting ? 'You are the host: this ends the game for everyone' : 'The others play on without you'
        }
        danger
        onClick={leave}
      />
    </Sheet>
  );
}

function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { client, snapshot } = useTable();
  const settings = useSettings();
  // A guest's phone cannot set the speed: the bots live with the host.
  const bots = snapshot.canStartNextGame && snapshot.players.some((player) => player.kind === 'bot');
  return (
    <Sheet open onClose={onClose} title="Settings">
      {bots && (
        <div className="tbl-setting">
          <b>Bot speed</b>
          <SegmentedControl<GameSpeed>
            label="Bot speed"
            value={snapshot.speed}
            onChange={(speed) => {
              updateSettings({ botSpeed: speed }); // remembered: a resumed game takes its speed from Settings
              client.setSpeed(speed);
            }}
            options={[
              { value: 'slow', label: 'Slow' },
              { value: 'normal', label: 'Normal' },
              { value: 'fast', label: 'Fast' },
              { value: 'instant', label: 'Instant' },
            ]}
          />
        </div>
      )}
      <div className="tbl-setting">
        <b>Theme</b>
        <SegmentedControl<Settings['theme']>
          label="Theme"
          value={settings.theme}
          onChange={(theme) => updateSettings({ theme })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </div>
      <Toggle label="Large tiles" hint="Bigger tiles with bold numbers" checked={settings.largeTiles} onChange={(largeTiles) => updateSettings({ largeTiles })} />
      <Toggle label="Corner labels" hint="Small numbers and letters on tiles" checked={settings.tileLabels} onChange={(tileLabels) => updateSettings({ tileLabels })} />
      <div className="tbl-setting">
        <b>Sound effects</b>
        <SegmentedControl<SoundVolume> label="Sound effects" value={settings.soundVolume} onChange={(soundVolume) => changeVolume({ soundVolume })} options={VOLUMES} />
      </div>
      <div className="tbl-setting">
        <b>Music</b>
        <SegmentedControl<SoundVolume> label="Music" value={settings.musicVolume} onChange={(musicVolume) => changeVolume({ musicVolume })} options={VOLUMES} />
      </div>
      <Toggle label="Vibration" checked={settings.haptics} onChange={(haptics) => updateSettings({ haptics })} />
      <Toggle label="Turn off animation" checked={settings.reducedMotion} onChange={(reducedMotion) => updateSettings({ reducedMotion })} />
    </Sheet>
  );
}

const PILES: readonly { name: string; has: (kind: TileKind) => boolean }[] = [
  { name: 'Bams', has: (kind) => /^\dB$/.test(kind) },
  { name: 'Craks', has: (kind) => /^\dC$/.test(kind) },
  { name: 'Dots', has: (kind) => /^\dD$/.test(kind) },
  { name: 'Winds, dragons and the rest', has: (kind) => !/^\d[BCD]$/.test(kind) },
];

/** On a small phone a long game's discards overlap; here every one is readable, sorted, so you can see what is gone. */
function DiscardsSheet({ onClose }: { onClose: () => void }) {
  const { settled, latest } = poolOf(useTable().snapshot.table);
  const all = sortTiles([...settled, ...(latest ? [latest] : [])].map((tile) => tile.id));
  return (
    <Sheet open onClose={onClose} title="Discards" subtitle={`${plural(all.length, 'tile')} on the table, sorted`}>
      {PILES.map(({ name, has }) => {
        const tiles = all.filter((id) => has(kindOf(id)));
        return (
          tiles.length > 0 && (
            <section key={name}>
              <h3>{name}</h3>
              <div className="tbl-pick is-small">
                {tiles.map((id) => (
                  <Tile key={id} kind={kindOf(id)} id={id} className={id === latest?.id ? 'is-latest' : undefined} hint={id === latest?.id ? 'the latest' : undefined} />
                ))}
              </div>
            </section>
          )
        );
      })}
    </Sheet>
  );
}

function LogSheet({ onClose, log }: { onClose: () => void; log: readonly LogLine[] }) {
  return (
    <Sheet open onClose={onClose} title="What happened" subtitle="Newest first">
      {log.length === 0 && <p>Nothing yet.</p>}
      <ol className="tbl-log">
        {[...log].reverse().map((line) => (
          <li key={line.seq} className={line.major ? 'is-major' : undefined}>
            {line.text}
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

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

/** The printed card, the viewer's pins and, once they agree to hints, the marks. */
function CardSheet({ onClose }: { onClose: () => void }) {
  const { client, snapshot, me } = useTable();
  const { card, table } = snapshot;
  const hints = useHints();
  const owner = pinOwner(snapshot);
  const [pinned, pin] = usePins(owner);
  const [note, setNote] = useState<CardNote | null>(null);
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
  const facts = [plural(card.hands.length, 'hand')];
  // Which hands are out is a hint too.
  if (analysis && table.seats[me].exposures.length > 0) {
    facts[0] = `${analysis.filter((hand) => hand.possible).length} of ${card.hands.length} hands still possible`;
  }
  if (pinned.length) facts.push(`${pinned.length} pinned`);
  return (
    <Sheet open onClose={onClose} title={card.name} subtitle={facts.join(' · ')} tall className="tbl-card-sheet">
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
        {real && tiles !== null && (
          <div className="tbl-card-hints" role="group" aria-label="Hints">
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
      </CardView>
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

/** A player's exposures at a size you can tap, with the joker swaps on them. */
function Exposures({ seat, onDone }: { seat: Seat; onDone: () => void }) {
  const { snapshot, act } = useTable();
  const swaps = jokerSwaps(snapshot.view);
  const { exposures } = snapshot.table.seats[seat];
  return (
    <>
      {exposures.map((exposure) => {
        const swap = swaps.find((s) => s.exposureId === exposure.id);
        const give = async () => {
          if (swap && (await act({ type: 'exchangeJoker', seat: snapshot.view!.seat, ...swap }))) onDone();
        };
        return (
          <div key={exposure.id} className="tbl-expo">
            <span className="tbl-expo-tiles">
              {exposure.tiles.map((id) => {
                const joker = kindOf(id) === 'J';
                return <Tile key={id} kind={kindOf(id)} id={id} highlighted={joker && !!swap} onClick={joker && swap ? () => void give() : undefined} hint={joker && swap ? 'tap to swap' : undefined} />;
              })}
            </span>
            <span className="tbl-expo-text">
              <b>{GROUP_NAMES[exposure.tiles.length]}</b>
              {swap && (
                <Button variant="primary" onClick={() => void give()}>
                  Give {tileName(swap.tile)}, take joker
                </Button>
              )}
            </span>
          </div>
        );
      })}
    </>
  );
}

function SeatSheet({ seat, onClose }: { seat: Seat; onClose: () => void }) {
  const { snapshot, names, me, act } = useTable();
  const player = playerAt(snapshot, seat);
  const { rackCount, exposures, dead } = snapshot.table.seats[seat];
  const canChallenge = legalOf(snapshot.view, 'challenge')?.targets.includes(seat);
  const facts = [WINDS[windOf(seat)], `${rackCount} concealed`, signed(player.score)];
  if (player.difficulty) facts.push(`${player.difficulty} bot`);
  return (
    <Sheet
      open
      onClose={onClose}
      title={seat === me ? 'Your exposed groups' : player.name}
      subtitle={facts.join(' · ')}
      footer={
        canChallenge && (
          <Button
            variant="mahjong"
            onClick={async () => {
              if (await act({ type: 'challenge', seat: snapshot.view!.seat, target: seat })) onClose();
            }}
          >
            Call this hand dead
          </Button>
        )
      }
    >
      {dead && <p className="tbl-note is-warn">{possessive(names[seat])} hand is dead: {DEAD_REASONS[dead.reason]}.</p>}
      {!player.connected && <p className="tbl-note is-warn">Lost the connection. The computer plays for them until they are back.</p>}
      {exposures.length === 0 && <p>No exposed groups yet.</p>}
      <Exposures seat={seat} onDone={onClose} />
    </Sheet>
  );
}

function BlankSwap({ onDone }: { onDone: () => void }) {
  const { snapshot, act } = useTable();
  const legal = legalOf(snapshot.view, 'exchangeBlank');
  if (!legal?.blanks.length || !legal.discards.length) return null;
  const take = async (discard: TileId) => {
    if (await act({ type: 'exchangeBlank', seat: snapshot.view!.seat, blank: legal.blanks[0], discard })) onDone();
  };
  return (
    <section>
      <h3>Give a blank, take any of these</h3>
      <div className="tbl-pick">
        {legal.discards.map((id) => (
          <Tile key={id} kind={kindOf(id)} id={id} onClick={() => void take(id)} hint="take it" />
        ))}
      </div>
    </section>
  );
}

function SwapSheet({ onClose }: { onClose: () => void }) {
  const { snapshot, names } = useTable();
  const owners = [...new Set(jokerSwaps(snapshot.view).map((s) => s.owner))];
  const blanks = legalOf(snapshot.view, 'exchangeBlank');
  const none = owners.length === 0 && !blanks?.blanks.length;
  return (
    <Sheet open onClose={onClose} title={owners.length === 0 && blanks?.blanks.length ? 'Swap a blank' : 'Swap for a joker'}>
      {none && (
        <p>
          On your turn, if an exposed group holds a joker and you have the real tile, you can trade the two. Right now there is
          nothing you can swap.
        </p>
      )}
      {owners.map((owner) => (
        <section key={owner}>
          <h3>{possessive(names[owner])} groups</h3>
          <Exposures seat={owner} onDone={onClose} />
        </section>
      ))}
      <BlankSwap onDone={onClose} />
    </Sheet>
  );
}

/** The one sheet that is open, if any. */
export function TableSheets({ sheet, log, onExit }: { sheet: TableSheet | null; log: readonly LogLine[]; onExit: () => void }) {
  const { openSheet, snapshot } = useTable();
  const close = () => openSheet(null);
  switch (sheet?.type) {
    case undefined:
      return null;
    case 'menu':
      return <MenuSheet onClose={close} onExit={onExit} />;
    case 'settings':
      return <SettingsSheet onClose={close} />;
    case 'rules':
      return (
        <Sheet open onClose={close} title="Rules at a glance" tall>
          <RulesSummary rules={snapshot.table.rules} />
        </Sheet>
      );
    case 'log':
      return <LogSheet onClose={close} log={log} />;
    case 'discards':
      return <DiscardsSheet onClose={close} />;
    case 'card':
      return <CardSheet onClose={close} />;
    case 'swap':
      return <SwapSheet onClose={close} />;
    case 'seat':
      return <SeatSheet seat={sheet.seat} onClose={close} />;
  }
}
