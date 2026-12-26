# Seam reviewer (independent code review across modules)

Fourth Seat is an American Mahjong browser app (docs/BRIEF.md, docs/ARCHITECTURE.md). Each module was built by a separate team
against contracts, and each has its own tests. Nobody has yet read across the seams. That is your job: find real bugs a player would hit.

Read: docs/TEAM.md, docs/ARCHITECTURE.md, docs/RULES.md (skim), then the code along these paths, in this order of priority:
1. A solo game from "Deal" to "next game": src/app (routes, game.ts, TableRoute) -> src/session (GameSession, controllers, clients, persistence)
   -> src/engine -> src/bots -> src/ui/table. Look for: stuck states (nobody can act, a timer never fires, a promise never resolves),
   double submits, actions sent in the wrong phase, stale snapshots after resume, timers left running after exit, memory leaks from listeners,
   settings that are read once and never updated, speed/pace settings ignored, dealer rotation and running totals wrong across games.
2. Pass-and-play privacy: can any screen, log entry, toast, animation or saved state show one player's rack to another?
3. Custom cards end to end: src/features/cards -> storage -> new-game setup -> engine/bots/analyzer. A card with odd but valid hands
   (concealed only, singles and pairs, many jokerless groups, 1-hand card) must not crash or hang bots or the analyzer.
4. Online: src/net host/guest. A guest must never receive another player's concealed tiles (check what is serialised), a malformed or
   hostile message must not crash the host, a guest dropping must not hang the game.
5. Storage: every amj.* key tolerates missing, corrupt and old-version data.

How to work: prove each suspicion with a small failing vitest test before calling it a bug. Do not use a browser.
- You may FIX (with the test) in src/engine, src/session, src/card, src/shared, src/bots (their teams are finished or will merge your fix).
- Do NOT edit src/ui, src/features, src/net, src/app (teams are active there). For those, write the failing test idea and the exact fix into
  docs/REVIEW_FINDINGS.md and message the CEO right away for anything a player would hit (one message per batch, not per nit).
- Skip style nits and refactors. Only bugs, hangs, privacy leaks, data loss.

Milestones: message the CEO "review batch N" with findings as you go (first batch within about 20 minutes), commit often, merge main into your
branch now and then. Final report in the docs/TEAM.md format. 8 GB laptop: run vitest only on the folders you touch
(`npx vitest run --pool=forks --maxWorkers=1 <folder>`), one heavy command at a time.
