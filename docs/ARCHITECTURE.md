# Architecture

The types are the contract. Read the `types.ts` of every module you depend on; the doc comments there are normative.
Function signatures live in each module's `index.ts`, and unbuilt ones throw `TODO(Team): …`.

## Module map and dependency rules

```
core  <-  card  <-  engine  <-  bots  <-  session  <-  ui, features, net  <-  app
                                shared (storage, settings, routes): usable from session upwards
```

| Folder | What it holds | May import |
|---|---|---|
| `src/core` | Tiles, seeded RNG, seats. Done. | nothing |
| `src/card` | Card schema, validation, matcher, analyzer, bundled card | core |
| `src/engine` | Pure rules engine: state, actions, views, scoring | core, card |
| `src/bots` | View in, action out | core, card, engine **types only** |
| `src/session` | `GameSession`: owns the state, pacing, timers, handoff, totals | all above, shared |
| `src/shared` | localStorage wrapper, settings store, hash routes. Done. | React only |
| `src/ui` | Tile, table screen, theme, `CardView` | core, card, session, engine types, shared |
| `src/features/cards` | Library, editor, share and import | core, card, ui, shared |
| `src/features/tutorial` | Lessons, coach | core, card, engine, session, bots, ui, shared |
| `src/features/review` | Going over a finished game: replays it, judges each move with `judgeAction` (bots), explains it | core, card, engine types, bots, session, ui, shared, the coach's `read` and `advice` |
| `src/net` | Transport, remote controller, remote client, lobby screen | core, card, session, engine types, ui, shared |
| `src/app` | Shell: routing, home, new game, settings, PWA. Wires everything together | everything |

- Import other modules through their `index.ts` (`../engine`), or `types.ts` for types only. Never import another module's internals.
- `ui` never imports `features`, `net` or `app`. The coach reaches the table through `TableScreen`'s `renderCoach` slot.
- `core`, `card`, `engine` and `bots` have no React, DOM, timers, `Date` or `Math.random`.
- Only `session` and `engine` may touch `GameState`. Everyone else sees `SeatView` or `TableSnapshot`.

## Contracts in brief

**Tiles.** `TileKind` is what is printed (`'3B' '7C' '1D' 'N' 'RD' 'GD' 'WD' 'F' 'J'`). `TileId` is one physical tile (0–151). `kindOf(id)` converts. Card code takes kinds; engine, session and UI use ids. `'X'` (blank, ids 152–159) exists only for the house rule.

**Seats.** For one game, 0 = East, then 1 S, 2 W, 3 N. The next to play is to your right (`seat + 1`). A `PlayerIndex` is a fixed chair for the whole session; only the session converts between the two.

**Card.** A hand is an ordered list of groups of identical tiles totalling 14. Placeholders: the same one always means the same thing, and different ones always mean different things. Each "-or-" line is a separate hand. `src/card/types.ts` maps the usual card wording to the schema.

**Engine.** `createGame(options, seed)`, `applyAction(state, action)`, `legalActions`, `viewFor`, `tableViewFor`, `redactEvent`, `pendingSeats`, `scoreWin`. Dealing happens inside `createGame`. Phases:
`charleston → charlestonVote → charleston → courtesy → turn → callWindow → draw → turn … → gameOver`.

**Call window.** It opens after every discard except a joker or blank, so its presence reveals nothing. Every seat with something to claim sends one `claim` (a pass counts), and the engine resolves once no missing answer could win: Mahjong beats an exposure, then the nearest seat in turn order. The session applies `closeCallWindow` on timeout, and also when `pendingSeats` is empty because nobody can claim. The engine has no clock. 

**The wait.** Outside pass-and-play the session first lets the discard lie for the time to call (`src/session/timing.ts`), for every other human who is not dead, whether or not they can use the tile. Until that wait ends the engine hears nothing: people's answers are held in the session, bots are not asked, and no snapshot shows who has answered beyond the player's own answer. `view.legal` holds a `claim` for everyone who may still answer, with no exposures and `mahjong: null` when nothing is possible, so screens must never let the two cases look different. `TableClient.startCall()` stops the clock, `cancelCall()` starts it again; `TableSnapshot.callWait` says how far this player is. When everyone has answered, or time is up, the held claims go to the engine, the bots answer at once, and the engine resolves.

**Session.** Screens use `TableClient` (snapshot, updates, submit), whatever the mode. Decisions come from a `SeatController` per player: human, bot or remote. Pass-and-play has private, handoff and public screens; `TableSnapshot.view` is `null` on the last two, so nothing private can be drawn. `TableSnapshot.table` is always safe to show.

