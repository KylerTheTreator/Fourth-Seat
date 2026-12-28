/**
 * Dev gallery, served by `npm run dev` at /design/gallery.html. Without parameters: an index of every state.
 *   ?state=turn        one fixture        ?state=kit    the UI kit
 *   ?state=live        a real session (&people=2, &time=fast|slow|none, &seed=x, &house for every house rule)
 *   &theme=dark &legible &labels=off &motion=off &coach[=long] &open=menu|settings|rules|log|card|swap (opens that sheet)
 *   &hints: hints already agreed to (as &coach does); without either, the first one asks, with a stand-in for the app's question
 */
import { StrictMode, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme.css';
import './gallery.css';
import type { TableSnapshot } from '../../session/types';
import { updateSettings } from '../../shared';
import { HintsContext } from '../hintsContract';
import { ConfirmDialog } from '../kit';
import { TableScreen } from '../TableScreen';
import { FIXTURES, FIXTURE_NAMES, recapEvents } from './fixtures';
import type { FixtureName } from './fixtures';
import { KitPage } from './KitPage';
import { createLiveClient } from './live';
import { createMockClient } from './mockClient';

const params = new URLSearchParams(location.search);
const root = document.documentElement;
root.dataset.theme = params.get('theme') === 'dark' ? 'dark' : 'light';
if (params.has('legible')) root.dataset.legible = 'on';
if (params.has('motion')) root.dataset.motion = 'off';
updateSettings({ tileLabels: params.get('labels') !== 'off', largeTiles: params.has('legible'), soundVolume: params.has('sound') ? 'normal' : 'off' });

/** Stand-in for the coach: points at one tile. */
function DemoCoach({ snapshot, onSuggest }: { snapshot: TableSnapshot; onSuggest: (tiles: number[]) => void }) {
  const tile = snapshot.view?.rack[0];
  useEffect(() => {
    onSuggest(tile === undefined ? [] : [tile]);
  }, [tile, onSuggest]);
  return (
    <div>
      <b>Throw the outlined tile.</b> It helps none of your five closest hands.
      {params.get('coach') === 'long' && (
        <p style={{ margin: '8px 0 0' }}>
          Your closest hands are three tiles away and use pairs of even numbers. This tile fits none of them, nobody has shown a
          group of it, and two are already on the table, so it is safe as well. Keep the Flowers: most of those hands need two.
        </p>
      )}
    </div>
  );
}

function openSheetFromUrl(): void {
  const label = params.get('open');
  if (!label) return;
  // Uses the real buttons, so the screenshots show what a player gets.
  requestAnimationFrame(() => {
    if (label === 'discards') document.querySelector<HTMLElement>('.tbl-pool-open')?.click();
    else if (label.startsWith('seat')) document.querySelector<HTMLElement>(`[data-anchor="${label}"]`)?.click();
    else if (label === 'card' || label === 'swap') {
      [...document.querySelectorAll<HTMLElement>('.tbl-tool')].find((b) => /card|joker|swap/i.test(b.textContent ?? '') && (label === 'card') === /card/i.test(b.textContent ?? ''))?.click();
    } else {
      document.querySelector<HTMLElement>('[aria-label="Menu"]')?.click();
      const row = { settings: 'Settings', rules: 'Rules', log: 'What happened' }[label];
      if (row) requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>('.ui-row')].find((b) => b.textContent?.includes(row))?.click());
    }
  });
}

/** Stand-in for the app's side of the hints contract. */
function DemoHints({ children }: { children: ReactNode }) {
  const agreed = params.has('hints') || params.has('coach');
  const [allowed, setAllowed] = useState(agreed);
  const [cardMarks, setCardMarks] = useState(agreed);
  const [answer, setAnswer] = useState<((yes: boolean) => void) | null>(null);
  const reply = (yes: boolean) => {
    if (yes) setAllowed(true);
    answer?.(yes);
    setAnswer(null);
  };
  const request = () => (allowed ? Promise.resolve(true) : new Promise<boolean>((resolve) => setAnswer(() => resolve)));
  return (
    <HintsContext.Provider value={{ allowed, request, cardMarks: allowed && cardMarks, setCardMarks }}>
      {children}
      <ConfirmDialog open={answer !== null} title="Turn on hints?" confirmLabel="Turn on" onConfirm={() => reply(true)} onCancel={() => reply(false)}>
        <p>Gallery stand-in for the app's question.</p>
      </ConfirmDialog>
    </HintsContext.Provider>
  );
}

function Demo({ state }: { state: FixtureName | 'live' }) {
  const [client] = useState(() =>
    state === 'live'
      ? createLiveClient({
          people: Number(params.get('people') ?? 1),
          time: (params.get('time') as 'fast' | null) ?? 'normal',
          seed: params.get('seed') ?? 'gallery',
          rules: params.has('house') ? { blanks: 4, hotWall: true, atomic: true, mahjongMode: 'strict', deadHandMode: 'manual' } : undefined,
        })
      : createMockClient(FIXTURES[state]()),
  );
  useEffect(() => {
    if ('start' in client) client.start();
    else if (state === 'private-turn') client.push(client.getSnapshot(), recapEvents(client.getSnapshot()), true);
    else if (params.has('log')) client.push(client.getSnapshot(), recapEvents(client.getSnapshot()));
    setTimeout(openSheetFromUrl, 50);
  }, [client, state]);
  Object.assign(window, { client });
  return (
    <DemoHints>
      <TableScreen
        client={client}
        onExit={() => (location.search = '')}
        coachOn={params.has('coach')}
        renderCoach={params.has('coach') ? (snapshot, onSuggest) => <DemoCoach snapshot={snapshot} onSuggest={onSuggest} /> : undefined}
      />
    </DemoHints>
  );
}

function Index() {
  const names = ['live', 'live&people=2', 'live&people=4', 'kit', ...FIXTURE_NAMES];
  return (
    <main className="gal-index">
      <h1>Gallery</h1>
      <ul>
        {names.map((name) => (
          <li key={name}>
            <a href={`?state=${name}`}>{name.replace('&people=', ', people: ')}</a> <a href={`?state=${name}&theme=dark`}>dark</a>
          </li>
        ))}
      </ul>
    </main>
  );
}

const state = params.get('state');
const page =
  state === 'kit' ? <KitPage /> : state === 'live' || (state && state in FIXTURES) ? <Demo state={state as FixtureName | 'live'} /> : <Index />;
createRoot(document.getElementById('root')!).render(state === 'live' ? page : <StrictMode>{page}</StrictMode>);
