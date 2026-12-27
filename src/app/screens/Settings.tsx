import type { TileKind } from '../../core';
import {
  STORAGE_KEYS, href, loadJson, removeKey, resetSettings, saveJson, updateSettings, useSettings,
} from '../../shared';
import type { Settings as SettingsData } from '../../shared';
import { Button, ListRow, Tile, VOLUMES, changeVolume, toast } from '../../ui';
import { useConfirm } from '../components/confirm';
import { Segmented, Toggle } from '../components/controls';
import { LinkRow, Section, TextField } from '../components/parts';
import { Screen } from '../components/Screen';
import { discardGame, resumeSummary } from '../game';
import { CALL_WAIT_OPTIONS, DIFFICULTY_OPTIONS, SPEED_OPTIONS, speedHelp } from '../labels';
import { NAME_LIMIT, PARTY_CALL_MIN_MS, applyDefaults } from '../newGame';
import { isInstalled, promptInstall, usePwa } from '../pwa/register';

const THEMES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

const ANIMATIONS = [
  { value: 'normal', label: 'Full' },
  { value: 'fast', label: 'Quick' },
  { value: 'off', label: 'Off' },
] as const;

/** Change a default and carry it over to the remembered new-game choices. */
function setDefault(patch: Partial<SettingsData>, settings: SettingsData): void {
  updateSettings(patch);
  const choices = applyDefaults(loadJson(STORAGE_KEYS.newGame), patch, { ...settings, ...patch });
  if (choices) saveJson(STORAGE_KEYS.newGame, choices);
}

const PREVIEW: readonly TileKind[] = ['3B', '7C', '5D', 'RD', 'F', 'J'];

export function Settings() {
  const settings = useSettings();
  return (
    <Screen title="Settings">
      <Section title="Look">
        <div className="app-preview" aria-hidden="true">
          {PREVIEW.map((kind) => (
            <Tile key={kind} kind={kind} />
          ))}
        </div>
        <Segmented legend="Theme" value={settings.theme} options={THEMES} onChange={(theme) => updateSettings({ theme })} />
        <Toggle
          label="Large tiles"
          hint="Bigger tiles with bold numbers"
          checked={settings.largeTiles}
          onChange={(largeTiles) => updateSettings({ largeTiles })}
        />
        <Toggle
          label="Corner labels"
          hint="Small numbers and letters on tiles"
          checked={settings.tileLabels}
          onChange={(tileLabels) => updateSettings({ tileLabels })}
        />
      </Section>

      <Section title="Feel" note="On an iPhone, silent mode also mutes the game.">
        <Segmented
          legend="Animation"
          value={settings.reducedMotion ? 'off' : settings.animationSpeed}
          options={ANIMATIONS}
          onChange={(value) =>
            updateSettings(
              value === 'off' ? { reducedMotion: true } : { reducedMotion: false, animationSpeed: value },
            )
          }
        />
        <Segmented
          legend="Sound effects"
          value={settings.soundVolume}
          options={VOLUMES}
          onChange={(soundVolume) => changeVolume({ soundVolume })}
        />
        <Segmented
          legend="Music"
          value={settings.musicVolume}
          options={VOLUMES}
          onChange={(musicVolume) => changeVolume({ musicVolume })}
        />
        <Toggle
          label="Vibration"
          hint="Where the phone supports it"
          checked={settings.haptics}
          onChange={(haptics) => updateSettings({ haptics })}
        />
      </Section>

      <Section title="Game defaults" note="Speed and call time apply at once, also to a game you have already started.">
        <TextField
          label="Your name"
          value={settings.playerName}
          maxLength={NAME_LIMIT}
          autoComplete="nickname"
          onChange={(e) => updateSettings({ playerName: e.target.value })}
        />
        <Segmented
          legend="Bot skill"
          value={settings.botDifficulty}
          options={DIFFICULTY_OPTIONS}
          onChange={(botDifficulty) => setDefault({ botDifficulty }, settings)}
        />
        <Segmented
          legend="Bot speed"
          value={settings.botSpeed}
          options={SPEED_OPTIONS}
          onChange={(botSpeed) => updateSettings({ botSpeed })}
        />
        <ul className="app-help">
          {SPEED_OPTIONS.map(({ value, label }) => (
            <li key={value} className={value === settings.botSpeed ? 'is-on' : undefined}>
              <b>{label}:</b> {speedHelp(value)}
            </li>
          ))}
        </ul>
        <Segmented
          legend="Time to call a discard"
          value={settings.callWait ? 'wait' : 'timed'}
          options={CALL_WAIT_OPTIONS}
          onChange={(value) => updateSettings({ callWait: value === 'wait' })}
        />
        <p className="app-help">
          {settings.callWait
            ? 'No countdown: the game waits until you tap Pass or Call.'
            : 'A countdown, as long as the speed says. If it runs out, you have passed.'}
        </p>
        <Segmented
          legend="Time to call in Pass & Play"
          value={settings.partyCallWait ? 'wait' : 'timed'}
          options={CALL_WAIT_OPTIONS}
          onChange={(value) => updateSettings({ partyCallWait: value === 'wait' })}
        />
        <p className="app-help">
          {settings.partyCallWait
            ? 'No countdown: the table waits until someone answers.'
            : `A countdown of at least ${PARTY_CALL_MIN_MS / 1000} seconds, since others are waiting.`}
        </p>
      </Section>

      <InstallHelp />
      <Data />

      <p className="app-about">
        <b>Fourth Seat</b>
        American Mahjong, version {__APP_VERSION__}. Plays offline. Not affiliated with the National Mah Jongg League.
      </p>
    </Screen>
  );
}

