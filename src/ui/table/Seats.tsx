import { kindOf } from '../../core';
import type { Seat } from '../../core';
import type { Exposure } from '../../engine/types';
import { Avatar } from '../kit';
import { Tile } from '../Tile';
import { useTable } from './context';
import { plural } from './describe';
import { activeSeats, playerAt, windOf } from './legal';
import { signed } from './outcome';

/** One exposed group. On crowded short screens it folds to a single tile with its size (CSS reads data-n). */
export function Meld({ exposure, canSwap }: { exposure: Exposure; canSwap?: boolean }) {
  const joker = exposure.tiles.some((id) => kindOf(id) === 'J');
  // Real tiles first: the group is then easy to name, also when folded.
  const tiles = [...exposure.tiles].sort((a, b) => Number(kindOf(a) === 'J') - Number(kindOf(b) === 'J'));
  return (
    <span className={`tbl-meld${canSwap ? ' can-swap' : ''}${joker ? ' has-joker' : ''}`} data-n={tiles.length}>
      {tiles.map((id) => (
        <Tile key={id} kind={kindOf(id)} id={id} size="xs" flat />
      ))}
    </span>
  );
}

function Backs({ count }: { count: number }) {
  return (
    <span className="tbl-backs" role="img" aria-label={plural(count, 'concealed tile')}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="tile is-back" />
      ))}
    </span>
  );
}

export interface OpponentProps {
  seat: Seat;
  position: 'right' | 'across' | 'left';
  /** Exposures holding a joker the viewer can take. */
  swappable: ReadonlySet<number>;
}

/** Another player: name, wind, score, concealed count, exposures. The whole block opens the enlarged view. */
export function Opponent({ seat, position, swappable }: OpponentProps) {
  const { snapshot, openSheet } = useTable();
  const player = playerAt(snapshot, seat);
  const { rackCount, exposures, dead } = snapshot.table.seats[seat];
  const phase = snapshot.view?.phase ?? snapshot.table.phase;
  const active = !dead && activeSeats(phase).includes(seat);
  const side = position !== 'across';
  const classes = ['tbl-seat', side ? `tbl-side is-${position}` : 'tbl-across'];
  if (active) classes.push('is-turn');
  if (exposures.length > 2) classes.push('is-crowded');
  if (dead) classes.push('is-dead');
  const note = !player.connected ? 'Away' : dead ? 'Dead hand' : active ? 'Thinking' : signed(player.score);
  const who = (
    <span className="tbl-who">
      <span className="tbl-name">{player.name}</span>
      <small className={active && player.connected ? 'tbl-thinking' : 'ui-num'}>{note}</small>
    </span>
  );
  const melds = exposures.length > 0 && (
    <span className="tbl-melds" data-anchor={`exposures-${seat}`}>
      {exposures.map((exposure) => (
        <Meld key={exposure.id} exposure={exposure} canSwap={swappable.has(exposure.id)} />
      ))}
    </span>
  );
  const avatar = <Avatar name={player.name} avatar={player.avatar} chair={player.index} wind={windOf(seat)} />;
  return (
    <button
      type="button"
      data-anchor={`seat-${seat}`}
      className={classes.join(' ')}
      aria-label={`${player.name}, ${position}: ${note}, ${plural(rackCount, 'concealed tile')}, ${plural(exposures.length, 'exposed group')}. Look closer`}
      onClick={() => openSheet({ type: 'seat', seat })}
    >
      {side ? (
        <>
          {avatar}
          {who}
          {melds}
          <Backs count={rackCount} />
        </>
      ) : (
        <>
          <span className="tbl-plate">
            {avatar}
            {who}
            <Backs count={rackCount} />
          </span>
          {melds}
        </>
      )}
    </button>
  );
}
