import { kindOf, tileName } from '../../core';
import type { TileKind } from '../../core';
import type { ExposureOption } from '../../engine/types';
import { Avatar, Button } from '../kit';
import { Tile } from '../Tile';
import { useSettled, useTable } from './context';
import { GROUP_NAMES, windOf } from './legal';
import { Timer } from './Timer';
import type { CallState } from './useCall';
import './prompt.css';

const optionKinds = (option: ExposureOption): TileKind[] => [
  ...new Array<TileKind>(option.size - option.jokers).fill(option.kind),
  ...new Array<TileKind>(option.jokers).fill('J'),
];

/** Floats above the rack once the viewer has pressed Call (or, in pass-and-play, taken the phone to look). */
export function CallPrompt({ call }: { call: CallState }) {
  const { snapshot, names } = useTable();
  const phase = snapshot.view!.phase;
  const from = phase.type === 'callWindow' ? names[phase.discarder] : '';
  const { options, current } = call;
  return (
    <div className="tbl-prompt" role="dialog" aria-label={`Call ${tileName(call.tile)}?`}>
      <div className="tbl-prompt-head" data-anchor="last-discard">
        <Tile kind={kindOf(call.tile)} id={call.tile} size="lg" />
        <div>
          <h2>{tileName(call.tile)}</h2>
          <p>Discarded by {from}</p>
        </div>
        {snapshot.timer && <Timer {...snapshot.timer} />}
      </div>
      {options.length > 0 ? (
        <>
          <div className="tbl-options" data-anchor="call-options" role="radiogroup" aria-label="Group to expose">
            {options.map((option) => (
              <button
                key={option.size}
                type="button"
                role="radio"
                aria-checked={current?.size === option.size}
                className={`tbl-option${current?.size === option.size ? ' is-on' : ''}`}
                onClick={() => call.choose(option)}
              >
                <span className="tbl-meld" aria-hidden="true">
                  {optionKinds(option).map((kind, i) => (
                    <Tile key={i} kind={kind} size="xs" flat />
                  ))}
                </span>
                {GROUP_NAMES[option.size]}
              </button>
            ))}
          </div>
          <p className={call.risk ? 'tbl-prompt-note is-warn' : 'tbl-prompt-note'}>
            {call.risk === 'no-hand'
              ? 'Careful: this group fits no hand on the card'
              : call.risk === 'jokers'
                ? `Careful: this needs ${current!.jokers === 1 ? 'a joker' : `${current!.jokers} jokers`}, or your hand is dead`
                : current
                  ? 'Tap your tiles to change what goes down'
                  : call.picked.size > 0
                    ? 'Tap matching tiles or jokers to make a group'
                    : 'Choose a group, or tap the tiles to show'}
          </p>
        </>
      ) : (
        <p className="tbl-prompt-note">
          {!call.canMahjong
            ? 'You can’t use this tile: a group needs two matching tiles or jokers from your rack'
            : snapshot.table.rules.mahjongMode === 'strict'
              ? 'You cannot make a group with it. Call Mahjong only if it completes your hand'
              : 'You can only take it for Mahjong'}
        </p>
      )}
    </div>
  );
}

/** What to do with the tile. In place of Pass, Call and Discard; pass-and-play gives it the whole action bar. */
export function CallActions({ call }: { call: CallState }) {
  const { coached, suggested, snapshot, passAndPlay } = useTable();
  // Brass draws the eye: not when the coach, who marks the tiles of a call it likes, says to let this one go.
  const advised = !coached || suggested.size > 0;
  // The second half of a double tap on Call must not take it back, or confirm anything.
  const settled = useSettled(`${snapshot.table.discards.length}:${call.tile}`);
  const buttons = (
    <>
      <Button data-anchor="call-cancel" onClick={() => settled() && call.cancel()}>
        Never mind
      </Button>
      {call.options.length > 0 && (
        <Button variant={advised ? 'primary' : 'plain'} data-anchor="call-confirm" disabled={!call.current} onClick={() => settled() && call.call()}>
          {call.current ? `Call ${GROUP_NAMES[call.current.size]}` : 'Call'}
        </Button>
      )}
      {call.canMahjong && (
        <Button variant="mahjong" data-anchor="mahjong" onClick={() => settled() && call.mahjong()}>
          Mahjong!
        </Button>
      )}
    </>
  );
  return passAndPlay ? <footer className="tbl-acts is-call">{buttons}</footer> : <div className="tbl-moves is-choosing">{buttons}</div>;
}

/** Pass-and-play, public screen: every player gets the same button, so the buttons give nothing away (R6.22). */
export function ClaimButtons() {
  const { client, snapshot } = useTable();
  const { claimPrompt, players, timer } = snapshot;
  // 'Nobody wants it' lands where Discard was.
  const settled = useSettled(snapshot.table.discards.length);
  if (!claimPrompt) return null;
  return (
    <div className="tbl-claims" role="group" aria-label="Who wants the discard?">
      <div className="tbl-claims-head">
        <p>
          Does anyone want it?
          <small>Looking is free: you can still say no</small>
        </p>
        {timer && <Timer {...timer} />}
      </div>
      {claimPrompt.players.map((index) => (
        <Button key={index} onClick={() => settled() && client.requestClaim(index)}>
          <Avatar name={players[index].name} avatar={players[index].avatar} chair={index} wind={windOf(players[index].seat)} />
          <span>Let me look, {players[index].name}</span>
        </Button>
      ))}
      <Button variant="quiet" onClick={() => settled() && client.closeClaims()}>
        Nobody wants it
      </Button>
    </div>
  );
}
