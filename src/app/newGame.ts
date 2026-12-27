/** New-game choices: state, reducer, persistence shape and the SessionConfig built from them. Pure. */
import type { BotDifficulty } from '../bots/types';
import { validateCard } from '../card';
import type { Card } from '../card/types';
import { DEFAULT_RULES } from '../engine';
import type { HouseRules } from '../engine/types';
import { CALL_WINDOW_MS } from '../session';
import type { GameSpeed, PlayerSetup, SessionConfig } from '../session/types';
import type { Settings } from '../shared';

export const DIFFICULTIES: readonly BotDifficulty[] = ['beginner', 'intermediate', 'expert'];
export const SPEEDS: readonly GameSpeed[] = ['slow', 'normal', 'fast', 'instant'];
export const BOT_NAMES = ['Rose', 'Walt', 'June'] as const;
export const MIN_HUMANS = 2;
export const MAX_HUMANS = 4;
export const NAME_LIMIT = 16;

export type GameMode = 'bots' | 'party';

export interface NewGameChoices {
  /** Pass-and-play names in seating order, 2-4. */
  partyNames: string[];
  /** One per bot, in seating order. */
  difficulties: [BotDifficulty, BotDifficulty, BotDifficulty];
  /** false = the first difficulty applies to every bot. */
  perBot: boolean;
  /** The card picked on this screen; null = the library's default. */
  cardId: string | null;
  /** The library default when `cardId` was picked. Choosing another default in My cards overrides the pick. */
  cardDefault: string | null;
  coach: boolean;
  rules: HouseRules;
}

export type NewGameAction =
  | { type: 'name'; index: number; name: string }
  | { type: 'addPlayer' }
  | { type: 'removePlayer'; index: number }
  | { type: 'allDifficulty'; difficulty: BotDifficulty }
  | { type: 'botDifficulty'; index: number; difficulty: BotDifficulty }
  | { type: 'perBot'; value: boolean }
  | { type: 'card'; cardId: string; defaultId: string }
  | { type: 'coach'; value: boolean }
  | { type: 'rule'; patch: Partial<HouseRules> }
  | { type: 'resetRules' };

export function defaultChoices(settings: Settings): NewGameChoices {
  return {
    partyNames: ['Player 1', 'Player 2'],
    difficulties: [settings.botDifficulty, settings.botDifficulty, settings.botDifficulty],
    perBot: false,
    cardId: null,
    cardDefault: null,
    coach: settings.coach,
    rules: { ...DEFAULT_RULES },
  };
}

export function newGameReducer(state: NewGameChoices, action: NewGameAction): NewGameChoices {
  switch (action.type) {
    case 'name':
      return { ...state, partyNames: state.partyNames.map((n, i) => (i === action.index ? action.name.slice(0, NAME_LIMIT) : n)) };
    case 'addPlayer':
      return state.partyNames.length >= MAX_HUMANS
        ? state
        : { ...state, partyNames: [...state.partyNames, `Player ${state.partyNames.length + 1}`] };
    case 'removePlayer':
      return state.partyNames.length <= MIN_HUMANS
        ? state
        : { ...state, partyNames: state.partyNames.filter((_, i) => i !== action.index) };
    case 'allDifficulty':
      return { ...state, difficulties: [action.difficulty, action.difficulty, action.difficulty] };
    case 'botDifficulty': {
      const difficulties: NewGameChoices['difficulties'] = [...state.difficulties];
      if (action.index >= 0 && action.index < difficulties.length) difficulties[action.index] = action.difficulty;
      return { ...state, difficulties };
    }
    case 'perBot': {
      if (action.value) return { ...state, perBot: true };
      const [first] = state.difficulties;
      return { ...state, perBot: false, difficulties: [first, first, first] };
    }
    case 'card':
      return { ...state, cardId: action.cardId, cardDefault: action.defaultId };
    case 'coach':
      return { ...state, coach: action.value };
    case 'rule':
      return { ...state, rules: { ...state.rules, ...action.patch } };
    case 'resetRules':
      return { ...state, rules: { ...DEFAULT_RULES } };
  }
}

const isDifficulty = (v: unknown): v is BotDifficulty => (DIFFICULTIES as readonly unknown[]).includes(v);

function parseRules(stored: unknown): HouseRules {
  const rules: HouseRules = { ...DEFAULT_RULES };
  if (typeof stored !== 'object' || stored === null) return rules;
  const source = stored as Record<string, unknown>;
  const target = rules as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_RULES)) {
    if (typeof source[key] === typeof target[key]) target[key] = source[key];
  }
  if (rules.blanks !== 0 && rules.blanks !== 4) rules.blanks = DEFAULT_RULES.blanks;
  if (rules.deadHandMode !== 'auto' && rules.deadHandMode !== 'manual') rules.deadHandMode = DEFAULT_RULES.deadHandMode;
  if (rules.mahjongMode !== 'guarded' && rules.mahjongMode !== 'strict') rules.mahjongMode = DEFAULT_RULES.mahjongMode;
  return rules;
}

