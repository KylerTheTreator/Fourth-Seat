/** One position in, one piece of advice out. Pure: what happened before is CoachMemory's business (memory.ts). */
import { analyzeCard, findWinningHands, handText, handsMatchingExposures, winningTiles } from '../../../card';
import type { Card, CardHand, HandAnalysis, WinMatch } from '../../../card';
import { kindName, kindOf } from '../../../core';
import type { Seat, TileId, TileKind } from '../../../core';
import type { ExposureOption, LegalAction, SeatAction, SeatView } from '../../../engine';
import { ATOMIC_HAND_ID } from '../../../engine';
import { asGroup, bestDistance, handById, leastUseful, planOf, read, spareTiles } from './read';
import type { Reading } from './read';

export interface Hint {
  /** Catalogue id in docs/TUTORIAL_SCRIPT.md (K0 and W0 are ours: "let it go" and "waiting"). */
  id: string;
  text: string;
  /** For the "Why?" expander. */
  why: string;
  tone: 'tip' | 'good' | 'warn';
}

export interface Target {
  handId: string;
  /** The hand with the numbers and winds you are collecting. */
  plan: CardHand;
  /** 'FFF 22 444 66 8888' */
  name: string;
  away: number;
  concealed: boolean;
  value: number;
  /** 'two 6 Bam and an 8 Bam' */
  needs: string;
}

export interface Advice {
  hint: Hint;
  /** Rack tiles to point at. */
  tiles: TileId[];
  /** What the coach would do. Always legal; null when nothing is asked of the player. */
  action: SeatAction | null;
  targets: Target[];
}

export type NameOf = (seat: Seat) => string;

// ───────────────────────────── Words

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
export const list = (items: readonly string[], word = 'and'): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;
export const tileList = (tiles: readonly TileId[]): string => list(tiles.map((t) => kindName(kindOf(t))));
export const a = (kind: TileKind): string => {
  const name = kindName(kind);
  if (['N', 'E', 'W', 'S', 'WD'].includes(kind)) return name;
  return `${/^[AEIOU8]/.test(name) ? 'an' : 'a'} ${name}`;
};
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export function needsText(t: HandAnalysis): string {
  const total = new Map<TileKind, number>();
  for (const n of t.needed) total.set(n.kind, (total.get(n.kind) ?? 0) + n.count);
  const parts = [...total].map(([kind, n]) => (n === 1 ? a(kind) : `${NUMBER_WORDS[n] ?? n} ${kindName(kind).replace(/(Flower|Dragon|Bam|Crak|Dot|Joker)$/, '$1s')}`));
  return parts.length <= 4 ? list(parts) : `${parts.slice(0, 3).join(', ')} and ${parts.length - 3} more`;
}

const planFor = (card: Card, t: HandAnalysis): CardHand => planOf(handById(card, t.handId)!, t.variant!.groups);
/** 'FF 555 666 777 888': as printed, with the player's own numbers and winds. */
export const nameOfPlan = (card: Card, t: HandAnalysis): string => handText(planFor(card, t));
export const nameOfWin = (card: Card, win: WinMatch): string => {
  const hand = handById(card, win.handId);
  return hand ? handText(planOf(hand, win.groups)) : win.handId === ATOMIC_HAND_ID ? 'Seven pairs' : 'Your hand';
};
/** Rack and exposed groups together: 13 between turns, 14 with a tile too many. */
export const tilesHeld = (r: Reading): number => r.exposures.reduce((n, e) => n + e.size, r.tiles.length);
export const targetOf = (card: Card, t: HandAnalysis): Target => ({
  handId: t.handId, plan: planFor(card, t), name: nameOfPlan(card, t), away: t.distance, concealed: t.concealed, value: t.value, needs: needsText(t),
});

/** Which hands of the plan a tile serves, for "Why?". */
function usesOf(r: Reading, kind: TileKind): string[] {
  return r.targets.filter((t) => t.keep.includes(kind)).map((t) => nameOfPlan(r.card, t));
}

// ───────────────────────────── Advice

