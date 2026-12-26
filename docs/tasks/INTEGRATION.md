# Integrator (owner of src/app, src/main.tsx, index.html, vite.config.ts, public/, src/shared, README, .github)

Fourth Seat is an American Mahjong browser app (docs/BRIEF.md). The App-shell team is finished; you take over its folders and make the
whole product work end to end. Read first: docs/TEAM.md, docs/ARCHITECTURE.md, README.md, src/app (especially game.ts and screens/), src/shared.

## Phase 1 (now)
1. From the Multiplayer team (net v1 is on main):
   - src/app/screens/screens.test.tsx: row `[{ name: 'online' }, 'Coming soon']` must become `'Loading online play'` (this test fails on main right now).
   - src/shared/routes.ts parseHash: add `case 'join':` next to `case 'online':` so invite links are `#/join/CODE`.
   - src/app/screens/Online.tsx: pass `<Lobby onEnd={() => { endGame(); replaceRoute({ name: 'online' }); }} />` (import endGame from '../game';
     the Multiplayer team adds `onEnd?: () => void` to LobbyProps: if it is not there yet, tell the CEO).
2. Cards: the card library stores amj.cards.v1 as `{v, defaultCardId, cards}`; the app must read cards only through `listCards()` and
   `getDefaultCardId()` from src/features/cards. Check new-game setup, settings and anything else that touches cards.
3. Untrusted input: the engine trusts its card and saved state. Confirm that a corrupt/outdated saved game or a broken custom card can never
   crash the app at startup or at "Resume" (it must be discarded with a friendly message). Add tests.
4. Coach setting and tutorial entry: make sure the shell passes `renderCoach` from src/features/tutorial to TableScreen when the setting is on
   (the tutorial team's export may still be a stub; wire to the contract).
5. Whole-repo health: `npm run typecheck`, `npx vitest run --pool=forks --maxWorkers=2`, `npm run build` all green. Report bundle sizes (initial JS/CSS gzip) and
   make sure heavy optional parts (net/peerjs, tutorial, card editor) are lazy chunks.
Message the CEO "integration v1 committed".

## Phase 2 (only when the CEO says "ui v1 and bots are on main" and gives you the browser slot)
- `git merge main`. Run the built app (`npm run build && npm run preview`) in headless Edge with playwright-core at 360x640 and 390x844.
- Script a complete solo game against bots through the real UI using the `data-anchor` / `data-tile-id` hooks (see docs/tasks/UI_PHASE_B.md addendum):
  home -> new game -> Charleston -> play to Mahjong or wall game -> results -> next game; resume after reload; pass-and-play with 2 humans + 2 bots;
  card library/editor/import link; settings (theme, legibility, sound, speed); rules page; tutorial entry; offline reload (service worker).
- Fix what is yours. For bugs in other folders, send the CEO a precise repro (state, action, expected, actual, file) and keep testing.
- Keep the e2e script in `e2e/` with an npm script `e2e` (not part of `npm test`). Save screenshots to design/shots/e2e/.
- 8 GB laptop: one browser instance, close it after each run, stop preview servers you start.

Report in the docs/TEAM.md format. Commit often on your branch.
