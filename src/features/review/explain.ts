/** Plain sentences about one move. Every claim comes from the player's own view and the card analyzer. */
import type { Verdict } from '../../bots';
import { isJoker, kindName, kindOf } from '../../core';
import type { Seat, TileId, TileKind } from '../../core';
import type { LegalAction, SeatAction, SeatView } from '../../engine';
import { a, list, nameOfPlan as planName, nameOfWin as winName } from '../tutorial/coach/advice';
import type { Threat } from '../tutorial/coach/read';
import { NEVER, afterCall, afterSwap, nearHands, unseen, usersOf, without } from './position';
import type { Outlook, Position } from './position';
import { LIMITS } from './rate';

export type Names = readonly [string, string, string, string];

const GROUPS: Record<number, string> = { 3: 'Pung', 4: 'Kong', 5: 'Quint', 6: 'Sextet' };
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const few = (n: number): string => COUNT[n] ?? String(n);
/** A hand's name stays on one line. */
const whole = (name: string): string => name.replace(/ /g, '\u00a0');
const nameOfPlan = (...args: Parameters<typeof planName>): string => whole(planName(...args));
const nameOfWin = (...args: Parameters<typeof winName>): string => whole(winName(...args));
export const nameOf = (tile: TileId): string => kindName(kindOf(tile));
/** 'East and two 8 Dots'. */
export function names(tiles: readonly TileId[]): string {
  const counts = new Map<string, number>();
  for (const t of tiles) counts.set(nameOf(t), (counts.get(nameOf(t)) ?? 0) + 1);
  return list([...counts].map(([name, n]) => (n === 1 ? name : `${few(n)} ${name}s`)));
}
const possessive = (name: string): string => (name === 'You' ? 'your own' : `${name}’s`);
const legalOf = <T extends LegalAction['type']>(view: SeatView, type: T) =>
  view.legal.find((l): l is Extract<LegalAction, { type: T }> => l.type === type);

const handOf = (p: Position, o: Outlook): string => (o.hands[0] ? nameOfPlan(p.card, o.hands[0]) : '');
const away = (n: number): string => (n === 1 ? 'one tile away' : `${n} away`);
/** The part of an 'n away from hand' sentence after the verb. */
const place = (p: Position, o: Outlook): string => (o.away >= NEVER ? 'with no hand left to make' : `${away(o.away)} from ${handOf(p, o)}`);

export const calledTile = (view: SeatView): TileId | null => (view.phase.type === 'callWindow' ? view.phase.tile : null);

// ───────────────────────────── What was done, and what was better

export function describe(action: SeatAction, view: SeatView, who: Names): string {
  switch (action.type) {
    case 'pass':
      return action.blind === 0 ? `passed ${names(action.tiles)}`
        : action.tiles.length === 0 ? 'passed all three tiles blind' : `passed ${names(action.tiles)} and ${few(action.blind)} blind`;
    case 'charlestonVote':
      return action.stop ? 'stopped after the first Charleston' : 'voted for a second Charleston';
    case 'courtesy':
      return action.tiles.length === 0 ? 'offered nothing across' : `offered ${names(action.tiles)} across`;
    case 'discard':
      return `discarded ${nameOf(action.tile)}`;
    case 'exchangeJoker':
      return `swapped ${a(kindOf(action.tile))} for ${possessive(who[action.owner])} Joker`;
    case 'exchangeBlank':
      return `used a Blank to fetch ${a(kindOf(action.discard))}`;
    case 'mahjong':
      return 'declared Mahjong';
    case 'claim': {
      const tile = nameOf(calledTile(view)!);
      if (action.claim.type === 'mahjong') return `called ${tile} for Mahjong`;
      return action.claim.type === 'pass' ? `let ${tile} go` : `called ${tile} for a ${GROUPS[action.claim.tiles.length + 1]}`;
    }
    default:
      return 'played on';
  }
}

