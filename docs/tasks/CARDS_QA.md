# Cards QA + polish (owner of src/features/cards and src/ui/cardview)

"Add your own card" is a headline feature of Fourth Seat: friends will type in the current year's card on a phone.
The previous team built the card viewer, library, editor and sharing but never saw it in a browser. You take it over.
Read first: docs/TEAM.md, docs/ARCHITECTURE.md (card + features sections), src/card/types.ts, src/features/cards, src/ui/cardview,
src/ui/README.md (kit + tokens), design/DESIGN_NOTES.md, design/mockups/card.html.

## Jobs, in order
1. **See it.** `npm ci` if needed, `npm run dev`, drive headless Edge (playwright-core is installed; see design/mockups/build.mjs
   or src/ui/dev for how the UI team takes screenshots) at 360x640 and 390x844. Walk: library -> duplicate the practice card -> edit a hand ->
   add a section and a new hand with the tap composer and with typed notation -> validation errors -> set as default -> share link -> open the link -> import.
   Fix every bug and layout problem you meet. Use the kit (Button, Sheet, Toggle, ScreenHeader...) and the real Tile art; match the card mockup.
2. **Make entering a full card fast** (60-70 hands). Judge the flow as a user with a paper card next to the phone and remove friction:
   sensible defaults carried from the previous hand, duplicate-hand, reorder, big touch targets, no lost work (autosave, undo).
   Add a **plain-text format**: export a card as text and import by pasting text (one hand per line, section headings, value, X/C, and the
   suit/number constraints in a short readable syntax that round-trips through validateCard). Document the syntax in a help sheet inside the editor.
3. **Robustness.** Imported links/files/text are untrusted: validate, cap sizes (CARD_LIMITS), never crash on garbage. Tests for the text format round trip and bad input.
4. Light + dark, high-legibility mode, landscape sanity.

## Rules
- BROWSER LOCK (8 GB laptop, several teams share one browser): before launching Edge run `mkdir /c/Users/kylea/Claude-Folders/Mahjong/.browser.lock` (Git Bash).
  Success = you hold it; when the run is done close the browser and `rmdir` it. If mkdir fails, sleep 20 s and retry (older than 8 minutes = stale, take it).
  Hold it at most ~4 minutes per run. Stop dev servers you start. One heavy command at a time; vitest only on your folders with `--pool=forks --maxWorkers=1`.
- Only touch src/features/cards and src/ui/cardview. Anything you need elsewhere (routes in src/app, the card schema in src/card, kit components in src/ui): message the CEO with the exact change.
- Commit often. Save a few PNGs to design/shots/cards/ and commit them.
- Milestones (message the CEO): "cards v2 committed" after job 1; "cards v3 committed" at the end with the report format in docs/TEAM.md.
- The owner is away: do not ask blocking questions; decide, note it, keep going.
