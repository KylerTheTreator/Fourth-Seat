import { useEffect, useReducer, useState } from 'react';
import { prepareBots } from '../../bots';
import { getDefaultCardId, listCards } from '../../features/cards';
import { DEFAULT_RULES } from '../../engine';
import type { HouseRules } from '../../engine/types';
import type { GameSpeed } from '../../session/types';
import { STORAGE_KEYS, getSettings, href, loadJson, saveJson, updateSettings, useSettings } from '../../shared';
import { Avatar, Button, Icon, IconButton, ListRow } from '../../ui';
import { useConfirm } from '../components/confirm';
import { GameGoing } from '../components/GameGoing';
import type { GameGoingChoice } from '../components/GameGoing';
import { Segmented, Toggle } from '../components/controls';
import { Section, SelectField, TextField } from '../components/parts';
import { Screen } from '../components/Screen';
import { continueGame, newSeed, resumeSummary, startGame } from '../game';
import { HINTS_QUESTION } from '../hints';
import { DIFFICULTY_OPTIONS, SPEED_OPTIONS, speedHelp } from '../labels';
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
  // Not remembered: hints are asked for in each game.
  const [hints, setHints] = useState(false);
  const [ask, question] = useConfirm();
  /** The game a new deal would replace, while we ask what to do about it. */
  const [going, setGoing] = useState<string | null>(null);
  // Saved only once touched, so that untouched screens keep following the defaults in Settings.
  useEffect(() => {
    if (choices !== initial) saveJson(STORAGE_KEYS.newGame, choices);
  }, [choices, initial]);

  const cards = usableCards(listCards());
  const defaultId = getDefaultCardId();
  const card = pickCard(cards, choices, defaultId);
  const bots = botCount(choices, mode);
  // The bots' homework for the picked card, done in idle moments so their first decision does not stall the table.
  const needsBots = bots > 0;
  useEffect(() => (card && needsBots ? prepareBots(card) : undefined), [card, needsBots]);

  const deal = () => {
    if (!card) return;
    saveJson(STORAGE_KEYS.newGame, choices);
    const result = startGame(buildSessionConfig({ mode, choices, card, settings, seed: newSeed() }), hints);
    if (result.ok) replaceRoute({ name: 'table' });
    else setError(result.message);
  };

  const start = () => {
    if (!card) return setError('Add a card first.');
    const waiting = resumeSummary();
    if (waiting) setGoing(waiting.line);
    else deal();
  };

  const onChoose = (choice: GameGoingChoice) => {
    setGoing(null);
    if (choice === 'new') deal();
    if (choice !== 'continue') return;
    const result = continueGame();
    if (result.ok) replaceRoute({ name: 'table' });
    else setError(result.message);
  };

  return (
    <Screen
      title={mode === 'bots' ? 'Play vs Bots' : 'Pass & Play'}
      footer={
        <>
          {error && (
            <p className="app-error" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" block onClick={start}>
            Deal the tiles
          </Button>
        </>
      }
    >
      {mode === 'bots' ? (
        <>
          <Seats choices={choices} name={settings.playerName} />
          <div className="app-panel">
            <TextField
              label="Your name"
              value={settings.playerName}
              maxLength={NAME_LIMIT}
              autoComplete="nickname"
              onChange={(e) => updateSettings({ playerName: e.target.value })}
            />
          </div>
        </>
      ) : (
        <Players names={choices.partyNames} dispatch={dispatch} />
      )}

      {bots > 0 && <Bots choices={choices} count={bots} dispatch={dispatch} speed={settings.botSpeed} />}

      <Section title="Game">
        <div className="app-block">
          <SelectField
            label="Card"
            icon="card"
            value={card?.id ?? ''}
            onChange={(e) => dispatch({ type: 'card', cardId: e.target.value, defaultId })}
          >
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          {card && (
            <div className="app-under">
              <span>
                {card.hands.length} {card.hands.length === 1 ? 'hand' : 'hands'}{card.author ? `, by ${card.author}` : ''}
              </span>
              <a href={href({ name: 'cards' })}>Manage cards</a>
            </div>
          )}
        </div>
        <Toggle
          label="Hints"
          hint="Coach and card help, for this game"
          checked={hints}
          onChange={async (on) => {
            if (!on || (await ask(HINTS_QUESTION))) setHints(on);
          }}
        />
      </Section>

      <HouseRuleToggles rules={choices.rules} dispatch={dispatch} />
      {question}
      {going !== null && <GameGoing line={going} onChoose={onChoose} />}
    </Screen>
  );
}

type Dispatch = (action: NewGameAction) => void;

/** Who sits where, as at the table: you first, then the bots. */
function Seats({ choices, name }: { choices: NewGameChoices; name: string }) {
  return (
    <ul className="app-seats" aria-label="At the table">
      <li>
        <Avatar name={name.trim() || 'You'} chair={0} />
        <b>{name.trim() || 'You'}</b>
      </li>
      {BOT_NAMES.map((bot, index) => (
        <li key={bot}>
          <Avatar name={bot} chair={index + 1} />
          <b>{bot}</b>
          <small>{choices.difficulties[choices.perBot ? index : 0]}</small>
        </li>
      ))}
    </ul>
  );
}

function Players({ names, dispatch }: { names: string[]; dispatch: Dispatch }) {
  const bots = BOT_NAMES.slice(0, MAX_HUMANS - names.length);
  return (
    <Section title="Players" note="Turns go in this order.">
      {names.map((name, index) => (
        <div className="app-player" key={index}>
          <Avatar name={name.trim() || String(index + 1)} chair={index} />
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
            <IconButton
              icon="close"
              label={`Remove player ${index + 1}`}
              onClick={() => dispatch({ type: 'removePlayer', index })}
            />
          )}
        </div>
      ))}
      {bots.length > 0 && (
        <div className="app-player">
          <span className="app-stack">
            {bots.map((bot, index) => (
              <Avatar key={bot} name={bot} chair={names.length + index} />
            ))}
          </span>
          <span className="app-player-bots">
            {bots.join(' and ')}
            <small>{bots.length > 1 ? 'Bots in the empty seats' : 'A bot in the empty seat'}</small>
          </span>
        </div>
      )}
      {names.length < MAX_HUMANS && (
        <ListRow icon="plus" title="Add player" trailing="" onClick={() => dispatch({ type: 'addPlayer' })} />
      )}
    </Section>
  );
}

