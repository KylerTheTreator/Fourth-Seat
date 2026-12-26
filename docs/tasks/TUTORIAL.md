# Tutorial + Coach team (owner of src/features/tutorial)

Fourth Seat is an American Mahjong browser app (docs/BRIEF.md). You build the tutorial mode and the in-game coach. Many of the
owner's friends have never played, so this is the feature that decides whether they stay.
Read first: docs/TEAM.md, docs/ARCHITECTURE.md, docs/TUTORIAL_SCRIPT.md (the 10 lessons and coach hint texts: this is your script),
docs/RULES.md, design/DESIGN_NOTES.md, src/features/tutorial/* stubs, src/session/types.ts (TableClient), src/ui/index.ts
(TableScreen with the `renderCoach` slot, Tile, CardView/CardSheet), src/card (analyzer), src/engine (real on main), src/app (how the shell mounts you).

State of main: card, engine, app shell and card editor are real. `src/ui` TableScreen/Tile are still stubs (the UI team ships "ui v1" soon,
with a kit: Button, Sheet, Toast...). `src/session` is still stubs (Session team is on it). Code against the contracts; the CEO tells you when to `git merge main`.

## Deliverables
1. **Tutorial card**: the small "Tutorial Card" from TUTORIAL_SCRIPT.md section B (T1-T5) as card data, validated by `validateCard`.
2. **Lessons**: all 10 lessons from the script, as data + a lesson runner. Each interactive lesson runs on the real engine with a rigged
   (seeded/stacked) deal and scripted opponents, through your own `TableClient` implementation so the real TableScreen is the stage.
   Step gating (the learner must do the taught action; wrong taps get a gentle explanation, never a dead end), spotlight/callout
   overlay on the relevant tiles or buttons, progress saved in amj.tutorial.v1, lesson list with done ticks, skip and replay.
   Non-interactive pages (the tiles, reading the card) use Tile and CardView.
3. **Coach** (the `renderCoach` slot, usable in any solo game when the setting is on): plain-language advice from the analyzer:
   which 2-3 hands you are closest to and what they need, Charleston pass suggestion, discard suggestion, whether to call a discard and why,
   joker-exchange opportunities, "you can declare Mahjong". Collapsible, never covers the rack, highlights tiles through `onSuggest`.
   Hint texts follow the coach section of the script. Must be cheap: no jank on a mid-range phone (memoise per snapshot).
4. **Tests** (vitest): every lesson can be completed by a scripted learner from the first step to the last on the real engine; coach
   suggestions are always legal actions; tutorial card validates.

## Milestones (message the CEO)
- "tutorial v1 committed": tutorial card, lesson engine, all lessons completing in tests, coach logic with tests; UI may still be rough.
- "tutorial v2 committed": after merging the real TableScreen/kit and session: real visuals, checked in a browser at 360x640 and 390x844.

Browser rule (8 GB laptop): do NOT open a browser until the CEO says the browser slot is free. Run vitest only on your folder
(`npx vitest run --pool=forks --maxWorkers=1 src/features/tutorial`). Only touch src/features/tutorial. If a contract is missing something,
message the CEO with the exact change you propose and work around it locally. Report in the format in docs/TEAM.md. Commit often.