**Bots.** `decideBot(ctx)` returns `{ action, memory, effort }`. `memory` is plain data: the bot's plan for this game. The seat controller (`createBotController`) keeps it, hands it back with the next decision, commits it only when the move is really given, and drops it with every new deal. It is not saved: after a resume, or when a bot takes over a guest's chair, the bot makes a new plan from the rack and the exposures. `effort` says how hard the choice was (1 = normal); play ignores it. Every bot move comes one fixed beat (`BEAT_MS`, 0.35 s) after the question, whatever the decision cost, so timing never tells anything. The human-like policy lives in `src/bots/human`. `style: 'classic'` selects the old one, for comparisons only. The judge, the coach and the hints use neither: they call the evaluator with `PROFILES.expert`.

**Rendering.** Draw from the snapshot; animate from `onUpdate` events.

## How this fits docs/RULES.md

RULES.md decides behaviour; the types decide names and shapes. Differences to know about:

- Tile codes: RULES.md writes `B3`, `WN`, `DR`, `BL`; code uses `'3B'`, `'N'`, `'RD'`, `'X'`.
- Phase names: use the ones above, not those in R5.1.
- Courtesy pass (R4.13) is one step instead of two: each player offers 0–3 tiles in order of preference, and the first `min(both offers)` of each move. The same number of tiles move, with half the phone handoffs in pass-and-play.
- All-blind pass (R4.8): the chosen seat submits a whole new selection of 3 own tiles (`mustPassOwn`).

## Online multiplayer

The host runs a normal `GameSession` with a remote `SeatController` for each guest. `requestAction` and `onUpdate` become messages over a `Transport`. A guest's device runs a `TableClient` fed by those messages, so `TableScreen` works unchanged. Guests only ever receive redacted views. The host checks every incoming message, including that `action.seat` belongs to the sender. If a guest drops out, the session plays `fallbackAction` or swaps in a bot with `setController`. PeerJS sits behind `Transport` only.

## Persistence

Use `src/shared/storage.ts`; never call `localStorage` directly. Treat loaded data as untrusted.

| Key | Contents | Owner |
|---|---|---|
| `amj.settings.v1` | `Settings` | App |
| `amj.cards.v1` | User cards, `Card[]` | Card editor |
| `amj.game.v1` | `SavedSession` (local games only) | Session |
| `amj.stats.v1` | Results history | App |
| `amj.replays.v1` | The last ten finished local games: seed, rules, card, actions (`src/session/replay.ts`) | Review |
| `amj.newGame.v1` | Last new-game choices | App |
| `amj.tutorial.v1` | Finished lessons | Tutorial |
| `amj.net.v1` | Name, reconnect token | Multiplayer |
| `amj.pins.v1` | Pinned hands per player, last few games | Card view |
| `amj.cardPanel.v1` | How large the in-game card is | Table |
| `amj.hints.v1` | Who has used hints in the saved game | App |

## File ownership

| Team | Owns |
|---|---|
| Card | `src/card/` including the bundled practice card |
| Engine | `src/engine/` |
| Rules + content | `docs/RULES.md`, `docs/TUTORIAL_SCRIPT.md` |
| Bots | `src/bots/` |
| Session + pass-and-play | `src/session/` (the handoff screen's look belongs to UI) |
| UI table + tiles + theme | `src/ui/` except `cardview/`; `src/assets/tiles/`, `src/assets/sounds/` |
| App shell, home, settings, PWA | `src/app/`, `src/main.tsx`, `index.html`, `vite.config.ts`, `public/`, `src/shared/`, `src/assets/app/` |
| Card editor and library | `src/features/cards/`, `src/ui/cardview/` |
| Tutorial + coach | `src/features/tutorial/`, `src/assets/tutorial/` |
| Multiplayer | `src/net/` |
| Lead | `src/core/`, `docs/`, `tsconfig.json`, `package.json` scripts |

Adding a dependency: justify it in your report and commit `package.json` with the lockfile. If the lockfile conflicts, take main's version and run `npm install` again.

**Working before your dependencies land.** Type against the contract and mock the stubs in tests (`vi.mock('../card', …)`). `src/card/fixtures.ts` has an example card with winning racks. Merge `main` when Card and Engine land, then drop the mocks.

## Conventions

- Tests sit beside the code: `foo.ts` → `foo.test.ts`, run in Node. If you need DOM tests, add the environment as a dev dependency and select it per file.
- Components in `PascalCase.tsx`, everything else in `camelCase.ts`. Named exports only.
- Discriminated unions use `type` (`t` in card tile patterns, to keep shared links short; `kind` for players and controllers).
- `import type` for types (`verbatimModuleSyntax` enforces it).
- CSS: one file beside each component, class names prefixed by area (`tbl-`, `tile-`, `app-`, `cards-`, `cv-`, `tut-`, `net-`). Colours come from the variables in `src/ui/theme.css`.
- Imported assets go in `src/assets`, and files that need a fixed URL (PWA icons) in `public/`.
- Links: `href({ name: … })` and `navigate(…)` from `src/shared`.
