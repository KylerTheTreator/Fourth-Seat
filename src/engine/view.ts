/** Redaction: the only way game information leaves the host (docs/RULES.md R15.1). Built field by field, never by omission. */
import { perSeat } from '../core';
import type { PerSeat, Seat, TileId } from '../core';
import { legalActions } from './legal';
import type { GameEvent, GameState, Phase, PhaseView, SeatView, TableView } from './types';

/** Redacted view for one seat. */
export function viewFor(state: GameState, seat: Seat): SeatView {
  return { ...buildTable(state, seat), seat, rack: [...state.seats[seat].rack], legal: legalActions(state, seat) };
}

/** What everyone at the table can see (pass-and-play public screen). */
export function tableViewFor(state: GameState): TableView {
  return buildTable(state, null);
}

function buildTable(state: GameState, viewer: Seat | null): TableView {
  return {
    cardId: state.options.card.id,
    rules: { ...state.options.rules },
    phase: viewPhase(state.phase, viewer),
    seats: perSeat((s) => {
      const { rack, exposures, dead } = state.seats[s];
      return { rackCount: rack.length, exposures: [...exposures], dead };
    }),
    discards: [...state.discards],
    wallCount: state.wall.length,
    eventCount: state.log.length,
  };
}

function viewPhase(phase: Phase, viewer: Seat | null): PhaseView {
  const mine = <T>(values: PerSeat<T | null>): T | null => (viewer === null ? null : values[viewer]);
  const ready = (values: PerSeat<unknown>): PerSeat<boolean> => perSeat((s) => values[s] !== null);
  switch (phase.type) {
    case 'charleston': {
      const { type, round, direction, blindAllowed, mustPassOwn, submitted } = phase;
      return { type, round, direction, blindAllowed, mustPassOwn, ready: ready(submitted), mine: mine(submitted) };
    }
    case 'charlestonVote':
      return { type: phase.type, ready: ready(phase.stop), mine: mine(phase.stop) };
    case 'courtesy':
      return { type: phase.type, ready: ready(phase.offers), mine: mine(phase.offers) };
    case 'draw':
      return { type: phase.type, seat: phase.seat };
    case 'turn':
      return { type: phase.type, seat: phase.seat, after: phase.after, drawn: phase.seat === viewer ? phase.drawn : null };
    case 'callWindow':
      return { type: phase.type, tile: phase.tile, discarder: phase.discarder, mine: mine(phase.responses) };
    case 'gameOver':
      return { type: phase.type, result: phase.result };
  }
}

/** Hide from an event whatever `seat` may not see; null = keep only what is public. */
export function redactEvent(event: GameEvent, seat: Seat | null): GameEvent {
  const own = (tiles: PerSeat<TileId[] | null>): PerSeat<TileId[] | null> => perSeat((s) => (s === seat ? tiles[s] : null));
  switch (event.type) {
    case 'dealt':
      return { ...event, racks: own(event.racks) };
    case 'charlestonPassed':
    case 'courtesyPassed':
      return { ...event, sent: own(event.sent), received: own(event.received) };
    case 'drew':
      return event.seat === seat ? event : { ...event, tile: null };
    // Public in full. Listed one by one so that a new event type is a compile error here, not a leak.
    case 'submitted':
    case 'blindRefused':
    case 'charlestonStopped':
    case 'charlestonContinued':
    case 'discarded':
    case 'exposed':
    case 'jokerExchanged':
    case 'blankExchanged':
    case 'handDead':
    case 'challenged':
    case 'gameOver':
      return event;
  }
}
