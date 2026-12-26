# UI Phase B: build the real React UI (owner: Art-UI)

You designed the look in Phase A (design/DESIGN_NOTES.md, design/mockups). Now build it for real in `src/ui`.
First: `git merge main` in your worktree (brings the scaffold, docs/ARCHITECTURE.md, module contracts, card v1).
Read: docs/TEAM.md, docs/ARCHITECTURE.md, src/session/types.ts (TableClient, TableSnapshot), src/engine/types.ts
(PlayerView, actions, events), src/ui/* stubs, src/shared (settings). Do NOT change contracts in other modules;
if a contract lacks something you need, message the CEO with the exact change you propose and carry on with a local workaround.

## Deliverables, in this order

1. **Theme entry.** `src/ui/theme.css` stays the single stylesheet entry the app imports. Make it import
   `theme/tokens.css` and `theme/tile.css`. The scaffold's old variable names (--felt, --bg, --surface, --text,
   --accent, --tap, --font) must keep working as aliases of your tokens, because App shell and Card editor already use them.
2. **Tile component** (`src/ui/Tile.tsx`, sprite with `<use>`): sizes, face-down, lifted, selected, dimmed, just-drawn dot,
   actionable outline, joker; accessible names ("3 Bam", "Red Dragon"...). Honour high-legibility mode.
3. **UI kit** exported from `src/ui/index.ts` for other teams: Button, IconButton, Sheet/Modal, Toast, SegmentedControl,
   Toggle, ListRow, ScreenHeader (keep it small, but real). Write `src/ui/README.md` (one page): tokens + kit usage.
4. **TableScreen**, every state the TableClient contract can produce:
   - Charleston: choose 3, blind pass (0-3 from own rack), vote on second Charleston, courtesy pass 0-3; who receives; waiting on others.
   - Turn: draw, rearrange rack (tap + drag), sort, discard, joker exchange (via enlarged exposure sheet), declare Mahjong.
   - Call window: Pass / Call / Mahjong with countdown, choosing which rack tiles and jokers go into the exposure.
   - Opponents: names, seat winds, exposures, tile counts, "thinking", dead-hand mark; discard grid; wall count; last-discard callout.
   - In-game card drawer: uses `CardView` from `src/ui/cardview` (Card-editor team owns it; use the exported props, stub until merged).
   - Game over / wall game: winning hand laid out, payments, running totals, next game / exit.
   - Pass-and-play: handoff screen ("pass the phone to Dana", tap to reveal) and public screen (snapshot.view is null there).
   - Pause menu (resume, settings, rules, leave), event log or toasts for what just happened.
   - `renderCoach` slot and tile highlighting from `onSuggest`.
   - Motion (draw, discard, pass, expose) through tokens, off under reduced motion. Sounds: small WebAudio-synthesised
     clicks/chimes behind the sound setting. Optional haptics.
5. **Dev gallery.** `src/ui/dev/`: a mock TableClient plus fixture snapshots for every state above, mounted by
   `design/gallery.html` (Vite dev serves it; no config change). Use it for screenshots. When the real engine/session
   land on main I will ask you to add a "live" mode.
6. **Verify.** `npm run typecheck`, `npm test`, and headless-Edge screenshots at 360x640, 390x844, 844x390, light and dark.
   Save the latest screenshots to `design/shots/` (commit them, small PNGs) so the CEO can look.

## Milestones (message the CEO at each, keep working after 1)
- "ui v1 committed": theme + Tile + kit + TableScreen turn/call/Charleston rendering from fixtures, typecheck clean. I merge it early.
- "ui v2 committed": everything above.

## Rules
- 8 GB laptop: one browser at a time, close it after screenshots, stop dev servers you start, never run two heavy commands at once.
- Only touch src/ui (not src/ui/cardview), src/assets/tiles, src/assets/sounds, design/. Commit often on your branch.

## Addendum 1 (approved contract addition, requested by the Tutorial team; also used by browser tests)
1. `data-tile-id={id}` on every face-up tile element (rack, exposures, discards); in the rack it goes on the element that takes the tap.
2. `data-anchor="..."` on: rack, sort, discard, pass (Charleston pass button), blind (the blind stepper), vote-stop, vote-continue,
   courtesy (the number picker / its confirm), claim-pass, call, mahjong, card, wall, discards, last-discard, seat-0..seat-3 (by Seat), exposures-0..exposures-3.
3. Optional prop on TableScreenProps: `onSelectionChange?: (selection: { tiles: TileId[]; blind: number }) => void`, called when the
   selected rack tiles or the blind count change.
Session note: in pass-and-play the rack is hidden again after every Charleston / vote / courtesy submit, so expect a handoff each pass.

## Addendum 2 (approved, requested by the Tutorial team)
`renderCoach` gets the current selection as a third argument:
`renderCoach?: (snapshot, onSuggest, selection: { tiles: TileId[]; blind: number }) => ReactNode`.