const find = <T extends LegalAction['type']>(view: SeatView, type: T) =>
  view.legal.find((l): l is Extract<LegalAction, { type: T }> => l.type === type);

export function advise(view: SeatView, card: Card, nameOf: NameOf): Advice {
  return adviseFrom(read(view, card), nameOf);
}

export function adviseFrom(r: Reading, nameOf: NameOf): Advice {
  const { view, card } = r;
  const targets = r.targets.map((t) => targetOf(card, t));
  const done = (hint: Hint, action: SeatAction | null, tiles: TileId[] = []): Advice => ({ hint, action, tiles, targets });

  const claim = find(view, 'claim');
  // The question comes with every discard; there is nothing to say about one that is of no use.
  if (claim && (claim.exposures.length > 0 || claim.mahjong)) return adviseClaim(r, claim, done);
  const pass = find(view, 'pass');
  if (pass) return advisePass(r, pass, done);
  if (find(view, 'charlestonVote')) return adviseVote(r, done);
  const courtesy = find(view, 'courtesy');
  if (courtesy) return adviseCourtesy(r, courtesy, done);
  const discard = find(view, 'discard');
  if (discard) return adviseTurn(r, discard.tiles, nameOf, done);
  const action: SeatAction | null = find(view, 'draw') ? { type: 'draw', seat: view.seat } : null;
  return done(standing(r), action);
}

type Done = (hint: Hint, action: SeatAction | null, tiles?: TileId[]) => Advice;

/** The plain "where am I" line: how close, and to what. */
export function standing(r: Reading): Hint {
  const [first, second] = r.targets;
  if (!first) {
    return {
      id: 'H0', tone: 'tip', text: 'No hand on the card can be finished now. Play safe.',
      why: 'The tiles you would need are gone, or your exposed groups don’t fit any hand. You can still stop others from winning.',
    };
  }
  const { card } = r;
  const name = nameOfPlan(card, first);
  if (first.distance === 1 && tilesHeld(r) === 13) {
    const wins = winningTiles(card, r.tiles, r.exposures).filter((k) => k !== 'J');
    if (wins.length > 0) {
      const text = wins.length <= 4 ? list(wins.map(a), 'or') : 'any tile your hand still needs';
      return { id: 'H4', tone: 'good', text: `One away! Watch for ${text}.`, why: `Your closest hand is ${name}, worth ${first.value}. You can call a winning tile from any discard, whoever’s turn it is.` };
    }
  }
  if (first.distance <= 3 && first.distance > 0) {
    return {
      id: 'H3', tone: 'tip', text: `You are ${first.distance} away from ${name}. You need ${needsText(first)}.`,
      why: first.distance === 1 ? 'The tile that completes your hand can be called from any discard, even for a single or a pair.'
        : first.concealed ? 'This hand is concealed: only call the tile that wins.' : 'You may call a discard when it completes a group of 3 or more.',
    };
  }
  return {
    id: 'H1', tone: 'tip',
    text: second
      ? `Best bets: ${name} (${first.distance} away), then ${nameOfPlan(card, second)} (${second.distance} away).`
      : `Best bet: ${name} (${first.distance} away).`,
    why: `For ${name} you still need ${needsText(first)}.`,
  };
}

// ───────────────────────────── Charleston

function whyPass(r: Reading, tiles: readonly TileId[]): string {
  const top = r.targets[0];
  if (!top) return 'Nothing on the card is close, so any tile will do.';
  const used = tiles.filter((t) => usesOf(r, kindOf(t)).length > 0);
  const close = `You are closest to ${nameOfPlan(r.card, top)} (${top.distance} away).`;
  return used.length === 0
    ? `${close} None of your best hands uses these.`
    : `${close} You have no better tiles to spare, though ${tileList(used)} could still help.`;
}

