import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { kindOf, relativePosition, tileName } from '../../core';
import type { TileId } from '../../core';
import { Tile } from '../Tile';
import { useTable } from './context';
import { plural } from './describe';
import { legalOf, poolOf } from './legal';
import { fitPool } from './poolFit';
import { Timer } from './Timer';

export interface PoolProps {
  /** A tile is held over the felt: invite the drop. */
  hovering?: TileId | null;
  /** The player has lifted the latest discard toward them; its place stays, or every other tile would move. */
  hideLatest?: boolean;
  children?: ReactNode;
}

/** The discards. The latest stands apart, large and named, until the next one lands. */
export function Pool({ hovering = null, hideLatest, children }: PoolProps) {
  const { snapshot, me, names, openSheet, passAndPlay } = useTable();
  const { settled, latest } = poolOf(snapshot.table);
  const grid = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 280, height: 200 });
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    const measure = () => {
      const [width, height] = [element.clientWidth - 8, element.clientHeight - 4];
      setBox((old) => (old.width === width && old.height === height ? old : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const fit = fitPool(settled.length, box.width, box.height);
  useLayoutEffect(() => {
    if (fit.long && grid.current) grid.current.scrollTop = grid.current.scrollHeight;
  }, [settled.length, fit.long, fit.width, fit.pitch]);
  const style = { '--tw': `${fit.width}px`, '--pitch': `${fit.pitch}px` } as CSSProperties;
  const name = latest && names[latest.by];

  return (
    <section className={`tbl-pool${hovering !== null ? ' is-drop' : ''}`} aria-label="Discards">
      <div ref={grid} data-anchor="discards" className={`tbl-discards${fit.long ? ' is-long' : ''}`} style={style} role="list" aria-label={plural(settled.length, 'earlier discard')}>
        {settled.map(({ id }) => (
          <span key={id} role="listitem">
            <Tile kind={kindOf(id)} id={id} size="sm" flat />
          </span>
        ))}
      </div>
      {latest && (
        <div
          key={latest.id}
          data-anchor={hideLatest ? undefined : 'last-discard'}
          style={{ visibility: hideLatest ? 'hidden' : undefined }}
          className={`tbl-latest from-${relativePosition(me, latest.by)}`}
        >
          <Tile kind={kindOf(latest.id)} id={latest.id} size="lg" className="is-latest" />
          <p>
            {name} discarded <b>{tileName(latest.id)}</b>
          </p>
          {/* The place is kept, so that nothing moves when a wait begins or ends. */}
          {!passAndPlay && (
            <span className="tbl-latest-clock">
              {snapshot.timer && !hideLatest && <Timer {...snapshot.timer} quiet={!legalOf(snapshot.view, 'claim')} />}
            </span>
          )}
        </div>
      )}
      {settled.length > 0 && <button type="button" className="tbl-pool-open" aria-label="See all discards" onClick={() => openSheet({ type: 'discards' })} />}
      {hovering !== null && <p className="tbl-drop-hint">Let go to discard {tileName(hovering)}</p>}
      {children}
    </section>
  );
}