function Bots({ choices, count, dispatch, speed }: { choices: NewGameChoices; count: number; dispatch: Dispatch; speed: GameSpeed }) {
  return (
    <Section title={count === 1 ? 'Your bot' : 'Your bots'}>
      {count > 1 && (
        <Toggle
          label="Set each bot separately"
          checked={choices.perBot}
          onChange={(value) => dispatch({ type: 'perBot', value })}
        />
      )}
      {choices.perBot && count > 1 ? (
        BOT_NAMES.slice(0, count).map((name, index) => (
          <Segmented
            key={name}
            legend={
              <>
                <Avatar name={name} chair={4 - count + index} /> {name}
              </>
            }
            label={`${name}'s skill`}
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
      <Segmented
        legend="Speed"
        value={speed}
        options={SPEED_OPTIONS}
        onChange={(botSpeed) => updateSettings({ botSpeed })}
      />
      <p className="app-help">With this speed, {speedHelp(speed)}.</p>
    </Section>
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
  flag('hotWall', 'Hot wall', 'Near the end, whoever discards a winning tile not seen before pays for all three'),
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
    <details className="app-panel app-fold">
      <summary>
        <span className="ui-row-text">
          <b>House rules</b>
          <small>{changed > 0 ? `${changed} changed from standard` : 'Standard'}</small>
        </span>
        <Icon name="chevron" className="ui-row-go" />
      </summary>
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
        <div className="app-block">
          <Button block onClick={() => dispatch({ type: 'resetRules' })}>
            Back to standard rules
          </Button>
        </div>
      )}
    </details>
  );
}
