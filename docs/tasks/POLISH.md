# Screens polish (visual owner of everything that is not the table)

Fourth Seat is an American Mahjong browser app for phones (docs/BRIEF.md). The table screen (src/ui/table) and the home screen look
excellent: felt, ivory tiles, brass actions (see design/DESIGN_NOTES.md, src/ui/README.md, design/shots/). The other screens were built
by engineers for function. Your job: make every one of them look and feel like the same product, on a 360x640 phone first.

Screens you own visually: new game setup (bots and pass-and-play), settings, stats, rules reference, the online menu and lobby
(src/app/screens/*, src/app/components/Screen.tsx + controls.tsx, src/app/app.css, src/net/ui/*.tsx + net.css), the update prompt and the error screen.
You may also restyle (CSS and light markup only) src/features/tutorial and src/features/cards screens, BUT those teams are still working:
for them, wait until the CEO tells you the team has finished; until then just note what you would change.

Rules of the road
- Use the kit from src/ui (Button, IconButton, Sheet, ConfirmDialog, SegmentedControl, Toggle, ListRow, ScreenHeader, toast) and the tokens.
  Never a raw colour, radius or duration. If the kit lacks something, build it locally in src/app/components; do not edit src/ui (the UI team is active there);
  tell the CEO what the kit should gain.
- Do not change behaviour, routes, storage or props. The Integrator session is fixing wiring bugs in the same files (src/app), so:
  commit small, `git merge main` before each work block, and keep logic lines untouched so merges stay clean.
- Never return an expression from a useEffect arrow (Edge 159: some DOM calls return Promises). Always use braces.
- Things to get right: one clear primary action per screen, 44 px targets, safe areas, dark mode, high-legibility mode, long names, empty states
  (no stats yet, no saved cards), landscape not broken, focus rings, text never under 12 px, no layout jump when the keyboard opens.
- Browser: headless Edge through playwright-core, as design/shots.mjs does. Only two browsers may run on this 8 GB laptop at once. Take a slot with
  `mkdir /c/Users/kylea/Claude-Folders/Mahjong/.browser.lock` or, if that fails, `mkdir /c/Users/kylea/Claude-Folders/Mahjong/.browser2.lock`
  (mkdir succeeding = you hold it); `rmdir` it when done; hold at most about 4 minutes; if both are taken retry every 20 s; a lock older than 8 minutes is stale and may be removed.
  Close the browser and stop your dev server every time. One heavy command at a time.
- Before/after screenshots for every screen at 360x640 and 390x844, light and dark, in design/shots/app/ (commit the "after" set, small PNGs).

Milestones: message the CEO "polish v1 committed" after setup + settings + stats (I merge early), then "polish v2 committed" for the rest.
Final report in the docs/TEAM.md format. Verify with `npm run typecheck` and `npx vitest run --pool=forks --maxWorkers=1 src/app src/net`.
