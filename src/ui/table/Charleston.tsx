import { useState } from 'react';
import type { ReactNode } from 'react';
import { acrossFrom, isJoker, kindOf, leftOf, passTarget, relativePosition, rightOf } from '../../core';
import type { PassDirection, Seat, TileId } from '../../core';
import { Avatar, Button, Icon, SegmentedControl } from '../kit';
import type { IconName } from '../kit';
import { Tile } from '../Tile';
import { CardTool, SortTool } from './Board';
import { DockedCard } from './CardSheet';
import { useReportSelection, useSettled, useTable } from './context';
import { listNames } from './describe';
import { CoachButton, MenuButton } from './Hud';
import type { CoachToggle } from './Hud';
import { legalOf, playerAt, windOf } from './legal';
import { Rack } from './Rack';
import type { RackControl } from './useRack';
import type { TableEvents } from './useTableEvents';
import './table.css';
import './charleston.css';

type Blind = 0 | 1 | 2 | 3;
const WORDS = ['No', 'One', 'Two', 'Three'];

/** The seven passes of a full Charleston: two rounds of three, then the courtesy pass. */
function Steps({ now, second, courtesy }: { now: number; second: boolean; courtesy: boolean }) {
  const steps: (IconName | null)[] = ['right', 'up', 'left'];
  if (second) steps.push(null, 'left', 'up', 'right');
  if (courtesy) steps.push(null, 'swap');
  let index = -1;
  return (
    <ol className="tbl-steps" aria-hidden="true">
      {steps.map((icon, i) => {
        if (!icon) return <li key={i} className="is-gap" />;
        index++;
        // Without a second Charleston the courtesy pass is still step 6.
        const step = icon === 'swap' ? 6 : index;
        const state = step < now ? 'is-done' : step === now ? 'is-now' : step > 2 ? 'is-opt' : '';
        return (
          <li key={i} className={state}>
            <Icon name={icon} />
          </li>
        );
      })}
    </ol>
  );
}

const ARC: Record<PassDirection, [string, string]> = {
  right: ['M300 262Q340 246 340 190', 'M331 200 340 189 349 200'],
  left: ['M66 262Q26 246 26 190', 'M17 200 26 189 35 200'],
  across: ['M183 128V92', 'M174 102 183 91 192 102'],
};

/** A little plan of the table: who gives to whom, and who is ready. */
function Plan({ to, ready, children }: { to: PassDirection | null; ready: readonly boolean[]; children: ReactNode }) {
  const { snapshot, me } = useTable();
  const seat = (at: Seat, place: string) => {
    const player = playerAt(snapshot, at);
    const position = relativePosition(me, at);
    return (
      <div data-anchor={`seat-${at}`} className={`tbl-plan-seat is-${place}${position === to ? ' is-to' : ''}`}>
        <Avatar name={player.name} avatar={player.avatar} chair={player.index} wind={windOf(at)} />
        <span>
          {player.name}
          {ready[at] && <Icon name="check" className="tbl-ready" />}
          {ready[at] && <span className="ui-sr"> is ready</span>}
        </span>
      </div>
    );
  };
  return (
    <main className="tbl-plan">
      {to && (
        <svg className="tbl-arc" viewBox="0 0 366 330" preserveAspectRatio="none" aria-hidden="true">
          <path d={ARC[to][0]} />
          <path className="is-tip" d={ARC[to][1]} />
        </svg>
      )}
      {seat(acrossFrom(me), 'n')}
      {seat(leftOf(me), 'l')}
      {seat(rightOf(me), 'r')}
      <div className={to ? 'tbl-tray' : 'tbl-tray is-question'}>{children}</div>
    </main>
  );
}

export interface CharlestonProps {
  rack: RackControl;
  coach: CoachToggle | null;
  coachSlot: ReactNode;
  /** Tiles that arrived with the last pass; they carry a dot. */
  received: ReadonlySet<TileId>;
  passed: TableEvents['passed'];
}

