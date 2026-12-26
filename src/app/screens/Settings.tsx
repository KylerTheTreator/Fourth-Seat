import { useState } from 'react';
import {
  STORAGE_KEYS, href, loadJson, removeKey, resetSettings, saveJson, updateSettings, useSettings,
} from '../../shared';
import type { Settings as SettingsData } from '../../shared';
import { Segmented, Toggle } from '../components/controls';
import { Screen } from '../components/Screen';
import { discardGame, resumeSummary, setCoach } from '../game';
import { CALL_TIMER_OPTIONS, DIFFICULTY_OPTIONS, SPEED_OPTIONS } from '../labels';
import { NAME_LIMIT, applyDefaults } from '../newGame';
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
  if (patch.coach !== undefined) setCoach(patch.coach);
  const choices = applyDefaults(loadJson(STORAGE_KEYS.newGame), patch, { ...settings, ...patch });
  if (choices) saveJson(STORAGE_KEYS.newGame, choices);
}

export function Settings() {
  const settings = useSettings();
  return (
    <Screen title="Settings">
      <section className="app-card">
        <h2>Look</h2>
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
      </section>

      <section className="app-card">
        <h2>Feel</h2>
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
        <Toggle label="Sound" checked={settings.sound} onChange={(sound) => updateSettings({ sound })} />
        <Toggle
          label="Vibration"
          hint="Where the phone supports it"
          checked={settings.haptics}
          onChange={(haptics) => updateSettings({ haptics })}
        />
      </section>

      <section className="app-card">
        <h2>Game defaults</h2>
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
          onChange={(botSpeed) => setDefault({ botSpeed }, settings)}
        />
        <Segmented
          legend="Time to call a discard"
          value={settings.callTimerMs}
          options={CALL_TIMER_OPTIONS}
          onChange={(callTimerMs) => updateSettings({ callTimerMs })}
        />
        <Toggle
          label="Coach"
          hint="Offer hints during games"
          checked={settings.coach}
          onChange={(coach) => setDefault({ coach }, settings)}
        />
        <p className="app-muted">Call time applies from the next new game.</p>
      </section>

      <InstallHelp />
      <Data />

      <p className="app-muted">
        Fourth Seat, American Mahjong, version {__APP_VERSION__}. Plays offline. Not affiliated with the National Mah Jongg League.
      </p>
    </Screen>
  );
}

function InstallHelp() {
  const { canInstall } = usePwa();
  if (isInstalled()) return null;
  return (
    <section className="app-card">
      <h2>Install the app</h2>
      {canInstall ? (
        <button type="button" className="app-btn app-btn-primary" onClick={() => void promptInstall()}>
          Install on this device
        </button>
      ) : (
        <p>
          iPhone or iPad: in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Android: in the
          browser menu, tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.
        </p>
      )}
    </section>
  );
}

function Data() {
  const [message, setMessage] = useState('');
  const confirmThen = (question: string, action: () => void, done: string) => {
    if (!window.confirm(question)) return;
    action();
    setMessage(done);
  };
  return (
    <section className="app-card">
      <h2>Your data</h2>
      <p className="app-muted">Everything is stored on this device only.</p>
      <a className="app-btn" href={href({ name: 'stats' })}>
        See stats and history
      </a>
      <button
        type="button"
        className="app-btn"
        onClick={() => {
          if (!resumeSummary()) return setMessage('There is no game in progress.');
          confirmThen('Delete the game in progress?', discardGame, 'Game deleted.');
        }}
      >
        Delete game in progress
      </button>
      <button
        type="button"
        className="app-btn"
        onClick={() => confirmThen('Clear all stats and history?', () => removeKey(STORAGE_KEYS.stats), 'Stats cleared.')}
      >
        Clear stats
      </button>
      <button
        type="button"
        className="app-btn app-btn-danger"
        onClick={() => {
          if (!window.confirm('Erase everything, including cards you made? This cannot be undone.')) return;
          discardGame();
          Object.values(STORAGE_KEYS).forEach(removeKey);
          resetSettings();
          // Other parts of the app cache what they loaded.
          location.reload();
        }}
      >
        Erase everything
      </button>
      <p role="status" className="app-muted">
        {message}
      </p>
    </section>
  );
}