export function advise(action: SeatAction, view: SeatView, who: Names): string {
  switch (action.type) {
    case 'pass':
      return action.blind === 0 ? `Pass ${names(action.tiles)}`
        : action.tiles.length === 0 ? 'Pass all three tiles blind' : `Pass ${names(action.tiles)} and ${few(action.blind)} blind`;
    case 'charlestonVote':
      return action.stop ? 'Stop after the first Charleston' : 'Go round a second time';
    case 'courtesy':
      return action.tiles.length === 0 ? 'Offer nothing' : `Offer ${names(action.tiles)}`;
    case 'discard':
      return `Discard ${nameOf(action.tile)}`;
    case 'exchangeJoker':
      return `Swap ${a(kindOf(action.tile))} for ${possessive(who[action.owner])} Joker`;
    case 'exchangeBlank':
      return `Use a Blank to fetch ${a(kindOf(action.discard))}`;
    case 'mahjong':
      return 'Declare Mahjong';
    case 'claim': {
      const tile = nameOf(calledTile(view)!);
      if (action.claim.type === 'mahjong') return `Call ${tile} for Mahjong`;
      return action.claim.type === 'pass' ? `Let ${tile} go` : `Call ${tile} for a ${GROUPS[action.claim.tiles.length + 1]}`;
    }
    default:
      return '';
  }
}

// ───────────────────────────── Why

export interface Explained {
  why: string;
  away: { mine: number; best: number } | null;
}

/** `ok` = the move was as good as the best one. */
export function explain(p: Position, action: SeatAction, verdict: Verdict, ok: boolean, who: Names): Explained {
  if (verdict.because === 'win') return { why: missedWin(p, verdict.best, who), away: null };
  if (verdict.because === 'false') return { why: 'These tiles fit no hand on the card, so the call was false and your hand was dead.', away: null };
  switch (action.type) {
    case 'pass':
      return explainPass(p, action, verdict.best as typeof action, ok);
    case 'courtesy':
      return explainCourtesy(p, action.tiles, (verdict.best as typeof action).tiles, ok);
    case 'charlestonVote':
      return { why: explainVote(p, verdict, action.stop, ok), away: null };
    case 'claim':
      return explainClaim(p, action, verdict.best as typeof action, ok);
    case 'discard':
      return explainDiscard(p, action.tile, verdict, ok, who);
    case 'exchangeJoker': {
      const after = afterSwap(p, action.tile);
      return {
        why: ok ? `A Joker can stand for any tile in a group of 3 or more. You were ${place(p, after)} with it.`
          : `Your ${nameOf(action.tile)} was needed as a real tile: a Joker cannot take its place in a pair or a single.`,
        away: { mine: after.away, best: Math.min(after.away, p.now.away) },
      };
    }
    case 'exchangeBlank':
      return { why: ok ? `The ${nameOf(action.discard)} brought your hand closer.` : 'The tile you fetched did not bring your hand closer, and the Blank was gone.', away: null };
    default:
      return { why: winText(p), away: null };
  }
}

function winText(p: Position): string {
  const wins = legalOf(p.view, 'mahjong')?.matches ?? legalOf(p.view, 'claim')?.mahjong ?? [];
  return wins.length > 0 ? `${nameOfWin(p.card, wins[0])}, worth ${wins[0].value}.` : 'All 14 tiles fit a hand on the card.';
}

function missedWin(p: Position, best: SeatAction, who: Names): string {
  if (best.type === 'exchangeJoker') {
    return `Your ${nameOf(best.tile)} could be swapped for ${possessive(who[best.owner])} Joker, and that Joker completed your hand.`;
  }
  if (best.type === 'exchangeBlank') return `A Blank could fetch the ${nameOf(best.discard)} that completed your hand.`;
  return `You had Mahjong: ${winText(p)}`;
}