function InstallHelp() {
  const { canInstall } = usePwa();
  if (isInstalled()) return null;
  return (
    <Section title="Install the app">
      {canInstall ? (
        <div className="app-block">
          <Button variant="primary" block onClick={() => void promptInstall()}>
            Install on this device
          </Button>
        </div>
      ) : (
        <>
          <ListRow
            icon="share"
            title="iPhone or iPad"
            hint={
              <>
                In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Install first, then add
                cards: the Home Screen app does not share cards or saved games with Safari.
              </>
            }
          />
          <ListRow
            icon="plus"
            title="Android"
            hint={
              <>
                In the browser menu, tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.
              </>
            }
          />
        </>
      )}
    </Section>
  );
}

function Data() {
  const [ask, question] = useConfirm();
  const confirmThen = async (title: string, yes: string, action: () => void, done: string) => {
    if (!(await ask({ title, yes, no: 'Keep it', danger: true }))) return;
    action();
    toast(done);
  };
  return (
    <Section title="Your data" note="Everything is stored on this device only. In Safari, unused data can be deleted after a week: add the app to your Home Screen, or save your cards as files.">
      <LinkRow icon="list" title="Stats and history" href={href({ name: 'stats' })} />
      <ListRow
        icon="trash"
        title="Delete game in progress"
        onClick={() => {
          if (!resumeSummary()) return toast('There is no game in progress.');
          void confirmThen('Delete the game in progress?', 'Delete', discardGame, 'Game deleted.');
        }}
      />
      <ListRow
        icon="trash"
        title="Clear stats"
        onClick={() =>
          void confirmThen('Clear all stats and history?', 'Clear', () => removeKey(STORAGE_KEYS.stats), 'Stats cleared.')
        }
      />
      <ListRow
        icon="alert"
        danger
        title="Erase everything"
        hint="Settings, stats, saved game and cards you made"
        onClick={async () => {
          if (!(await ask(ERASE))) return;
          discardGame();
          Object.values(STORAGE_KEYS).forEach(removeKey);
          resetSettings();
          // Other parts of the app cache what they loaded.
          location.reload();
        }}
      />
      {question}
    </Section>
  );
}

const ERASE = {
  title: 'Erase everything?',
  text: 'This includes cards you made. It cannot be undone.',
  yes: 'Erase',
  no: 'Keep it all',
  danger: true,
};
