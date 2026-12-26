import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession, loadSavedSession, restoreSession } from './index';
import type { GameSession, TableSnapshot, TableUpdate } from './index';
import { bots, fallbackAction } from './testing/fakeBots';
import { resetScript, script } from './testing/fakeEngine';
import { PARTY, advance, config, human, play, useMemoryStorage } from './testing/helpers';

vi.mock('../engine', () => import('./testing/fakeEngine'));
vi.mock('../bots', () => import('./testing/fakeBots'));

let session: GameSession;
let snapshots: TableSnapshot[];
let updates: TableUpdate[];
/** What the table screen does when it is closed. */
let leaveTable: () => void;

function open(patch = {}) {
  session = createSession(config({ players: PARTY, ...patch }));
  snapshots = [];
  updates = [];
  session.subscribe(() => snapshots.push(session.getSnapshot()));
  leaveTable = session.onUpdate((u) => updates.push(u));
  session.start();
}
const now = () => session.getSnapshot();

/** What may be on a handoff or public screen: nothing that names a tile in a rack. */
function expectNoRack(snapshot: TableSnapshot) {
  expect(snapshot.view).toBeNull();
  expect(snapshot.viewer).toBeNull();
  if (snapshot.table.phase.type !== 'gameOver') expect(JSON.stringify(snapshot)).not.toContain('"rack":');
  const { phase } = snapshot.table;
  if ('mine' in phase) expect(phase.mine).toBeNull();
  if (phase.type === 'turn') expect(phase.drawn).toBeNull();
}

/** Events shown without a rack on screen carry no private tiles. */
function expectPublic(update: TableUpdate) {
  if (update.seat !== null) return;
  for (const e of update.events) {
    if (e.type === 'dealt') expect(e.racks).toEqual([null, null, null, null]);
    if (e.type === 'drew') expect(e.tile).toBeNull();
    if (e.type === 'charlestonPassed') expect([...e.sent, ...e.received].filter(Boolean)).toEqual([]);
  }
}

async function takePhone(player: number) {
  expect(now().handoff?.player).toBe(player);
  expectNoRack(now());
  session.confirmHandoff();
  expect(now().viewer).toBe(player);
  expect(now().perspective).toBe(player);
}

/** Both humans pass and offer a courtesy, leaving Ann (East) to discard. */
async function toFirstTurn() {
  for (const player of [0, 1, 0, 1]) {
    await takePhone(player);
    await play(session);
    await advance(2000);
  }
  await takePhone(0);
  expect(now().view?.phase.type).toBe('turn');
}

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
  resetScript();
  bots.choose = (ctx) => fallbackAction(ctx.view);
});
afterEach(() => {
  session.dispose();
  for (const snapshot of snapshots) if (snapshot.view === null) expectNoRack(snapshot);
  updates.forEach(expectPublic);
  vi.useRealTimers();
});

describe('handoff', () => {
  it('starts on a cover screen and reveals one rack at a time', async () => {
    open();
    expect(now().handoff).toEqual({ player: 0, reason: 'charleston' });
    expectNoRack(now());
    await takePhone(0);
    expect(updates.at(-1)).toMatchObject({ recap: true, seat: 0 });
    await play(session);
    expect(now().handoff).toEqual({ player: 1, reason: 'charleston' });
    expectNoRack(now());
  });

  it('will not take an action without a rack on screen', async () => {
    open();
    expect(await session.submit({ type: 'courtesy', seat: 0, tiles: [] })).toMatchObject({ ok: false });
  });

  it('recaps what happened since the player last looked', async () => {
    open();
    await toFirstTurn();
    const recap = updates.filter((u) => u.recap && u.seat === 0).at(-1)!;
    const types = recap.events.map((e) => e.type);
    expect(types).toContain('submitted');
    expect(types).not.toContain('dealt');
    for (const e of recap.events) if (e.type === 'courtesyPassed') expect(e.sent[1]).toBeNull();
  });

  it('covers the rack on "done", without doing anything', async () => {
    open();
    await takePhone(0);
    session.hideRack();
    expectNoRack(now());
    await takePhone(0);
    expect(now().view?.phase.type).toBe('charleston');
  });

  // The table pauses while its menu is open, over whichever screen is up.
  it('leaves the screen as it is on pause, and never leaves a cover screen stuck', async () => {
    open();
    session.setPaused(true);
    expect(now().handoff?.player).toBe(0);
    await takePhone(0);
    session.setPaused(false);
    session.setPaused(true);
    expect(now().viewer).toBe(0);
    session.setPaused(false);
    expect(now().viewer).toBe(0);
  });

  it('covers the rack when the app goes to the background', async () => {
    let listener = () => {};
    const doc = {
      visibilityState: 'visible',
      addEventListener: (_: string, l: () => void) => (listener = l),
      removeEventListener: () => {},
    };
    vi.stubGlobal('document', doc);
    open();
    await takePhone(0);
    doc.visibilityState = 'hidden';
    listener();
    expectNoRack(now());
    vi.unstubAllGlobals();
    useMemoryStorage();
  });
});