/** 'three of your closest hands use it, such as FF 222 …' */
function useText(p: Position, kind: TileKind): string {
  const users = usersOf(p, kind);
  const near = nearHands(p.now).length;
  if (users.length === 0) return 'none of your closest hands needs it';
  const example = nameOfPlan(p.card, users[0]);
  if (near === 1) return `your closest hand, ${example}, needs it`;
  return users.length === 1 ? `one of your closest hands needs it (${example})` : `${users.length === near ? (near === 2 ? 'both' : 'all') : few(users.length)} of your ${near === users.length && near === 2 ? '' : `${few(near)} `}closest hands need it, such as ${example}`;
}
export const capital = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** 'No other North is left to find.' when that is a reason to let go of it. */
function goneText(p: Position, kind: TileKind): string {
  const left = unseen(p.view, kind);
  const users = usersOf(p, kind);
  if (left > 1 || kind === 'J' || kind === 'X') return '';
  const wanted = users.some((h) => h.needed.some((n) => n.kind === kind));
  if (!wanted && users.length > 0) return '';
  return left === 0 ? ` You could already see every other ${kindName(kind)}.` : ` Only one other ${kindName(kind)} was still unseen.`;
}

/** The player with the most groups on the table who might want this kind. */
export const worstThreat = (p: Position, kind: TileKind): Threat | undefined =>
  p.reading.threats.filter((t) => t.wants.has(kind)).sort((x, y) => y.exposures - x.exposures)[0];

function riskText(p: Position, kind: TileKind, who: Names): string {
  const name = kindName(kind);
  const threat = worstThreat(p, kind);
  if (threat) {
    const groups = threat.exposures === 1 ? 'a group' : `${few(threat.exposures)} groups`;
    return `${who[threat.seat]} had ${groups} on the table, and a hand with ${threat.exposures === 1 ? 'that group' : 'those groups'} can use ${name}.`;
  }
  const seen = p.view.discards.some((d) => kindOf(d.tile) === kind);
  if (seen) return `${name} could still help somebody.`;
  return `Nobody had discarded ${a(kind)} yet, and with ${p.view.wallCount} tiles left in the wall somebody may have been waiting for one.`;
}

function explainDiscard(p: Position, tile: TileId, verdict: Verdict, ok: boolean, who: Names): Explained {
  const kind = kindOf(tile);
  const mine = without(p, [tile]);
  const { best } = verdict;
  if (best.type === 'exchangeJoker') {
    const after = afterSwap(p, best.tile);
    const gain = after.away < p.now.away ? ` It would have put you ${place(p, after)}.` : ' A Joker is worth more than almost any other tile.';
    return {
      why: `Your ${nameOf(best.tile)} could be swapped for ${possessive(who[best.owner])} Joker before you discarded.${gain}`,
      away: { mine: mine.away, best: Math.min(mine.away, after.away) },
    };
  }
  const bestTile = best.type === 'discard' ? best.tile : tile;
  const bestKind = kindOf(bestTile);
  const other = ok ? mine : without(p, [bestTile]);
  const facts = { mine: mine.away, best: other.away };
  const stay = mine.away === p.now.away ? 'you stayed' : 'you were';
  if (ok) {
    if (mine.away >= NEVER) return { why: `No hand on the card could still be made, so the safest tile was the right one.`, away: null };
    const use = usersOf(p, kind).length === 0 ? 'None of your closest hands needs it' : 'It costs you the least of all your tiles';
    return { why: `${use}, and ${stay} ${place(p, mine)}.${goneText(p, kind)}`, away: facts };
  }
  if (isJoker(tile)) {
    return { why: `A Joker can be any tile in a group of 3 or more, and once discarded it is gone for good. ${nameOf(bestTile)} was the one to let go.`, away: facts };
  }
  if (verdict.because === 'risk') {
    const price = other.away <= mine.away ? 'was safer and kept your hand just as close' : 'was the safer tile, even at the price of a step back';
    return { why: `${riskText(p, kind, who)} ${nameOf(bestTile)} ${price}.`, away: facts };
  }
  if (other.away >= NEVER) return { why: `${riskText(p, kind, who)}`, away: null };
  if (mine.away > other.away) {
    const now = mine.away >= NEVER ? 'left you with no hand to make' : `was a step back, to ${place(p, mine)}`;
    return { why: `That ${now}. Discarding ${nameOf(bestTile)} would have kept you ${handOf(p, mine) === handOf(p, other) ? away(other.away) : place(p, other)}.${goneText(p, bestKind)}`, away: facts };
  }
  const lead = mine.away === 1 ? 'You were one tile away either way' : `You were ${mine.away} away either way`;
  const usersMine = usersOf(p, kind).length;
  const usersBest = usersOf(p, bestKind).length;
  if (usersMine > usersBest) {
    return { why: `${lead}, but ${useText(p, kind)}. ${usersBest === 0 ? `None needs ${nameOf(bestTile)}` : `Only ${few(usersBest)} would miss ${nameOf(bestTile)}`}.${goneText(p, bestKind)}`, away: facts };
  }
  const [liveMine, liveBest] = [helpful(p, mine), helpful(p, other)];
  if (liveBest > liveMine) {
    return { why: `${lead}, but keeping ${nameOf(tile)} left more tiles that help: ${liveBest} still to be found instead of ${liveMine}.${goneText(p, bestKind)}`, away: facts };
  }
  const gone = goneText(p, bestKind);
  if (gone) return { why: `${lead}, but ${nameOf(tile)} had the better chances.${gone}`, away: facts };
  const rich = other.hands[0];
  if (rich && mine.hands[0] && rich.value > mine.hands[0].value) {
    return { why: `${lead}, but keeping ${nameOf(tile)} kept ${nameOfPlan(p.card, rich)} in reach, which is worth ${rich.value} instead of ${mine.hands[0].value}.`, away: facts };
  }
  const further = p.now.hands.filter((h) => h.distance <= p.now.away + 2);
  const also = usersOf(p, kind, further);
  if (also.length > usersOf(p, bestKind, further).length) {
    return { why: `${lead}, but ${nameOf(tile)} also served hands one step further off, such as ${nameOfPlan(p.card, also[0])}. ${nameOf(bestTile)} served fewer.`, away: facts };
  }
  return { why: `${lead}. Over all the hands you could still make, ${nameOf(tile)} had ${verdict.loss > LIMITS.inaccuracy ? 'clearly' : 'a little'} more to offer than ${nameOf(bestTile)}.`, away: facts };
}