function advisePass(r: Reading, legal: Extract<LegalAction, { type: 'pass' }>, done: Done): Advice {
  const { seat } = r.view;
  const spare = spareTiles(r, legal.tiles);
  if (legal.maxBlind > 0 && spare.length < 3) {
    const blind = (3 - spare.length) as 1 | 2 | 3;
    return done(
      {
        id: 'CH6', tone: 'tip',
        text: spare.length === 0 ? 'No spare tiles? Pass 3 blind.' : `Only ${plural(spare.length, 'spare tile')}: ${tileList(spare)}. Pass ${blind} blind.`,
        why: 'On this pass you may send on incoming tiles without looking, so you keep the ones you need.',
      },
      { type: 'pass', seat, tiles: spare, blind },
      spare,
    );
  }
  const tiles = leastUseful(r, legal.tiles).slice(0, 3);
  return done(
    { id: 'CH1', tone: 'tip', text: `Pass these: ${tileList(tiles)}. They help your best hands the least.`, why: whyPass(r, tiles) },
    { type: 'pass', seat, tiles, blind: 0 },
    tiles,
  );
}

function adviseVote(r: Reading, done: Done): Advice {
  const away = r.targets[0]?.distance ?? 14;
  const name = r.targets[0] ? nameOfPlan(r.card, r.targets[0]) : '';
  const vote = (stop: boolean): SeatAction => ({ type: 'charlestonVote', seat: r.view.seat, stop });
  if (away <= 6) {
    return done(
      { id: 'CH7', tone: 'good', text: 'Your hand is shaping up nicely. Stop here.', why: `You are ${away} away from ${name}. Another Charleston would make you give up tiles you want, and help the others.` },
      vote(true),
    );
  }
  return done(
    {
      id: 'CH8', tone: 'tip',
      text: away >= 9 ? 'Still scattered? Go again for more chances.' : 'It’s a close call, but three more passes could help. Go again.',
      why: `You are ${away} away from your best hand. New tiles can only help while you have some to spare.`,
    },
    vote(false),
  );
}

function adviseCourtesy(r: Reading, legal: Extract<LegalAction, { type: 'courtesy' }>, done: Done): Advice {
  const spare = spareTiles(r, legal.tiles).slice(0, 3);
  const n = spare.length;
  return done(
    n === 0
      ? { id: 'CH9', tone: 'tip', text: 'Every tile helps you. Offer nothing.', why: 'The courtesy pass is optional. You only trade as many tiles as the smaller offer.' }
      : {
          id: 'CH9', tone: 'tip', text: `You have ${plural(n, 'tile')} you don’t need: ${tileList(spare)}. Offer ${n}.`,
          why: 'You trade as many tiles as the smaller offer, so offering more costs nothing.',
        },
    { type: 'courtesy', seat: r.view.seat, tiles: spare },
    spare,
  );
}

// ───────────────────────────── Your turn

function adviseTurn(r: Reading, allowed: readonly TileId[], nameOf: NameOf, done: Done): Advice {
  const { view, card, targets } = r;
  const { seat } = view;
  const wins = find(view, 'mahjong')?.matches ?? [];
  if (wins.length > 0) {
    return done(
      { id: 'K1', tone: 'good', text: `That’s Mahjong! ${nameOfWin(card, wins[0])}, worth ${wins[0].value}.`, why: 'All 14 tiles fit this hand. Declare it before you discard!' },
      { type: 'mahjong', seat },
    );
  }

  const swap = bestExchange(r);
  if (swap) {
    const { option, wins: completes } = swap;
    const kind = kindOf(option.tile);
    const whose = option.owner === seat ? 'your own' : `${nameOf(option.owner)}’s`;
    return done(
      completes
        ? { id: 'J2', tone: 'good', text: 'Swap for that Joker and you have Mahjong!', why: `Your ${kindName(kind)} takes the Joker’s place in ${whose} group, and the Joker completes your hand.` }
        : { id: 'J1', tone: 'good', text: `Don’t discard your ${kindName(kind)}: swap it for ${whose} Joker. Tap the Swap button.`, why: 'A Joker can be any tile in a group of 3 or more, so it is worth more to you than the real tile.' },
      { type: 'exchangeJoker', seat, tile: option.tile, owner: option.owner, exposureId: option.exposureId },
      [option.tile],
    );
  }

  const away = targets[0]?.distance ?? 14;
  const defend = away >= 5 && view.wallCount <= VERY_LATE_WALL;
  const tile = leastUseful(r, allowed, defend)[0];
  const kind = kindOf(tile);
  const action: SeatAction = { type: 'discard', seat, tile };
  const name = kindName(kind);
  if (defend) {
    return done(
      { id: 'D6', tone: 'warn', text: `Winning looks tough. Play safe: discard ${article(name)}.`, why: `You are ${away} away with ${view.wallCount} tiles left. ${riskReason(r, kind, nameOf)}` },
      action, [tile],
    );
  }
  const uses = usesOf(r, kind);
  const plan = targets[0] ? ` You are ${away} away from ${nameOfPlan(card, targets[0])}.` : '';
  return done(
    uses.length === 0
      ? { id: 'D1', tone: 'tip', text: `Suggest discarding ${article(name)}: none of your best hands needs it.`, why: `${riskReason(r, kind, nameOf)}${plan}` }
      : { id: 'D1', tone: 'tip', text: `Suggest discarding ${article(name)}: it costs you the least.`, why: `It could help ${uses[0]}, but your other tiles help more.${plan}` },
    action, [tile],
  );
}
const VERY_LATE_WALL = 30;
const article = (name: string): string => `the ${name}`;