/** Everything before the first discard: the passes, the vote on a second Charleston and the courtesy pass. */
export function Charleston({ rack, coach, coachSlot, received, passed }: CharlestonProps) {
  const { client, snapshot, names, me, passAndPlay, act, cardOpen, suggested } = useTable();
  const view = snapshot.view!;
  const phase = view.phase;
  const step = phase.type === 'charleston' ? `${phase.round}${phase.direction}${phase.mustPassOwn}` : phase.type;
  const [choice, setChoice] = useState<{ step: string; tiles: TileId[]; blind: Blind }>({ step: '', tiles: [], blind: 0 });
  const current = choice.step === step ? choice : { step, tiles: [], blind: 0 as Blind };
  useReportSelection(current.tiles, current.blind);
  // Quick bots answer at once, and the next step puts its own button under the finger.
  const settled = useSettled(step);
  if (phase.type !== 'charleston' && phase.type !== 'charlestonVote' && phase.type !== 'courtesy') return null;

  const pass = legalOf(view, 'pass');
  const courtesy = legalOf(view, 'courtesy');
  const vote = legalOf(view, 'charlestonVote');
  const allowed = new Set(pass?.tiles ?? courtesy?.tiles ?? []);
  const sent: readonly TileId[] =
    phase.type === 'charleston' ? (phase.mine?.tiles ?? []) : phase.type === 'courtesy' ? (phase.mine ?? []) : [];
  const done = phase.mine !== null;
  const blind = phase.type === 'charleston' ? (phase.mine?.blind ?? current.blind) : 0;
  const tiles = done ? sent : current.tiles.filter((id) => view.rack.includes(id));
  const limit = phase.type === 'charlestonVote' || done ? 0 : 3 - blind;

  const direction: PassDirection | null = phase.type === 'charleston' ? phase.direction : phase.type === 'courtesy' ? 'across' : null;
  const receiver = direction && names[passTarget(me, direction)];
  const giver = direction && names[passTarget(me, direction === 'right' ? 'left' : direction === 'left' ? 'right' : 'across')];
  const waiting = `Waiting for ${listNames(([0, 1, 2, 3] as const).filter((s) => s !== me && !phase.ready[s]).map((s) => names[s])) || 'the others'}`;

  const toggle = (id: TileId) => {
    if (tiles.includes(id)) setChoice({ ...current, tiles: tiles.filter((t) => t !== id) });
    else if (allowed.has(id) && tiles.length < limit) setChoice({ ...current, tiles: [...tiles, id] });
  };
  const send = () => {
    if (!settled()) return;
    if (pass) void act({ type: 'pass', seat: view.seat, tiles: [...tiles], blind });
    else if (courtesy) void act({ type: 'courtesy', seat: view.seat, tiles: [...tiles] });
  };

  const answer = (stop: boolean) => {
    if (settled()) void act({ type: 'charlestonVote', seat: view.seat, stop });
  };

  const missing = limit - tiles.length;
  let title: string;
  let now: number;
  let message: ReactNode;
  if (phase.type === 'charleston') {
    title = `Pass ${phase.direction}`;
    now = (phase.round === 1 ? ['right', 'across', 'left'] : ['left', 'across', 'right']).indexOf(phase.direction) + (phase.round - 1) * 3;
    if (done) message = waiting;
    else if (phase.mustPassOwn === me) message = 'Everyone went blind, so nothing can move. Choose three of your own';
    else if (blind === 3) message = <>Passing three on to <b>{receiver}</b> unseen</>;
    else if (tiles.length === 0) message = <>Choose {WORDS[missing].toLowerCase()} for <b>{receiver}</b></>;
    else if (missing > 0) {
      message = (
        <>
          <b>{WORDS[tiles.length]} chosen</b>, {WORDS[missing].toLowerCase()} more for {receiver}
        </>
      );
    } else message = <>Ready to pass to <b>{receiver}</b></>;
  } else if (phase.type === 'charlestonVote') {
    title = 'Go again?';
    now = 2.5;
    message = done
      ? waiting
      : 'Three more passes, this time left, across, right. It only happens if all four agree.';
  } else {
    title = 'Courtesy pass';
    now = 6;
    message = done ? waiting : <>Offer {receiver} up to three tiles. You trade as many as the smaller offer, in this order</>;
  }

  const holes = done || phase.type === 'charlestonVote' ? 0 : Math.max(0, missing);
  const locked = new Set(limit > 0 ? view.rack.filter((id) => !allowed.has(id)) : view.rack.filter(isJoker));
  const showVote = phase.type === 'charlestonVote';

  return (
    <div className={`tbl tbl-charleston ui-felt${cardOpen ? ' is-card' : ''}`}>
      <header className="tbl-ch-head">
        <MenuButton />
        <h1>{title}</h1>
        <CoachButton coach={coach} />
      </header>
      <Steps now={now} second={view.rules.secondCharleston} courtesy={view.rules.courtesyPass} />
      <Plan to={direction} ready={phase.ready}>
        <p role="status">{message}</p>
        {!showVote && (
          <div className="tbl-tray-row" key={step}>
            {tiles.map((id) => (
              <Tile key={id} kind={kindOf(id)} id={id} onClick={done ? undefined : () => toggle(id)} hint={done ? 'passed' : 'chosen, tap to take back'} />
            ))}
            {Array.from({ length: blind }, (_, i) => (
              <Tile key={`blind${i}`} kind={null} hint="passed on unseen" />
            ))}
            {Array.from({ length: holes }, (_, i) => (
              <span key={`hole${i}`} className="tbl-hole" />
            ))}
          </div>
        )}
        {pass && pass.maxBlind > 0 && !done && (
          <div className="tbl-blind" data-anchor="blind">
            <p>
              <b>Blind pass</b>
              <span className="tbl-blind-from">Send on tiles from {giver} without looking</span>
            </p>
            <SegmentedControl<Blind>
              label="Blind tiles"
              value={blind}
              options={([0, 1, 2, 3] as const).map((value) => ({ value, label: value }))}
              onChange={(value) => setChoice({ step, blind: value, tiles: tiles.slice(0, 3 - value) })}
            />
          </div>
        )}
      </Plan>
      {passed && (
        <div key={passed.seq} className={`tbl-fly to-${passed.direction}`} aria-hidden="true">
          <Tile kind={null} />
          <Tile kind={null} />
          <Tile kind={null} />
        </div>
      )}
      <DockedCard fixed />
      {cardOpen ? (
        <div className="tbl-mine" role="status">
          <div className="tbl-say">
            <b>{title}</b>
            <span>{message}</span>
          </div>
        </div>
      ) : (
        coachSlot
      )}
      <div className="tbl-dock">
        <Rack
          slots={rack.slots}
          // The card covers the tray, so chosen tiles stay on the rack, lifted.
          away={new Set(cardOpen && !done ? [] : tiles)}
          selected={new Set(cardOpen && !done ? tiles : [])}
          dimmed={locked}
          marked={suggested}
          fresh={received}
          freshHint="just received"
          throwHint="choose"
          onTap={toggle}
          onMove={rack.move}
          onThrow={limit > 0 && !cardOpen ? toggle : undefined}
          canThrow={(id) => allowed.has(id) && tiles.length < limit}
        />
      </div>
      <footer className={`tbl-acts${vote ? ' is-vote' : ''}`}>
        <SortTool rack={rack} />
        <CardTool />
        {vote ? (
          <>
            <Button data-anchor="vote-stop" onClick={() => answer(true)}>Stop here</Button>
            <Button data-anchor="vote-continue" onClick={() => answer(false)}>
              Go again
            </Button>
          </>
        ) : done ? (
          passAndPlay ? (
            <Button onClick={client.hideRack}>Hide my tiles</Button>
          ) : (
            <Button variant="primary" disabled>
              {phase.type === 'charlestonVote' ? 'Voted' : 'Passed'}
            </Button>
          )
        ) : (
          <Button variant="primary" data-anchor={phase.type === 'courtesy' ? 'courtesy' : 'pass'} disabled={phase.type === 'charleston' && missing !== 0} onClick={send}>
            {phase.type === 'courtesy'
              ? tiles.length
                ? `Offer ${tiles.length} ${tiles.length === 1 ? 'tile' : 'tiles'}`
                : 'Offer nothing'
              : blind
                ? `Pass ${3 - blind || ''}${blind < 3 ? ' + ' : ''}${blind} blind`
                : 'Pass 3 tiles'}
          </Button>
        )}
      </footer>
    </div>
  );
}