/** Unseen tiles that would bring one of the closest hands a step nearer. */
function helpful(p: Position, o: Outlook): number {
  const kinds = new Set<TileKind>();
  for (const h of o.hands) if (h.distance === o.away) for (const k of h.improves ?? []) if (k !== 'J') kinds.add(k);
  return [...kinds].reduce((n, k) => n + Math.max(0, unseen(p.view, k)), 0);
}

/** The tiles of `mine` that `best` would have kept. Tiles of one kind are all the same. */
function extra(mine: readonly TileId[], best: readonly TileId[]): TileId[] {
  const left = best.map(kindOf);
  return mine.filter((t) => {
    const i = left.indexOf(kindOf(t));
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
}

function explainPass(p: Position, mine: Extract<SeatAction, { type: 'pass' }>, best: Extract<SeatAction, { type: 'pass' }>, ok: boolean): Explained {
  const after = without(p, mine.tiles);
  const other = ok ? after : without(p, best.tiles);
  const facts = { mine: after.away, best: other.away };
  if (ok) {
    const used = mine.tiles.filter((t) => usersOf(p, kindOf(t)).length > 0);
    const spare = used.length === 0 ? 'None of your closest hands needed these tiles' : 'These were the tiles you could spare most easily';
    if (mine.tiles.length === 0) return { why: `Every tile was useful, so sending on unseen ones was right. You were ${place(p, p.now)}.`, away: facts };
    return { why: `${spare}. You were ${place(p, after)}.${mine.blind > 0 ? ' Passing the rest blind kept your useful tiles.' : ''}`, away: facts };
  }
  const gave = extra(mine.tiles, best.tiles);
  const kept = extra(best.tiles, mine.tiles);
  const useful = [...gave].sort((x, y) => usersOf(p, kindOf(y)).length - usersOf(p, kindOf(x)).length)[0];
  if (useful === undefined) {
    // Fewer tiles of the player's own went out than should have: blind without need.
    return { why: `You had ${kept.length === 1 ? 'a tile' : 'tiles'} to spare: ${names(kept)}. Passing blind sends on tiles you never saw, and some of them might have helped you.`, away: facts };
  }
  const further = after.away > other.away ? ` Your pass left you ${after.away} away instead of ${other.away}.` : '';
  const users = usersOf(p, kindOf(useful));
  const reason = users.length > 0 ? `${capital(useText(p, kindOf(useful)))}` : `It still had some use in hands a little further away`;
  const instead = kept.length === 0 ? (best.blind > mine.blind ? ` Passing ${few(best.blind)} blind would have let you keep it.` : '') : ` ${capital(names(kept))} ${kept.length === 1 ? 'was' : 'were'} easier to spare.`;
  return { why: `${nameOf(useful)} was worth keeping: ${reason[0].toLowerCase()}${reason.slice(1)}.${further}${instead}`, away: facts };
}

function explainCourtesy(p: Position, mine: readonly TileId[], best: readonly TileId[], ok: boolean): Explained {
  const after = without(p, mine);
  const facts = { mine: after.away, best: ok ? after.away : without(p, best).away };
  if (ok) {
    return { why: mine.length === 0 ? `You had nothing to spare: you were ${place(p, p.now)}.` : `You could spare ${mine.length === 1 ? 'it' : 'them'}, and a new tile might help. You were ${place(p, after)}.`, away: facts };
  }
  const gave = extra(mine, best);
  if (gave.length === 0) {
    const kept = extra(best, mine);
    return { why: `You could spare ${names(kept)} too. You only trade as many tiles as the smaller offer, so offering more costs nothing.`, away: facts };
  }
  const useful = [...gave].sort((x, y) => usersOf(p, kindOf(y)).length - usersOf(p, kindOf(x)).length)[0];
  return { why: `${nameOf(useful)} was worth keeping: ${useText(p, kindOf(useful))}. You may offer fewer than three tiles, or none.`, away: facts };
}

function explainVote(p: Position, verdict: Verdict, stop: boolean, ok: boolean): string {
  const where = p.now.away >= NEVER ? 'Your hand fitted nothing yet' : `You were ${place(p, p.now)}`;
  const shouldStop = (verdict.best as Extract<SeatAction, { type: 'charlestonVote' }>).stop;
  if (ok) return shouldStop ? `${where}, and three more passes would have cost you tiles you wanted.` : `${where}, and you still had tiles to spare for three more passes.`;
  return stop ? `${where} and still had tiles to spare, so three more passes were more likely to help than to hurt.`
    : `${where} with little left to spare, so another Charleston would make you pass tiles you wanted.`;
}

const moreText = (n: number): string => (n === 0 ? 'no other could' : `only ${few(n)} more could`);

function explainClaim(p: Position, action: Extract<SeatAction, { type: 'claim' }>, best: Extract<SeatAction, { type: 'claim' }>, ok: boolean): Explained {
  const { view } = p;
  const tile = calledTile(view)!;
  const name = nameOf(tile);
  const { claim } = action;
  if (claim.type === 'mahjong') return { why: winText(p), away: null };
  const now = p.now;
  /** The group in question: the one that was called, the one that should have been, or the smallest on offer. */
  const called = claim.type === 'expose' ? claim.tiles
    : best.claim.type === 'expose' ? best.claim.tiles
      : (legalOf(view, 'claim')?.exposures.filter((o) => o.fitsCard) ?? []).map((o) => ({ o, away: afterCall(p, tile, o.tiles).away })).sort((x, y) => x.away - y.away)[0]?.o.tiles;
  if (!called) return { why: `No hand on the card could use a group of ${name}.`, away: null };
  const group = GROUPS[called.length + 1];
  const after = afterCall(p, tile, called);

  if (claim.type === 'pass' && best.claim.type === 'expose') {
    const facts = { mine: now.away, best: Math.min(now.away, after.away) };
    if (after.away < now.away) {
      return { why: `A ${group} of ${name} would have left you ${place(p, after)}. Without it you stayed ${now.away} away.`, away: facts };
    }
    return { why: `A ${group} of ${name} fits ${handOf(p, after)}, and ${moreText(unseen(view, kindOf(tile)))} still turn up. Calling saved you the wait.`, away: facts };
  }
  if (claim.type === 'pass') {
    const facts = { mine: now.away, best: now.away };
    const concealed = now.hands[0]?.concealed ? `Your closest hand, ${handOf(p, now)}, is concealed: calling would have ruled it out.` : null;
    if (concealed) return { why: concealed, away: facts };
    if (after.away >= now.away) return { why: `Right to wait: a ${group} would have left you ${after.away >= NEVER ? 'with no hand to make' : `${after.away} away`}, no closer than the ${now.away} you were.`, away: facts };
    return { why: `A ${group} was a step closer, but it would have tied you to ${handsLeft(after)} and shown your plan.`, away: facts };
  }
  const facts = { mine: after.away, best: ok ? after.away : now.away };
  if (ok) {
    return { why: after.away < now.away ? `The ${group} brought you from ${now.away} away to ${place(p, after)}.` : `The ${group} fits ${handOf(p, after)}, and you were ${away(after.away)}.`, away: facts };
  }
  if (after.away >= NEVER) return { why: `No hand on the card you could still make has a ${group} of ${name}, so this call ruled out a win.`, away: facts };
  if (best.claim.type === 'expose') {
    const right = best.claim.tiles;
    const wild = (ts: readonly TileId[]): number => ts.filter(isJoker).length;
    const other = afterCall(p, tile, right);
    if (right.length === claim.tiles.length && wild(right) < wild(claim.tiles)) return { why: 'You had enough real tiles, so a Joker went into the group without need.', away: { mine: after.away, best: Math.min(after.away, other.away) } };
    return { why: `Calling was right, but as a ${GROUPS[right.length + 1]}: that kept you ${place(p, other)}. As a ${group} it left you ${place(p, after)}.`, away: { mine: after.away, best: Math.min(after.away, other.away) } };
  }
  const shut = now.hands[0]?.concealed ? ` It also ruled out ${handOf(p, now)}, which is concealed.` : '';
  if (after.away > now.away) return { why: `It moved you back: from ${now.away} away to ${place(p, after)}.${shut}`, away: facts };
  return { why: `It tied you to ${handsLeft(after)}, and you were ${after.away === now.away ? 'no closer than before' : `only ${now.away - after.away} closer`}: ${place(p, after)}.${shut}`, away: facts };
}

/** 'the one hand with this group' / 'the 3 hands with this group'. */
const handsLeft = (after: Outlook): string => (after.hands.length === 1 ? 'the one hand with that group' : `the ${after.hands.length} hands with that group`);

/** Why a choice made no real difference. `why` = what there is to say about the move itself. */
export function explainFine(p: Position, action: SeatAction, verdict: Verdict, why: string): string {
  switch (action.type) {
    case 'discard': {
      const same = Math.round(verdict.open * p.view.rack.length);
      if (same >= p.view.rack.length - 1) return `No real difference: you were ${place(p, p.now)}, and no single discard could change much.`;
      return `No real difference: ${few(same)} of your ${few(p.view.rack.length)} tiles were about as easy to spare. You were ${place(p, without(p, [action.tile]))}.`;
    }
    case 'pass':
    case 'courtesy':
      return `No real difference: you had plenty of tiles that were as easy to spare. You were ${place(p, without(p, action.tiles))}.`;
    case 'charlestonVote':
      return `A close call, and either answer was fine. You were ${place(p, p.now)}.`;
    case 'claim':
      return action.claim.type === 'expose' ? `${why} Letting it go would have been about as good.` : why;
    default:
      return why;
  }
}

/** What became of a discard, seen from the end of the game. */
export function outcomeOf(tile: TileId, end: SeatView, who: Names): string | null {
  const { phase } = end;
  if (phase.type === 'gameOver' && phase.result.type === 'mahjong' && phase.result.winningTile === tile && phase.result.discarder === end.seat) {
    return `${who[phase.result.winner]} won with it.`;
  }
  const by: Seat | null = end.discards.find((d) => d.tile === tile && d.by === end.seat)?.claimedBy ?? null;
  return by === null ? null : `${who[by]} called it.`;
}
