import type { ReactNode } from 'react';
import { IconButton } from '../kit';
import { useTable } from './context';
import { legalOf } from './legal';

/** Tiles in the wall at which the hot-wall house rule starts (R14.1). */
const HOT_WALL = 20;

/** Coach toggle: null = this table has no coach (lessons). */
export interface CoachToggle {
  open: boolean;
  toggle: () => void | Promise<void>;
}

export function MenuButton() {
  const { openSheet } = useTable();
  return <IconButton icon="menu" label="Menu" onClick={() => openSheet({ type: 'menu' })} />;
}

export function CoachButton({ coach }: { coach: CoachToggle | null }): ReactNode {
  const { openSheet } = useTable();
  if (!coach) return <IconButton icon="list" label="What happened" onClick={() => openSheet({ type: 'log' })} />;
  return (
    <IconButton
      icon="bulb"
      label="Coach"
      aria-pressed={coach.open}
      className={coach.open ? 'is-on' : undefined}
      onClick={() => void coach.toggle()}
    />
  );
}

/** Top bar: menu, tiles left in the wall, coach. */
export function Hud({ coach }: { coach: CoachToggle | null }) {
  const { snapshot, act } = useTable();
  const { wallCount, rules } = snapshot.table;
  const canDraw = snapshot.view && !snapshot.autoDraw && legalOf(snapshot.view, 'draw');
  const wall = (
    <>
      <span className="tbl-stack" aria-hidden="true">
        <span className="tile is-back" />
        <span className="tile is-back" />
      </span>
      <b>{wallCount}</b>
      <span className="tbl-wall-text">{rules.hotWall && wallCount <= HOT_WALL ? 'Hot wall' : 'left in the wall'}</span>
    </>
  );
  const className = `tbl-wall ui-num${rules.hotWall && wallCount <= HOT_WALL ? ' is-hot' : ''}`;
  return (
    <header className="tbl-hud">
      <MenuButton />
      {canDraw ? (
        <button type="button" data-anchor="wall" className={`${className} can-draw`} aria-label={`Draw a tile, ${wallCount} left in the wall`} onClick={() => void act({ type: 'draw', seat: snapshot.view!.seat })}>
          {wall}
        </button>
      ) : (
        <div data-anchor="wall" className={className}>{wall}</div>
      )}
      <CoachButton coach={coach} />
    </header>
  );
}
