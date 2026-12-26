/** What a seat may do right now. Everything offered here is accepted by applyAction, and nothing legal is left out. */
import { isBlank, kindOf, SEATS } from '../core';
import type { Seat } from '../core';
import { exposureOptions, winningMatches } from './hands';
import { challengeable, jokersAvailable, retrievable } from './play';
import { isLive, passable } from './state';
import type { GameState, LegalAction } from './types';

/** What `seat` can do right now. */
export function legalActions(state: GameState, seat: Seat): LegalAction[] {
  const { phase } = state;
  if (!isLive(state, seat)) return [];
  switch (phase.type) {
    case 'charleston':
      if (phase.submitted[seat]) return [];
      return [
        { type: 'pass', tiles: passable(state, seat), maxBlind: phase.blindAllowed && phase.mustPassOwn !== seat ? 3 : 0 },
      ];
    case 'charlestonVote':
      return phase.stop[seat] === null ? [{ type: 'charlestonVote' }] : [];
    case 'courtesy':
      return phase.offers[seat] === null ? [{ type: 'courtesy', tiles: passable(state, seat), max: 3 }] : [];
    case 'draw':
      return phase.seat === seat ? [{ type: 'draw' }] : [];
    case 'turn':
      return phase.seat === seat ? turnActions(state, seat) : [];
    case 'callWindow': {
      const legal: LegalAction[] = [];
      if (phase.eligible.includes(seat) && phase.responses[seat] === null) {
        const matches = winningMatches(state, seat, phase.tile);
        legal.push({
          type: 'claim',
          exposures: exposureOptions(state, seat, phase.tile),
          mahjong: matches.length > 0 || state.options.rules.mahjongMode === 'strict' ? matches : null,
        });
      }
      return [...legal, ...challenges(state, seat)];
    }
    case 'gameOver':
      return [];
  }
}

function turnActions(state: GameState, seat: Seat): LegalAction[] {
  const { rack } = state.seats[seat];
  const legal: LegalAction[] = [{ type: 'discard', tiles: [...rack] }];

  const options = SEATS.flatMap((owner) =>
    state.seats[owner].exposures
      .filter((e) => jokersAvailable(state, owner, e))
      .flatMap((e) => rack.filter((t) => kindOf(t) === e.kind).map((tile) => ({ tile, owner, exposureId: e.id }))),
  );
  if (options.length > 0) legal.push({ type: 'exchangeJoker', options });

  const blanks = rack.filter(isBlank);
  const discards = blanks.length > 0 ? retrievable(state) : [];
  if (discards.length > 0) legal.push({ type: 'exchangeBlank', blanks, discards });

  const matches = winningMatches(state, seat);
  if (matches.length > 0 || state.options.rules.mahjongMode === 'strict') legal.push({ type: 'mahjong', matches });
  return [...legal, ...challenges(state, seat)];
}

function challenges(state: GameState, seat: Seat): LegalAction[] {
  const targets = challengeable(state, seat);
  return targets.length > 0 ? [{ type: 'challenge', targets }] : [];
}