describe('claim prompt', () => {
  async function discard(patch = {}) {
    open(patch);
    await toFirstTurn();
    await play(session);
    expect(now().table.phase.type).toBe('callWindow');
  }

  it('offers every other human a button, whether or not they can use the tile', async () => {
    script.eligible = () => [1];
    open({ players: [human('Ann'), human('Bea'), human('Cal'), human('Dee')] });
    for (const player of [0, 1, 2, 3, 0, 1, 2, 3]) {
      await takePhone(player);
      await play(session);
      await advance(2000);
    }
    await takePhone(0);
    await play(session);
    expect(now().claimPrompt).toEqual({ players: [1, 2, 3] });
  });

  it('runs the countdown on the public screen even when nobody can use the tile', async () => {
    await discard();
    expect(now().claimPrompt).toEqual({ players: [1] });
    expect(now().timer?.durationMs).toBe(5000);
    expectNoRack(now());
    await advance(4999);
    expect(now().table.phase.type).toBe('callWindow');
    await advance(50);
    expect(now().table.phase.type).not.toBe('callWindow');
  });

  it('pauses for a player who wants the tile and passes for them on "never mind"', async () => {
    script.eligible = () => [1];
    await discard();
    await advance(2000);
    session.requestClaim(1);
    expect(now().handoff).toEqual({ player: 1, reason: 'claim' });
    expect(now().claimPrompt).toBeNull();
    expect(now().timer).toBeNull();
    await advance(60_000);
    await takePhone(1);
    expect(now().view?.legal[0]?.type).toBe('claim');
    session.hideRack();
    await advance(2000);
    expect(now().table.phase.type).not.toBe('callWindow');
  });

  it('keeps the tap off the record if taken back on the cover screen', async () => {
    script.eligible = () => [1];
    await discard();
    await advance(2000);
    session.requestClaim(1);
    session.hideRack();
    expect(now().claimPrompt).toEqual({ players: [1] });
    expect(now().timer!.endsAt - Date.now()).toBe(3000);
  });

  it('lets someone who cannot use the tile back out harmlessly', async () => {
    await discard();
    session.requestClaim(1);
    await takePhone(1);
    expect(now().view?.legal).toEqual([]);
    expect(await session.submit({ type: 'claim', seat: now().view!.seat, claim: { type: 'pass' } })).toEqual({ ok: true });
    expectNoRack(now());
    await advance(2000);
    expect(now().table.phase.type).not.toBe('callWindow');
  });

  it('keeps the rack up for a caller whose turn it now is', async () => {
    script.eligible = () => [1];
    await discard();
    session.requestClaim(1);
    await takePhone(1);
    await play(session, { type: 'claim', seat: 1, claim: { type: 'expose', tiles: now().view!.rack.slice(0, 2) } });
    expect(now().viewer).toBe(1);
    expect(now().view?.phase).toMatchObject({ type: 'turn', seat: 1 });
  });

  it('holds bot claims until the humans have had their say', async () => {
    script.eligible = () => [1, 2];
    bots.choose = (ctx) =>
      ctx.view.phase.type === 'callWindow'
        ? { type: 'claim', seat: ctx.view.seat, claim: { type: 'mahjong' } }
        : fallbackAction(ctx.view);
    await discard();
    await advance(4000);
    expect(now().claimPrompt).toEqual({ players: [1] });
    session.closeClaims();
    await advance(2000);
    expect(now().table.phase).toMatchObject({ type: 'gameOver', result: { winner: 2 } });
  });

  it('waits for "nobody" when there is no timer', async () => {
    await discard({ callTimerMs: null });
    await advance(600_000);
    expect(now().claimPrompt).toEqual({ players: [1] });
    session.closeClaims();
    await advance(2000);
    expect(now().table.phase.type).not.toBe('callWindow');
  });
});

describe('coming back to the table', () => {
  it('asks for the handoff again after the table screen was left', async () => {
    open();
    await takePhone(0);
    const stay = session.onUpdate(() => {});
    leaveTable();
    expect(now().viewer).toBe(0);
    session.setPaused(true);
    stay();
    expectNoRack(now());
    session.onUpdate(() => {});
    session.setPaused(false);
    expect(now().handoff?.player).toBe(0);
    await takePhone(0);
  });

  it('does so during a call window too, without passing for anyone', async () => {
    script.eligible = () => [1];
    open();
    await toFirstTurn();
    await play(session);
    session.requestClaim(1);
    await takePhone(1);
    leaveTable();
    expectNoRack(now());
    expect(now().claimPrompt).toEqual({ players: [1] });
    session.onUpdate(() => {});
    session.requestClaim(1);
    await takePhone(1);
    expect(now().view?.legal[0]?.type).toBe('claim');
  });

  it('restores a game saved in a call window with every rack hidden', async () => {
    script.eligible = () => [1];
    open();
    await toFirstTurn();
    await play(session);
    session.requestClaim(1);
    await takePhone(1);
    session.dispose(); // writes the waiting save
    const saved = loadSavedSession()!;

    session = restoreSession(saved);
    expectNoRack(now());
    session.start();
    expectNoRack(now());
    expect(now().claimPrompt).toEqual({ players: [1] });
    session.requestClaim(1);
    await takePhone(1);
  });

  it('leaves a lone human their rack', () => {
    open({ players: [human('Ann'), PARTY[2], PARTY[3], PARTY[2]] });
    leaveTable();
    expect(now().viewer).toBe(0);
  });
});
