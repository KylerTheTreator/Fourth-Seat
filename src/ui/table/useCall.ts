import { useEffect, useRef, useState } from 'react';
import type { TileId } from '../../core';
import type { ExposureOption } from '../../engine/types';
import { toast } from '../kit';
import { useTable } from './context';
import { claimRisk, claimableTiles, legalOf, optionForTiles, plainMix } from './legal';

export interface CallState {
  tile: TileId;
  options: ExposureOption[];
  /** The option the picked tiles amount to; null = not a legal group. */
  current: ExposureOption | null;
  /** Why the picked group would kill the hand, if it would. Always null without advice: it is then up to the player. */
  risk: ReturnType<typeof claimRisk>;
  picked: ReadonlySet<TileId>;
  claimable: ReadonlySet<TileId>;
  canMahjong: boolean;
  choose: (option: ExposureOption) => void;
  toggle: (tile: TileId) => void;
  call: () => void;
  mahjong: () => void;
  /** Never mind: the tile goes back. */
  cancel: () => void;
}

/**
 * The viewer is choosing what to do with the latest discard: they pressed Call, or in pass-and-play took the phone to
 * look. null = they are not.
 */
export function useCall(): CallState | null {
  const { client, snapshot, passAndPlay, act, ask, advice } = useTable();
  const [choice, setChoice] = useState<{ moment: string; tiles: readonly TileId[] } | null>(null);
  /** Counts the times Call was pressed: every one starts with nothing chosen. */
  const presses = useRef(0);
  const choosing = snapshot.callWait?.choosing ?? false;
  const wasChoosing = useRef(choosing);
  if (choosing && !wasChoosing.current) presses.current++;
  useEffect(() => {
    wasChoosing.current = choosing;
  });

  const { view } = snapshot;
  const phase = view?.phase;
  if (!view || phase?.type !== 'callWindow' || phase.mine) return null;
  // In pass-and-play a player may take the phone and find nothing to claim; they still need a way back.
  if (!(passAndPlay ? phase.discarder !== view.seat : choosing)) return null;
  const legal = legalOf(view, 'claim');

  const { tile } = phase;
  const moment = `${snapshot.gameNumber}:${snapshot.table.discards.length}:${presses.current}`;
  const offered = legal?.exposures ?? [];
  const options = advice ? offered : offered.map((option) => plainMix(option, view.rack));
  const chosen = choice?.moment === moment && choice.tiles.every((id) => view.rack.includes(id)) ? choice.tiles : null;
  // Picking a group for the player is advice too.
  const tiles = chosen ?? (advice ? (options[0]?.tiles ?? []) : []);
  const current = optionForTiles(options, tiles);
  const risk = advice && current ? claimRisk(current, tiles) : null;
  const strict = view.rules.mahjongMode === 'strict';
  const claim = (body: { type: 'mahjong' } | { type: 'expose'; tiles: TileId[] }) =>
    void act({ type: 'claim', seat: view.seat, claim: body });
  const pick = (next: readonly TileId[]) => setChoice({ moment, tiles: next });

  return {
    tile,
    options,
    current,
    risk,
    picked: new Set(tiles),
    claimable: new Set(claimableTiles(options, view.rack)),
    canMahjong: legal?.mahjong != null,
    choose: (option) => pick(option.tiles),
    toggle: (id) => pick(tiles.includes(id) ? tiles.filter((t) => t !== id) : [...tiles, id]),
    call: () => {
      if (!current) return;
      const send = () => claim({ type: 'expose', tiles: [...tiles] });
      if (!risk) send();
      else {
        ask({
          title: 'Call anyway?',
          body:
            risk === 'no-hand'
              ? 'No hand on this card uses that group with what you have already exposed. Calling it makes your hand dead.'
              : `With these tiles your hand is dead: you need the real ones elsewhere. Use at least ${current.jokers} ${current.jokers === 1 ? 'joker' : 'jokers'} in this group.`,
          confirmLabel: 'Call anyway',
          cancelLabel: 'Go back',
          tone: 'mahjong',
          onConfirm: send,
        });
      }
    },
    mahjong: () => {
      const send = () => claim({ type: 'mahjong' });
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
    },
    cancel: passAndPlay ? client.hideRack : client.cancelCall,
  };
}

export interface WaitState {
  /** Another player's discard is waiting and the viewer has not answered: Call and Pass work. */
  live: boolean;
  /** Their time to choose is used up for this discard (online). */
  spent: boolean;
  call: () => void;
  pass: () => void;
}

/**
 * The Call and Pass buttons. They look and work the same whether or not the viewer can use the tile; only pressing Call
 * finds out.
 */
export function useCallWait(): WaitState {
  const { client, snapshot, act } = useTable();
  const { view, callWait } = snapshot;
  const legal = callWait ? legalOf(view, 'claim') : null;
  const stage = !callWait ? 'none' : callWait.choosing ? 'choosing' : callWait.spent ? 'spent' : 'open';
  const before = useRef(stage);
  useEffect(() => {
    if (before.current === 'choosing' && stage === 'spent') toast('Your time to choose is up, so the tile went back', { tone: 'warn' });
    before.current = stage;
  }, [stage]);
  return {
    live: legal !== null,
    spent: stage === 'spent',
    call: () => {
      if (!legal) return;
      if (legal.exposures.length === 0 && legal.mahjong === null) toast('You can’t call that tile');
      else client.startCall();
    },
    pass: () => {
      if (legal && view) void act({ type: 'claim', seat: view.seat, claim: { type: 'pass' } });
    },
  };
}
