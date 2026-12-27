import { describe, expect, it } from 'vitest';
import { EXAMPLE_CARD } from '../card/fixtures';
import { DEFAULT_RULES } from '../engine';
import { DEFAULT_SETTINGS } from '../shared';
import { applyDefaults, botCount, buildSessionConfig, defaultChoices, newGameReducer, parseChoices, pickCard, usableCards } from './newGame';
import type { NewGameAction, NewGameChoices } from './newGame';

const start = defaultChoices(DEFAULT_SETTINGS);
const run = (...actions: NewGameAction[]): NewGameChoices => actions.reduce(newGameReducer, start);

describe('newGameReducer', () => {
  it('keeps pass-and-play between 2 and 4 people', () => {
    expect(run({ type: 'removePlayer', index: 0 }).partyNames).toHaveLength(2);
    const four = run({ type: 'addPlayer' }, { type: 'addPlayer' }, { type: 'addPlayer' });
    expect(four.partyNames).toEqual(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
    expect(newGameReducer(four, { type: 'removePlayer', index: 1 }).partyNames).toEqual(['Player 1', 'Player 3', 'Player 4']);
  });
  it('sets difficulty for all bots or one', () => {
    const mixed = run({ type: 'perBot', value: true }, { type: 'botDifficulty', index: 2, difficulty: 'expert' });
    expect(mixed.difficulties).toEqual(['beginner', 'beginner', 'expert']);
    expect(newGameReducer(mixed, { type: 'perBot', value: false }).difficulties).toEqual(Array(3).fill('beginner'));
    expect(run({ type: 'allDifficulty', difficulty: 'intermediate' }).difficulties).toEqual(Array(3).fill('intermediate'));
  });
  it('patches and resets house rules', () => {
    const changed = run({ type: 'rule', patch: { blanks: 4, hotWall: true } });
    expect(changed.rules).toEqual({ ...DEFAULT_RULES, blanks: 4, hotWall: true });
    expect(newGameReducer(changed, { type: 'resetRules' }).rules).toEqual(DEFAULT_RULES);
  });
});

describe('parseChoices', () => {
  it('gives a new player beginners, and afterwards whatever was chosen last', () => {
    expect(parseChoices(null, DEFAULT_SETTINGS).difficulties).toEqual(Array(3).fill('beginner'));
    const chosen = run({ type: 'allDifficulty', difficulty: 'expert' });
    expect(parseChoices(JSON.parse(JSON.stringify(chosen)), DEFAULT_SETTINGS).difficulties).toEqual(Array(3).fill('expert'));
  });
  it('returns defaults from settings for junk', () => {
    const settings = { ...DEFAULT_SETTINGS, botDifficulty: 'expert' as const, coach: false };
    for (const junk of [null, 3, 'x']) expect(parseChoices(junk, settings)).toEqual(defaultChoices(settings));
  });
  it('keeps good fields and drops bad ones', () => {
    const parsed = parseChoices(
      {
        partyNames: ['Ann', 4, 'Bo'],
        difficulties: ['expert', 'silly', 'expert'],
        speed: 'instant', // from when this screen kept its own speed; Settings has it now
        cardId: 'user:1',
        coach: false,
        rules: { blanks: 7, mahjongMode: 'strict', hotWall: 'yes' },
      },
      DEFAULT_SETTINGS,
    );
    expect(parsed).toEqual({
      ...start,
      partyNames: ['Ann', 'Bo'],
      cardId: 'user:1',
      coach: false,
      rules: { ...DEFAULT_RULES, mahjongMode: 'strict' },
    });
  });
});

describe('buildSessionConfig', () => {
  const input = { card: EXAMPLE_CARD, settings: DEFAULT_SETTINGS, seed: 's' };
  it('seats one human and three bots', () => {
    const config = buildSessionConfig({ ...input, mode: 'bots', choices: start });
    expect(config.players.map((p) => p.kind)).toEqual(['human', 'bot', 'bot', 'bot']);
    expect(config.players[0].name).toBe('You');
    expect(config).toMatchObject({ speed: 'normal', callTimerMs: null, autoDraw: true, seed: 's' });
    expect(botCount(start, 'bots')).toBe(3);
  });
  it.each([
    ['fast', 6000, 15_000],
    ['normal', 10_000, 15_000],
    ['slow', 20_000, 20_000],
    ['instant', 6000, 15_000],
  ] as const)('at %s speed gives %i ms to call alone and %i ms in pass-and-play', (botSpeed, solo, party) => {
    const settings = { ...DEFAULT_SETTINGS, botSpeed, callWait: false };
    const built = (mode: 'bots' | 'party') => buildSessionConfig({ ...input, settings, mode, choices: start });
    expect(built('bots')).toMatchObject({ speed: botSpeed, callTimerMs: solo });
    expect(built('party')).toMatchObject({ speed: botSpeed, callTimerMs: party });
  });
  it('waits for a lone player by default, but not in pass-and-play unless asked', () => {
    const call = (mode: 'bots' | 'party', patch = {}) =>
      buildSessionConfig({ ...input, settings: { ...DEFAULT_SETTINGS, ...patch }, mode, choices: start }).callTimerMs;
    expect([call('bots'), call('party'), call('party', { partyCallWait: true })]).toEqual([null, 15_000, null]);
  });
  it('seats named humans first, then bots with their own difficulty', () => {
    const choices = run(
      { type: 'name', index: 0, name: 'Ann' },
      { type: 'name', index: 1, name: '  ' },
      { type: 'perBot', value: true },
      { type: 'botDifficulty', index: 1, difficulty: 'expert' },
    );
    const config = buildSessionConfig({ ...input, mode: 'party', choices });
    expect(config.players.map((p) => p.name)).toEqual(['Ann', 'Player 2', 'Rose', 'Walt']);
    expect(config.players[3]).toMatchObject({ kind: 'bot', difficulty: 'expert' });
    expect(botCount(choices, 'party')).toBe(2);
  });
});

describe('applyDefaults', () => {
  it('updates remembered choices only when there are some', () => {
    expect(applyDefaults(null, { coach: false }, DEFAULT_SETTINGS)).toBeNull();
    const stored = run({ type: 'perBot', value: true }, { type: 'card', cardId: 'user:1', defaultId: 'bundled:x' });
    expect(applyDefaults(stored, { botDifficulty: 'expert', coach: false }, DEFAULT_SETTINGS)).toEqual({
      ...stored,
      perBot: false,
      difficulties: ['expert', 'expert', 'expert'],
      coach: false,
    });
  });
});

describe('pickCard', () => {
  const a = { ...EXAMPLE_CARD, id: 'user:a' };
  const b = { ...EXAMPLE_CARD, id: 'user:b' };
  const c = { ...EXAMPLE_CARD, id: 'user:c' };
  const cards = [a, b, c];
  it('preselects the library default', () => {
    expect(pickCard(cards, start, b.id)).toBe(b);
    expect(pickCard(cards, start, 'user:gone')).toBe(a);
    expect(pickCard([], start, b.id)).toBeUndefined();
  });
  it('keeps a pick until another default is chosen in the library', () => {
    const choices = run({ type: 'card', cardId: c.id, defaultId: b.id });
    expect(pickCard(cards, choices, b.id)).toBe(c);
    expect(pickCard(cards, choices, a.id)).toBe(a);
    expect(pickCard([a, b], choices, b.id)).toBe(b);
  });
  it('leaves out cards a saved game would refuse', () => {
    expect(usableCards([EXAMPLE_CARD, { ...a, hands: [] }])).toEqual([EXAMPLE_CARD]);
  });
});