export function riskReason(r: Reading, kind: TileKind, nameOf: NameOf): string {
  const name = kindName(kind);
  switch (r.risk(kind)) {
    case 'high':
    case 'medium': {
      const threat = r.threats.find((t) => t.wants.has(kind));
      return threat ? `Careful: ${nameOf(threat.seat)} might want it.` : `No ${name} has been discarded yet, so someone might be collecting it.`;
    }
    case 'safe':
      return r.view.discards.some((d) => kindOf(d.tile) === kind)
        ? `${name} has been discarded before, so probably nobody wants it.`
        : `You can see every other ${name}, so it is unlikely that anyone is waiting for it.`;
    case 'low':
      return `Nobody has shown any interest in ${name} so far.`;
  }
}

type ExchangeOption = Extract<LegalAction, { type: 'exchangeJoker' }>['options'][number];

/** A swap that wins, or else one that does not set the hand back. */
function bestExchange(r: Reading): { option: ExchangeOption; wins: boolean } | null {
  const options = find(r.view, 'exchangeJoker')?.options ?? [];
  let ok: ExchangeOption | null = null;
  const before = r.targets[0]?.distance ?? 14;
  const tried = new Set<string>();
  for (const option of options) {
    const key = `${option.tile} ${option.owner} ${option.exposureId}`;
    if (tried.has(key)) continue;
    tried.add(key);
    const tiles = [...r.view.rack.filter((t) => t !== option.tile).map(kindOf), 'J' as TileKind];
    // Swapping on your own group changes its jokers, not its kind or size.
    const exposures = r.view.seats[r.view.seat].exposures.map((e) => {
      const g = asGroup(e);
      return option.owner === r.view.seat && e.id === option.exposureId ? { ...g, jokers: g.jokers - 1 } : g;
    });
    const dead = option.owner === r.view.seat ? r.dead : [...r.dead, kindOf(option.tile)];
    if (findWinningHands(r.card, tiles, exposures).length > 0) return { option, wins: true };
    if (!ok && bestDistance(r.card, tiles, exposures, dead) <= before) ok = option;
  }
  return ok && { option: ok, wins: false };
}

// ───────────────────────────── Calling

/** As on the buttons of the call panel. */
const GROUPS: Record<number, string> = { 3: 'Pung', 4: 'Kong', 5: 'Quint', 6: 'Sextet' };

