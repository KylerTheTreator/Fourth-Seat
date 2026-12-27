import { useEffect } from 'react';
import { SEATS, kindOf } from '../../core';
import type { TileId } from '../../core';
import type { Exposure, SeatView } from '../../engine';
import { Button, HandNotationLine, ScreenHeader, Tile } from '../../ui';
import { calledTile, nameOf } from './explain';
import { RATING_NAMES, RatingMark } from './ratings';
import { Timeline } from './Timeline';
import type { Review, ReviewMove } from './types';

const weak = (move: ReviewMove): boolean => move.rating !== 'best' && move.rating !== 'good' && move.rating !== 'fine';

/** One decision at a time: what the player saw, what they did, and what was better. */
export function Steps({ review, at, onMove, onSummary }: { review: Review; at: number; onMove: (move: number) => void; onSummary: () => void }) {
  const { moves } = review;
  const move = moves[at];
  const nextWeak = moves.findIndex((m, i) => i > at && weak(m));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const to = event.key === 'ArrowRight' ? at + 1 : event.key === 'ArrowLeft' ? at - 1 : -1;
      if (moves[to]) onMove(to);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [at, moves, onMove]);

  return (
    <div className="rev rev-steps ui-felt">
      <ScreenHeader title={`Move ${at + 1} of ${moves.length}`} onBack={onSummary} />
      <div className="rev-paper rev-strip-bar">
        <Timeline moves={moves} at={at} onPick={onMove} />
      </div>
      {/* A new move starts at the top. */}
      <main key={at} className="rev-move">
        <Said move={move} />
        <Rack move={move} />
        <Table view={move.view} names={review.names} />
      </main>
      <footer className="rev-dock is-steps">
        <Button variant="quiet" disabled={at === 0} onClick={() => onMove(at - 1)}>
          Previous
        </Button>
        <Button variant="plain" disabled={nextWeak < 0} onClick={() => onMove(nextWeak)}>
          Next mistake
        </Button>
        {at < moves.length - 1 ? (
          <Button variant="primary" onClick={() => onMove(at + 1)}>
            Next
          </Button>
        ) : (
          <Button variant="primary" onClick={onSummary}>
            Done
          </Button>
        )}
      </footer>
    </div>
  );
}

function Said({ move }: { move: ReviewMove }) {
  const { rating, away } = move;
  return (
    <section className={`rev-paper rev-said is-${rating}`} aria-live="polite">
      <h2>
        <RatingMark rating={rating} />
        {RATING_NAMES[rating]}
        <small>{move.moment}</small>
      </h2>
      <p className="rev-did">{move.did}</p>
      {move.better && (
        <p className="rev-better">
          <span>Better</span> {move.better}
        </p>
      )}
      <p className="rev-why">
        {move.why}
        {move.outcome && <> {move.outcome}</>}
      </p>
      {away && away.mine !== away.best && (
        <p className="rev-away ui-num">
          <span>
            Your move: <b>{distance(away.mine)}</b>
          </span>
          <span>
            Best move: <b>{distance(away.best)}</b>
          </span>
        </p>
      )}
    </section>
  );
}

const distance = (n: number): string => (n >= 14 ? 'no hand left' : `${n} away`);

function Meld({ exposure }: { exposure: Exposure }) {
  return (
    <span className="rev-meld">
      {exposure.tiles.map((id) => (
        <Tile key={id} kind={kindOf(id)} id={id} size="xs" flat />
      ))}
    </span>
  );
}

function Rack({ move }: { move: ReviewMove }) {
  const { view, mine, best } = move;
  const offered = calledTile(view);
  const { exposures } = view.seats[view.seat];
  const hintFor = (id: TileId): string | undefined =>
    [mine.includes(id) && 'your move', best.includes(id) && 'the better move'].filter(Boolean).join(', ') || undefined;
  return (
    <section className={`rev-rack${weak(move) ? ' is-weak' : ''}`} aria-label="Your tiles at that moment">
      {offered !== null && (
        <div className="rev-offer">
          <Tile kind={kindOf(offered)} id={offered} />
          <span>{nameOf(offered)} was discarded</span>
        </div>
      )}
      <div className="rev-rack-tiles">
        {view.rack.map((id) => (
          <span key={id} className="rev-tile">
            <Tile kind={kindOf(id)} id={id} highlighted={best.includes(id)} hint={hintFor(id)} className={mine.includes(id) ? 'rev-mine' : undefined} />
            {mine.includes(id) ? <RatingMark rating={move.rating} /> : best.includes(id) && <RatingMark rating="best" />}
          </span>
        ))}
      </div>
      {exposures.length > 0 && (
        <div className="rev-shown">
          <h3>Your groups</h3>
          {exposures.map((e) => (
            <Meld key={e.id} exposure={e} />
          ))}
        </div>
      )}
      {best.length > 0 && (
        <p className="rev-legend">
          {mine.length > 0 && (
            <span>
              <RatingMark rating={move.rating} /> Your move
            </span>
          )}
          <span>
            <RatingMark rating="best" /> Better
          </span>
        </p>
      )}
      {move.target && (
        <p className="rev-target">
          <span>Closest hand, {move.target.away} away</span>
          <HandNotationLine hand={move.target.plan} />
        </p>
      )}
    </section>
  );
}

/** The rest of the table as it was. There is nothing to see during the Charleston. */
function Table({ view, names }: { view: SeatView; names: Review['names'] }) {
  if (view.phase.type !== 'turn' && view.phase.type !== 'callWindow') return null;
  const others = SEATS.map((n) => (((view.seat + n) % 4) as typeof view.seat)).slice(1);
  const showing = others.filter((s) => view.seats[s].exposures.length > 0);
  const lying = view.discards.filter((d) => d.claimedBy === null && d.swappedForBlank === null);
  return (
    <section className="rev-table" aria-label="The table at that moment">
      {showing.map((s) => (
        <div key={s} className="rev-shown">
          <h3>
            {names[s]}
            {view.seats[s].dead ? ' (dead hand)' : ''}
          </h3>
          {view.seats[s].exposures.map((e) => (
            <Meld key={e.id} exposure={e} />
          ))}
        </div>
      ))}
      {showing.length === 0 && <p>Nobody else had shown any groups.</p>}
      <h3>
        {lying.length === 0 ? 'No discards yet' : 'Discards'}
        <small>{view.wallCount} left in the wall</small>
      </h3>
      <div className="rev-pool">
        {lying.map((d) => (
          <Tile key={d.tile} kind={kindOf(d.tile)} id={d.tile} size="xs" flat className={d.tile === calledTile(view) ? 'is-latest' : undefined} />
        ))}
      </div>
    </section>
  );
}
