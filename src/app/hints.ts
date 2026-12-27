/**
 * Hints in the game being played, by chair: whether the player has agreed to use them (which stays true for the whole
 * game) and what they have switched on. Kept beside the saved game, so it survives a reload. Every deal starts with
 * none. Also the asking: the only way to become allowed.
 */
import type { PlayerIndex, TableClient } from '../session/types';
import { STORAGE_KEYS, loadJson, saveJson } from '../shared';
import { toast } from '../ui/kit';

export interface PlayerHints {
  readonly allowed: boolean;
  /** Crossed-out hands, "N away" and meters on the card. */
  readonly cardMarks: boolean;
  /** The coach at the table is open. */
  readonly coach: boolean;
}

export const NO_HINTS: PlayerHints = { allowed: false, cardMarks: false, coach: false };
const ALL_HINTS: PlayerHints = { allowed: true, cardMarks: true, coach: true };

export const HINTS_QUESTION = {
  title: 'Turn on hints?',
  text: 'A game played with hints will not count toward achievements.',
  yes: 'Turn on hints',
  no: 'Cancel',
};
export const TOO_LATE = 'This game is over. You can turn hints on in the next one.';

export interface GameHints {
  get(player: PlayerIndex, game: number): PlayerHints;
  /** `allowed` can never be taken back, and nothing is switched on for a player who is not allowed. */
  update(player: PlayerIndex, game: number, patch: Partial<PlayerHints>): void;
  /** By chair, for the stats: true = used hints, false = did not, null = not known. */
  assisted(game: number): (boolean | null)[];
  subscribe(listener: () => void): () => void;
  /** Changes whenever anything here does. */
  version(): number;
  /** This is now the game in storage: write it there, now and from now on. */
  save(): void;
}

interface State {
  sessionId: string;
  /** Games before this one were played before anyone kept track, so nobody can say whether hints were used. */
  since: number;
  /** The game `players` belongs to. */
  game: number;
  /** By chair. */
  players: PlayerHints[];
}

const CHAIRS: readonly PlayerIndex[] = [0, 1, 2, 3];
const nobody = (): PlayerHints[] => CHAIRS.map(() => NO_HINTS);

function ledger(initial: State): GameHints {
  let state = initial;
  let saving = false;
  let version = 0;
  const listeners = new Set<() => void>();
  const write = () => {
    if (saving) saveJson(STORAGE_KEYS.hints, state);
  };
  const get = (player: PlayerIndex, game: number) => (state.game === game ? state.players[player]! : NO_HINTS);
  return {
    get,
    update(player, game, patch) {
      const old = get(player, game);
      const allowed = old.allowed || patch.allowed === true;
      if (!allowed) return;
      const next = { ...old, ...patch, allowed };
      if (next.allowed === old.allowed && next.cardMarks === old.cardMarks && next.coach === old.coach) return;
      const players = state.game === game ? [...state.players] : nobody();
      players[player] = next;
      state = { ...state, game, players };
      version += 1;
      write();
      for (const listener of [...listeners]) listener();
    },
    assisted: (game) => CHAIRS.map((p) => (get(p, game).allowed ? true : game >= state.since ? false : null)),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
    save() {
      saving = true;
      write();
    },
  };
}

/** For a game dealt now. `on` = chairs that start with hints, agreed to on the new-game screen (first game only). */
export function createGameHints(sessionId: string, { since = 1, on = [] as readonly PlayerIndex[] } = {}): GameHints {
  const players = nobody();
  for (const player of on) players[player] = ALL_HINTS;
  return ledger({ sessionId, since, game: since, players });
}

/** The stored value if it is the record of this session, else null. */
function parse(stored: unknown, sessionId: string): State | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { sessionId: id, since, game, players } = stored as Record<string, unknown>;
  if (id !== sessionId || !Number.isInteger(since) || !Number.isInteger(game) || !Array.isArray(players)) return null;
  return {
    sessionId,
    since: since as number,
    game: game as number,
    players: CHAIRS.map((p) => {
      const entry = (players[p] ?? {}) as Partial<Record<keyof PlayerHints, unknown>>;
      if (entry.allowed !== true) return NO_HINTS;
      return { allowed: true, cardMarks: entry.cardMarks === true, coach: entry.coach === true };
    }),
  };
}

/**
 * For the saved game, which stands at game `game`. A save without a record comes from before hints were tracked (they
 * were on by default then), so that game counts as unknown and only later ones can count as played without.
 */
export function loadGameHints(sessionId: string, game: number): GameHints {
  const stored = parse(loadJson(STORAGE_KEYS.hints), sessionId);
  return ledger(stored ?? { sessionId, since: game + 1, game, players: nobody() });
}

/** What asking for hints needs to know about the table. */
export interface HintsTable {
  client: TableClient;
  hints: GameHints;
  /** Pause because the app is not on screen. */
  suspend(): void;
}

/** Nothing should happen while the question is read. Returns how to carry on. */
function stopTheClock({ client, suspend }: HintsTable): () => void {
  const { players, paused, timer } = client.getSnapshot();
  // Others are playing: only the countdown can wait.
  if (players.some((p) => p.kind === 'remote')) {
    if (timer) client.holdTimer();
    return () => {};
  }
  if (paused) return () => {};
  client.setPaused(true);
  return () => {
    client.setPaused(false);
    if (typeof document !== 'undefined' && document.hidden) suspend();
  };
}

/**
 * May the player holding the device use hints now? Asks the first time in a game. `confirm` shows HINTS_QUESTION; its
 * signal aborts when the question no longer applies (the phone changed hands, or a new game was dealt).
 */
export async function requestHints(table: HintsTable, confirm: (signal: AbortSignal) => Promise<boolean>): Promise<boolean> {
  const { client, hints } = table;
  const { viewer, gameNumber, table: open } = client.getSnapshot();
  if (viewer === null) return false;
  if (hints.get(viewer, gameNumber).allowed) return true;
  // The result is already written down.
  if (open.phase.type === 'gameOver') {
    toast(TOO_LATE);
    return false;
  }
  const resume = stopTheClock(table);
  const stale = new AbortController();
  const moved = () => {
    const now = client.getSnapshot();
    return now.viewer !== viewer || now.gameNumber !== gameNumber;
  };
  const unsubscribe = client.subscribe(() => {
    if (moved()) stale.abort();
  });
  const yes = await confirm(stale.signal);
  unsubscribe();
  const agreed = yes && !stale.signal.aborted && !moved() && client.getSnapshot().table.phase.type !== 'gameOver';
  // Before the clock starts again, so that a game which ends at once is still marked.
  if (agreed) hints.update(viewer, gameNumber, { allowed: true });
  resume();
  return agreed;
}