/** Stored choices over the defaults from settings; anything unreadable is dropped. */
export function parseChoices(stored: unknown, settings: Settings): NewGameChoices {
  const out = defaultChoices(settings);
  if (typeof stored !== 'object' || stored === null) return out;
  const s = stored as Record<string, unknown>;
  if (Array.isArray(s.partyNames)) {
    const names = s.partyNames.filter((n): n is string => typeof n === 'string').map((n) => n.slice(0, NAME_LIMIT));
    if (names.length >= MIN_HUMANS) out.partyNames = names.slice(0, MAX_HUMANS);
  }
  if (Array.isArray(s.difficulties) && s.difficulties.length === 3 && s.difficulties.every(isDifficulty)) {
    out.difficulties = s.difficulties as NewGameChoices['difficulties'];
  }
  if (typeof s.perBot === 'boolean') out.perBot = s.perBot;
  if (typeof s.cardId === 'string') out.cardId = s.cardId;
  if (typeof s.cardDefault === 'string') out.cardDefault = s.cardDefault;
  if (typeof s.coach === 'boolean') out.coach = s.coach;
  out.rules = parseRules(s.rules);
  return out;
}

/**
 * A default changed in Settings also applies to the remembered choices, or it would never be seen again.
 * null = nothing remembered, so there is nothing to update.
 */
export function applyDefaults(stored: unknown, patch: Partial<Settings>, settings: Settings): NewGameChoices | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const choices = parseChoices(stored, settings);
  if (patch.botDifficulty) {
    choices.difficulties = [patch.botDifficulty, patch.botDifficulty, patch.botDifficulty];
    choices.perBot = false;
  }
  if (patch.coach !== undefined) choices.coach = patch.coach;
  return choices;
}

const checked = new WeakMap<Card, boolean>();

/**
 * Cards a game can be played with. The library checks hands one by one; a saved game is checked as a whole card, so a
 * card that fails that test would start a game that could never be resumed.
 */
export function usableCards(cards: readonly Card[]): Card[] {
  return cards.filter((card) => {
    let ok = checked.get(card);
    if (ok === undefined) checked.set(card, (ok = validateCard(card).ok));
    return ok;
  });
}

/** The card picked here, else the library default (also after it changed or the pick was deleted), else the first. */
export function pickCard(
  cards: readonly Card[],
  choices: Pick<NewGameChoices, 'cardId' | 'cardDefault'>,
  defaultId: string,
): Card | undefined {
  const picked = choices.cardDefault === defaultId ? cards.find((c) => c.id === choices.cardId) : undefined;
  return picked ?? cards.find((c) => c.id === defaultId) ?? cards[0];
}

/** Number of bots at the table. */
export const botCount = (choices: NewGameChoices, mode: GameMode): number =>
  4 - (mode === 'bots' ? 1 : choices.partyNames.length);

/** In pass-and-play the racks are hidden while a discard is on offer, so a player needs time to remember and look. */
export const PARTY_CALL_MIN_MS = 15_000;

/**
 * How fast the game goes and how long a discard waits. Both come from Settings, for a new game and for one already
 * under way, so there is one place that says what the player wants.
 */
export function timingFor(
  players: readonly { kind: PlayerSetup['kind'] }[],
  settings: Settings,
): Pick<SessionConfig, 'speed' | 'callTimerMs'> {
  const party = players.filter((p) => p.kind !== 'bot').length > 1;
  const windowMs = CALL_WINDOW_MS[settings.botSpeed];
  const wait = party ? settings.partyCallWait : settings.callWait;
  return {
    speed: settings.botSpeed,
    callTimerMs: wait ? null : party ? Math.max(windowMs, PARTY_CALL_MIN_MS) : windowMs,
  };
}

export interface ConfigInput {
  mode: GameMode;
  choices: NewGameChoices;
  card: Card;
  settings: Settings;
  seed: string;
}

/** Humans take the first chairs (in the order named), bots the rest. */
export function buildSessionConfig({ mode, choices, card, settings, seed }: ConfigInput): SessionConfig & { seed: string } {
  const humanNames = mode === 'bots' ? [settings.playerName.trim() || 'You'] : choices.partyNames;
  const humans: PlayerSetup[] = humanNames.map((name, i) => ({ kind: 'human', name: name.trim() || `Player ${i + 1}` }));
  const bots: PlayerSetup[] = BOT_NAMES.slice(0, 4 - humans.length).map((name, i) => ({
    kind: 'bot',
    name,
    difficulty: choices.difficulties[choices.perBot ? i : 0] as BotDifficulty,
  }));
  return {
    players: [...humans, ...bots] as SessionConfig['players'],
    card,
    rules: { ...choices.rules },
    ...timingFor([...humans, ...bots], settings),
    autoDraw: true,
    seed,
  };
}
