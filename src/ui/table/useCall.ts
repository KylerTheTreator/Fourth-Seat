import { useState } from 'react';
import type { TileId } from '../../core';
import type { ExposureOption } from '../../engine/types';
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
  pass: () => void;
}

/** The viewer's open decision about the latest discard, or null when there is none. */
export function useCall(): CallState | null {
  const { client, snapshot, passAndPlay, act, ask, advice } = useTable();
  const [choice, setChoice] = useState<{ tile: TileId; tiles: readonly TileId[] } | null>(null);
  const { view } = snapshot;
  const phase = view?.phase;
  if (!view || phase?.type !== 'callWindow' || phase.mine) return null;
  const legal = legalOf(view, 'claim');
  // In pass-and-play a player may take the phone and find nothing to claim; they still need a way back.
  if (!legal && !(passAndPlay && phase.discarder !== view.seat)) return null;

  const { tile } = phase;
  const offered = legal?.exposures ?? [];
  const options = advice ? offered : offered.map((option) => plainMix(option, view.rack));
  const tiles = choice?.tile === tile && choice.tiles.every((id) => view.rack.includes(id)) ? choice.tiles : (options[0]?.tiles ?? []);
  const current = optionForTiles(options, tiles);
  const risk = advice && current ? claimRisk(current, tiles) : null;
  const strict = view.rules.mahjongMode === 'strict';
  const canWin = !!legal?.mahjong?.length;
  const claim = (body: { type: 'mahjong' } | { type: 'expose'; tiles: TileId[] }) =>
    void act({ type: 'claim', seat: view.seat, claim: body });
  const pick = (next: readonly TileId[]) => {
    client.holdTimer();
    setChoice({ tile, tiles: next });
  };
  const question = (q: Parameters<typeof ask>[0]) => {
    client.holdTimer();
    ask(q);
  };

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
        question({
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
        question({
          title: 'Declare Mahjong?',
          body: 'Check your tiles against the card first. A wrong call makes your hand dead.',
          confirmLabel: 'Mahjong!',
          cancelLabel: 'Go back',
          tone: 'mahjong',
          onConfirm: send,
        });
      }
    },
    pass: () => {
      const send = () => (passAndPlay ? client.hideRack() : void act({ type: 'claim', seat: view.seat, claim: { type: 'pass' } }));
      if (strict || !canWin) send();
      else {
        question({
          title: 'Pass on Mahjong?',
          body: 'This tile completes your hand. If you pass, you play on.',
          confirmLabel: 'Pass',
          cancelLabel: 'Go back',
          onConfirm: send,
        });
      }
    },
  };
}
