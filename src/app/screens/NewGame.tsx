import { useEffect, useReducer, useState } from 'react';
import { getDefaultCardId, listCards } from '../../features/cards';
import { DEFAULT_RULES } from '../../engine';
import type { HouseRules } from '../../engine/types';
import { STORAGE_KEYS, getSettings, href, loadJson, saveJson, updateSettings, useSettings } from '../../shared';
import { Segmented, Toggle } from '../components/controls';
import { Screen } from '../components/Screen';
import { newSeed, resumeSummary, startGame } from '../game';
import { DIFFICULTY_OPTIONS, SPEED_OPTIONS } from '../labels';
import {
  BOT_NAMES, MAX_HUMANS, MIN_HUMANS, NAME_LIMIT, botCount, buildSessionConfig, newGameReducer, parseChoices, pickCard,
  usableCards,
} from '../newGame';
import type { GameMode, NewGameAction, NewGameChoices } from '../newGame';
import { replaceRoute } from '../router';

export function NewGame({ mode }: { mode: GameMode }) {
  const settings = useSettings();
  const [initial] = useState(() => parseChoices(loadJson(STORAGE_KEYS.newGame), getSettings()));
  const [choices, dispatch] = useReducer(newGameReducer, initial);
  const [error, setError] = useState('');
  // Saved only once touched, so that untouched screens keep following the defaults in Settings.
  useEffect(() => {
    if (choices !== initial) saveJson(STORAGE_KEYS.newGame, choices);
  }, [choices, initial]);

  const cards = usableCards(listCards());
  const defaultId = getDefaultCardId();
  const card = pickCard(cards, choices, defaultId);
  const bots = botCount(choices, mode);

  const start = () => {
    if (!card) return setError('Add a card first.');
    if (resumeSummary() && !window.confirm('Start a new game? The game in progress will be lost.')) return;
    saveJson(STORAGE_KEYS.newGame, choices);
    const result = startGame(buildSessionConfig({ mode, choices, card, settings, seed: newSeed() }), choices.coach);
    if (result.ok) replaceRoute({ name: 'table' });
    else setError(result.message);
  };

  return (
    <Screen title={mode === 'bots' ? 'Play vs Bots' : 'Pass & Play'}>
      {mode === 'bots' ? (
        <label className="app-field">
          <span>Your name</span>
          <input
            className="app-input"
            value={settings.playerName}
            maxLength={NAME_LIMIT}
            autoComplete="nickname"
            onChange={(e) => updateSettings({ playerName: e.target.value })}
          />
        </label>
      ) : (
        <Players names={choices.partyNames} dispatch={dispatch} />
      )}

      {bots > 0 && <Bots choices={choices} count={bots} dispatch={dispatch} />}

      <div className="app-field">
        <label className="app-field">
          <span>Card</span>
          <select
            className="app-input"
            value={card?.id ?? ''}
            onChange={(e) => dispatch({ type: 'card', cardId: e.target.value, defaultId })}
          >
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {card && (
          <p className="app-muted">
            {card.hands.length} hands{card.author ? ` · by ${card.author}` : ''} ·{' '}
            <a href={href({ name: 'cards' })}>Manage cards</a>
          </p>
        )}
      </div>

      <Toggle
        label="Coach"
        hint="Hints on which hands you are close to"
        checked={choices.coach}
        onChange={(value) => dispatch({ type: 'coach', value })}
      />

      <HouseRuleToggles rules={choices.rules} dispatch={dispatch} />

      <div className="app-footer">
        {error && (
          <p className="app-error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="app-btn app-btn-primary" onClick={start}>
          Deal the tiles
        </button>
      </div>
    </Screen>
  );
}

type Dispatch = (action: NewGameAction) => void;

function Players({ names, dispatch }: { names: string[]; dispatch: Dispatch }) {
  return (
    <fieldset className="app-card">
      <legend className="app-sr">Players</legend>
      <h2 aria-hidden="true">Players</h2>
      {names.map((name, index) => (
        <div className="app-row" key={index}>
          <input
            className="app-input"
            aria-label={`Player ${index + 1} name`}
            placeholder={`Player ${index + 1}`}
            value={name}
            maxLength={NAME_LIMIT}
            autoComplete="off"
            onFocus={(e) => e.target.select()}
            onChange={(e) => dispatch({ type: 'name', index, name: e.target.value })}
          />
          {names.length > MIN_HUMANS && (
            <button
              type="button"
              className="app-btn"
              aria-label={`Remove player ${index + 1}`}
              onClick={() => dispatch({ type: 'removePlayer', index })}
            >
              ×
            </button>
          )}
        </div>
      ))}
      {names.length < MAX_HUMANS && (
        <button type="button" className="app-btn" onClick={() => dispatch({ type: 'addPlayer' })}>
          Add player
        </button>
      )}
      <p className="app-muted">Turns go in this order. Bots take any empty seats.</p>
    </fieldset>
  );
}

function Bots({ choices, count, dispatch }: { choices: NewGameChoices; count: number; dispatch: Dispatch }) {
  return (
    <section className="app-card" aria-label="Bots">
      <h2>
        {count === 1 ? '1 bot' : `${count} bots`}
      </h2>
      {choices.perBot && count > 1 ? (
        BOT_NAMES.slice(0, count).map((name, index) => (
          <Segmented
            key={name}
            legend={`${name}'s skill`}
            value={choices.difficulties[index]!}
            options={DIFFICULTY_OPTIONS}
            onChange={(difficulty) => dispatch({ type: 'botDifficulty', index, difficulty })}
          />
        ))
      ) : (
        <Segmented
          legend="Skill"
          value={choices.difficulties[0]}
          options={DIFFICULTY_OPTIONS}
          onChange={(difficulty) => dispatch({ type: 'allDifficulty', difficulty })}
        />
      )}
      {count > 1 && (
        <Toggle
          label="Set each bot separately"
          checked={choices.perBot}
          onChange={(value) => dispatch({ type: 'perBot', value })}
        />
      )}
      <Segmented
        legend="Speed"
        value={choices.speed}
        options={SPEED_OPTIONS}
        onChange={(speed) => dispatch({ type: 'speed', speed })}
      />
    </section>
  );
}

interface RuleRow {
  label: string;
  hint: string;
  checked: (rules: HouseRules) => boolean;
  patch: (on: boolean) => Partial<HouseRules>;
}

const flag = (
  key: 'secondCharleston' | 'blindPass' | 'courtesyPass' | 'hotWall' | 'atomic' | 'dealerStaysOnWallGame' | 'deadHandJokersExchangeable',
  label: string,
  hint: string,
): RuleRow => ({ label, hint, checked: (r) => r[key], patch: (on) => ({ [key]: on }) });

const RULE_ROWS: RuleRow[] = [
  flag('secondCharleston', 'Second Charleston', 'Optional; any one player can stop it'),
  flag('blindPass', 'Blind pass', 'Pass incoming tiles on unseen'),
  flag('courtesyPass', 'Courtesy pass', 'Swap up to 3 tiles across'),
  flag('hotWall', 'Hot wall', 'Late winning discards pay for everyone'),
  {
    label: 'Blank tiles',
    hint: '4 blanks that can retrieve a discard',
    checked: (r) => r.blanks === 4,
    patch: (on) => ({ blanks: on ? 4 : 0 }),
  },
  flag('atomic', 'Seven pairs', 'Any seven pairs also wins'),
  {
    label: 'Strict Mahjong',
    hint: 'A wrong Mahjong call kills your hand',
    checked: (r) => r.mahjongMode === 'strict',
    patch: (on) => ({ mahjongMode: on ? 'strict' : 'guarded' }),
  },
  {
    label: 'Call dead hands yourself',
    hint: 'Dead hands are not marked automatically',
    checked: (r) => r.deadHandMode === 'manual',
    patch: (on) => ({ deadHandMode: on ? 'manual' : 'auto' }),
  },
  flag('deadHandJokersExchangeable', 'Dead-hand jokers', 'Can still be exchanged'),
  flag('dealerStaysOnWallGame', 'East stays after a wall game', 'Same dealer deals again'),
];

function HouseRuleToggles({ rules, dispatch }: { rules: HouseRules; dispatch: Dispatch }) {
  const changed = RULE_ROWS.filter((row) => row.checked(rules) !== row.checked(DEFAULT_RULES)).length;
  return (
    <details className="app-card">
      <summary>House rules {changed > 0 ? `(${changed} changed)` : '(standard)'}</summary>
      {RULE_ROWS.map((row) => (
        <Toggle
          key={row.label}
          label={row.label}
          hint={row.hint}
          checked={row.checked(rules)}
          onChange={(on) => dispatch({ type: 'rule', patch: row.patch(on) })}
        />
      ))}
      {changed > 0 && (
        <button type="button" className="app-btn" onClick={() => dispatch({ type: 'resetRules' })}>
          Back to standard rules
        </button>
      )}
    </details>
  );
}
