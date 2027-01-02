import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { kindName, kindOf } from '../../core';
import { Tile } from '../Tile';
import { useTable } from './context';
import { plural } from './describe';
import { GROUP_NAMES } from './legal';
import type { CalledGroup } from './useTableEvents';
import './called.css';

/** Long enough to look up from the card and read the tiles. */
const SHOWN_MS = 4000;

/**
 * The group somebody has just called, large and over everything else: the card, sheets and dialogs too. It stops
 * nothing: the game goes on, and the rack and the buttons below it work. A tap puts it away early.
 * Mount it with the event's number as key.
 */
export function Called({ group, onDone }: { group: CalledGroup; onDone: () => void }) {
  const { names } = useTable();
  const root = useRef<HTMLButtonElement>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const id = setTimeout(() => done.current(), SHOWN_MS);
    return () => clearTimeout(id);
  }, []);
  // A popover lies in the browser's top layer, above dialogs that are open already. Without support, z-index does most of it.
  useLayoutEffect(() => {
    const popup = root.current;
    popup?.showPopover?.();
    return () => popup?.hidePopover?.();
  }, []);

  const { exposure, seat } = group;
  // Real tiles first, as in the group on the table.
  const tiles = [...exposure.tiles].sort((a, b) => Number(kindOf(a) === 'J') - Number(kindOf(b) === 'J'));
  const jokers = tiles.filter((id) => kindOf(id) === 'J').length;
  const from = names[exposure.from] === 'You' ? 'you' : names[exposure.from];
  return (
    <button ref={root} type="button" popover="manual" className="tbl-called" style={{ '--n': tiles.length } as CSSProperties} onClick={onDone}>
      <b>{names[seat]} called</b>
      <span className="tbl-called-tiles">
        {tiles.map((id) => (
          <Tile key={id} kind={kindOf(id)} id={id} />
        ))}
      </span>
      <span>
        {GROUP_NAMES[tiles.length] ?? 'Group'} of {kindName(exposure.kind)}
        {jokers > 0 && `, ${plural(jokers, 'joker')}`}
      </span>
      <small>Discarded by {from}</small>
    </button>
  );
}