function adviseClaim(r: Reading, legal: Extract<LegalAction, { type: 'claim' }>, done: Done): Advice {
  const { view, card, targets } = r;
  const { seat } = view;
  const kind = kindOf((view.phase as Extract<SeatView['phase'], { type: 'callWindow' }>).tile);
  const pass: SeatAction = { type: 'claim', seat, claim: { type: 'pass' } };
  const wins = legal.mahjong ?? [];
  if (wins.length > 0) {
    return done(
      { id: 'K1', tone: 'good', text: `That’s Mahjong! ${nameOfWin(card, wins[0])}, worth ${wins[0].value}.`, why: `This ${kindName(kind)} completes your hand. Mahjong beats any call for a group.` },
      { type: 'claim', seat, claim: { type: 'mahjong' } },
    );
  }

  const usable = legal.exposures.filter((o) => o.fitsCard);
  if (legal.exposures.length > 0 && usable.length === 0) {
    return done(
      { id: 'K4', tone: 'warn', text: 'Don’t call! No hand on the card works with that group.', why: 'An exposed group that fits no hand makes yours dead: you could not win this game any more.' },
      pass,
    );
  }

  const before = targets[0]?.distance ?? 14;
  const rate = (o: ExposureOption) => {
    const tiles = view.rack.filter((t) => !o.tiles.includes(t)).map(kindOf);
    const group = asGroup({ kind: o.kind, tiles: [(view.phase as { tile: TileId }).tile, ...o.tiles] });
    return { o, away: bestDistance(card, tiles, [...r.exposures, group], r.dead) };
  };
  const [best, second] = usable.map(rate).sort((x, y) => x.away - y.away || x.o.jokers - y.o.jokers || y.o.size - x.o.size);
  if (best && best.away < before) {
    const after = analyzeAfter(r, best.o);
    const hand = after?.name ?? 'a hand';
    if (best.away >= 5) {
      return done(
        { id: 'K5', tone: 'tip', text: 'You can call, but exposing early gives away your plan. Maybe wait.', why: `It would leave you ${best.away} away from ${hand}, and tied to hands with this group.` },
        pass,
      );
    }
    const action: SeatAction = { type: 'claim', seat, claim: { type: 'expose', tiles: best.o.tiles } };
    const why = `You would be ${best.away} away from ${hand} instead of ${before} from your best hand now.`;
    const savesJoker = best.o.jokers === 0 && second !== undefined && second.away === best.away && second.o.jokers > 0;
    return done(
      savesJoker
        ? { id: 'K6', tone: 'good', text: `Call a ${GROUPS[best.o.size]}! Use your real ${kindName(kind)}s and keep the Joker.`, why }
        : { id: 'K2', tone: 'good', text: `Call a ${GROUPS[best.o.size]}: it gets you closer to ${hand}.`, why },
      action, best.o.tiles,
    );
  }

  const concealed = targets.find((t) => t.concealed && t.improves?.includes(kind));
  if (concealed) {
    return done(
      { id: 'K3', tone: 'warn', text: `Better pass: ${nameOfPlan(card, concealed)} must stay concealed.`, why: 'Exposing a group closes off every concealed (C) hand.' },
      pass,
    );
  }
  return done(
    { id: 'K0', tone: 'tip', text: `Let this ${kindName(kind)} go: calling it doesn’t get you closer.`, why: targets[0] ? `You are ${before} away from ${nameOfPlan(card, targets[0])}. Exposing would only show your plan.` : 'Exposing would only show your plan.' },
    pass,
  );
}

function analyzeAfter(r: Reading, o: ExposureOption): Target | null {
  const { view, card } = r;
  const rack = view.rack.filter((t) => !o.tiles.includes(t));
  const exposure = { kind: o.kind, tiles: [(view.phase as { tile: TileId }).tile, ...o.tiles] };
  const groups = [...r.exposures, asGroup(exposure)];
  const fit = new Set(handsMatchingExposures(card, groups));
  const hands = card.hands.filter((h) => fit.has(h.id));
  const best = analyzeBest({ ...card, hands }, rack.map(kindOf), groups, r.dead);
  return best ? targetOf(card, best) : null;
}

const analyzeBest = (card: Card, tiles: TileKind[], groups: Reading['exposures'], dead: TileKind[]): HandAnalysis | undefined =>
  analyzeCard(card, tiles, groups, dead, { limit: 1, possibleOnly: true })[0];
