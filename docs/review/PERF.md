# Performance review: will it feel smooth on a four-year-old Android phone?

Found by reading only; nothing was run or measured on a phone. Millisecond figures are my estimates, assuming the phone is 4-6 times slower than the laptop, unless a measurement is named. One frame is 16 ms. Plan caching for exposed hands is already BOTS.md item 10 and is not repeated here.

1. **HIGH** src/ui/table/Sheets.tsx:115, src/ui/cardview/CardView.tsx:83-197. Opening "Card" during play does not pause the bots, and every snapshot while it is open analyses the whole card again and re-renders every hand (about 55 hands, each with 14 meter cells: 1,500+ elements). Scrolling the card will stutter with each bot move.
   Cost: about 20-40 ms per snapshot, several snapshots per bot turn.
   Fix, in `CardSheet`: recompute only when the tiles that matter change.
   ```ts
   const live = view !== null && view.phase.type !== 'gameOver';
   const rack = live ? view.rack.map(kindOf) : [];
   const exposed = live ? exposedGroups(view) : [];
   const gone = live ? deadTiles(snapshot, me) : [];
   const key = JSON.stringify([live, rack, exposed, gone]);
   const analysis = useMemo(() => (live ? analyzeCard(card, rack, exposed, gone) : []), [card, key]);
   const impossible = useMemo(() => analysis.filter((h) => !h.possible).map((h) => h.handId), [analysis]);
   ```
   Export `CardView = memo(function CardView(...) {...})`; its props are then stable. Replace the 14 `<i>` by one element, `<span className="cv-meter" aria-hidden="true" style={{ '--have': 14 - away } as CSSProperties} />`, with this CSS in place of the `.cv-meter` rules (CardView.css:167-181):
   ```css
   .cv-meter {
     --fill: calc(var(--have) / 14 * 100%);
     grid-column: 1 / -1; height: 4px; margin-top: 4px;
     background: linear-gradient(to right, var(--ok, var(--cv-accent)) var(--fill), var(--surface-3) var(--fill));
     mask: repeating-linear-gradient(to right, #000 0 calc(100% / 14 - 2px), transparent 0 calc(100% / 14));
   }
   .cv-hands > li { content-visibility: auto; contain-intrinsic-size: auto 52px; }
   ```

2. **HIGH** src/ui/Tile.tsx:34, src/ui/TableScreen.tsx:143-157, src/session/localSession.ts:628. Every commit creates a new snapshot, and every table component reads it from one context, so all tiles render again: up to about 80 discards, 39 backs, the melds and the rack. One discard causes up to about six commits, up to three of them bots silently passing on a call, which changes nothing on screen. A tap on a rack tile renders the table twice.
   Cost: about 5-10 ms per render late in a game, up to six times per discard, during the throw animation.
   Fix (a): `export const Tile = memo(function Tile(props: TileProps) {...});`. Discards, backs and melds get only primitive props, so they are skipped. Rack tiles still render, because their `onClick` is new each time.
   Fix (b), in `answered()`: do not publish a silent bot pass. The next real change publishes and saves it.
   ```ts
   const logged = this.game.log.length;
   if (mine && this.apply(action).ok) {
     const silent =
       action.type === 'claim' && action.claim.type === 'pass' && this.isBot(player) && !this.passAndPlay() &&
       this.game.phase.type === 'callWindow' && this.game.log.length === logged;
     return silent ? this.reconcile() : this.commit();
   }
   ```
   Tests that count published snapshots may need adjusting.

3. **HIGH** src/bots/plans.ts:34-41. The first bot decision on a card builds the plans for the whole card in one block on the main thread. That happens shortly after the deal, while the player is choosing Charleston tiles, so taps and drags freeze.
   Cost: the Bots team measured about 70 ms on the laptop, so roughly 200-400 ms on the phone, once per card per app start.
   Fix: in src/bots/index.ts add `export const prepareBots = (card: Card): void => { plansFor(card); };` and build them earlier, while nothing moves. In src/app/screens/NewGame.tsx, after line 36:
   ```ts
   useEffect(() => {
     if (!card || bots === 0) return;
     const timer = setTimeout(() => prepareBots(card), 600);
     return () => clearTimeout(timer);
   }, [card, bots]);
   ```
   For a resumed game call `prepareBots(saved.config.card)` in `resumeGame` (src/app/game.ts:137) after `restoreSession`, so the wait falls in the screen change. The cache is keyed by card object, so pass the same object the session gets.

4. **MED** src/session/localSession.ts:689-691, src/session/persistence.ts. Every commit turns the whole session into JSON and writes it to localStorage synchronously, before the screen is told about the move. The card is in it twice (`config.card` and `game.options.card`), and the log grows all game.
   Cost: about 60-80 KB and 2-6 ms per commit, hundreds of times per game.
   Fix: in `persist()` only start a timer if none is running, and write once when it fires:
   ```ts
   private persist(): void {
     if (!this.started || this.deps.persist === false || this.hasRemote()) return;
     this.saveTimer ??= setTimeout(() => this.flushSave(), 300);
   }
   private flushSave(): void {
     if (this.saveTimer === null) return;
     clearTimeout(this.saveTimer);
     this.saveTimer = null;
     writeSavedSession(this.save());
   }
   ```
   Call `flushSave()` when the page becomes hidden (`visibilitychange`), on `pagehide`, at game over, and first thing in `dispose()`. When the game is deleted ("Delete game", "Erase everything", a new game), cancel the timer instead, or the deleted save comes back. Tests that read the save straight after a move need a flush.

5. **MED** src/features/tutorial/coach/Coach.tsx:25. The coach, on by default, analyses the whole card inside the urgent render of each new position, so its work delays the first frame of the discard animation.
   Cost: about 5-15 ms per new position, more when calls are offered.
   Fix: `const shown = useDeferredValue(snapshot); const picked = useDeferredValue(selection);` and `useMemo(() => memoryFor(shown.viewer ?? 0).advise(shown, picked), [shown, picked])`. The table is drawn first, the hint one render later. Guard for pass-and-play: `Panel` must not show the previous viewer's hint, so give it `key={props.snapshot.viewer}` in `Coach`.

6. **MED** src/ui/table/Rack.tsx:94-113 and 188-195, src/ui/table/table.css:114. Each pointer move during a drag measures up to 15 boxes, re-renders the whole rack and moves the dragged tile with `left`/`top` under a blurred `drop-shadow` filter. That forces layout and repaint in every frame, and dragging is where lag is felt most.
   Cost: about 5-10 ms per frame.
   Fix: measure the slot centres and the rack's top once when the drag starts, and use them in `targetAt`. Keep the position in a ref (`at`) and move the ghost without React; call `setDrag` and `onHover` only at the start and when `over` changes:
   ```ts
   const place = () => `calc(${at.current.x}px - 50%) calc(${at.current.y}px - 78%)`;
   // in move():
   at.current = { x: e.clientX, y: e.clientY };
   if (ghost.current) ghost.current.style.translate = place();
   // on the ghost element, so that a re-render keeps the position:
   ref={ghost} style={{ translate: place(), ['--tw' as string]: ... }}
   ```
   CSS for `.tbl-drag`: `left: 0; top: 0; will-change: translate;`, and remove `translate: -50% -78%` and the `filter`; the tile has its own shadow.

7. **MED** src/card/compile.ts:246-251, called from src/card/validate.ts:266. `validateCard` builds and sorts text keys for every variant of every hand (about 2,000 on the practice card) each time it runs. It runs after each key press in the card editor (EditorScreen.tsx:80-81) and again on a cold start with a saved game and on Resume. Deferring it in the editor does not help much, because it is one uninterruptible block.
   Cost: about 30-80 ms per run. Cards-QA measured 50-300 ms per key press in a development build at 4x slowdown, for everything together.
   Fix: compiled hands are already shared between equal hands, so remember the signature with them:
   ```ts
   const signatures = new WeakMap<CompiledHand, string>();
   export function handSignature(hand: CardHand): string {
     const c = compileHand(hand);
     let signature = signatures.get(c);
     if (signature === undefined) {
       const keys: string[] = [];
       for (let v = 0; v < c.variantCount; v++) keys.push(variantKey(c.sizes, variantKinds(c, v)));
       signatures.set(c, (signature = keys.sort().join('|')));
     }
     return signature;
   }
   ```
   This makes repeated runs cheap; the first run of a session still costs the full time.

8. **MED** src/features/cards/library.ts:158, from EditorScreen.tsx:105-110. Every key press in the card editor turns all of the player's cards into JSON and writes them synchronously.
   Cost: about 2-10 ms per key press, growing with the number of cards.
   Fix: keep `current = next; emit();` immediate, and do the `saveJson` from a 400 ms timer that is flushed on `visibilitychange` (hidden) and `pagehide`. Set `saveFailed` and call `emit()` when the write has run. `dispatchLibrary` can then no longer return the result at once, so its callers must read `libraryUnsaved()`; or delay only the editor's saves and leave import, copy and delete immediate. `reloadLibrary` (another tab wrote) must cancel a waiting write.

9. **MED** src/ui/table/Pool.tsx:29 and 46, src/ui/table/Board.tsx:143. When a call prompt opens, the latest discard is removed from the felt. The grid grows, the size observer renders again, and `fitPool` can choose another tile width, so up to 80 tiles are laid out and repainted while the prompt slides in, and again when it closes. `setBox` also renders when nothing changed, because it always gets a new object.
   Cost: about 10-25 ms, twice per call prompt; the discards may visibly jump.
   Fix: `setBox((old) => (old.width === width && old.height === height ? old : { width, height }))`. Keep the latest discard in place while hidden: render it for `latest` alone, with `style={{ visibility: hideLatest ? 'hidden' : undefined }}` and `data-anchor={hideLatest ? undefined : 'last-discard'}`.

10. **MED** src/ui/theme/tile.css:15-22 and 34. Every face-up tile has six shadows, two of them blurred outside the tile, and so do the up to 80 small discards, where the difference can hardly be seen. They are all repainted whenever the discards change size.
    Cost: about 5-15 ms of painting per full repaint of the discards.
    Fix: give flat tiles a cheap edge:
    ```css
    .tile.is-flat {
      --edge: calc(var(--w) * 0.055);
      box-shadow: 0 calc(var(--edge) * 0.55) 0 var(--tile-lip), 0 calc(var(--edge) * 1.35) 0 var(--tile-base), 0 calc(var(--edge) * 2) 0 var(--shadow-contact);
    }
    ```
    Also add `contain: layout style` to `.tbl-discards`. Do not use paint containment on `.tbl-pool`: it would cut off the throw animation.

11. **MED** src/app/App.tsx:10-16, src/ui/index.ts, src/ui/tileArt.ts:4. The table, the bots, the engine and the 130 KB tile drawings are all in the first script, so Home waits for them on the first visit and they are parsed on every start.
    Cost: an older local build (before current main) had 626 KB of first-load script, uncompressed. That is roughly 150-300 ms of parsing and running on the phone, plus the first download.
    Fix: load `TableRoute`, `NewGame`, `Rules`, `Settings` and `Stats` with the same lazy helper as the card screens, start loading `TableRoute` when New Game opens, and import from `../../ui/kit` instead of `../../ui` in files that load at the start. UNSURE how much it saves: src/app/game.ts also pulls in the session for the Resume button. Check the chunk sizes in a build.

12. **MED, UNSURE** src/ui/theme/base.css:29-34. The felt background is an SVG with a noise filter (`feTurbulence`), which is computed on the processor. Browsers normally keep the finished picture, but may compute it again when the area is repainted. I could not check that by reading.
    Cost: about 5-20 ms each time it is drawn.
    Fix: save the 120x120 noise once as a small transparent PNG or WebP and use that file in `url(...)`. To check first: record a Performance trace with paint details while discards land.

13. **LOW** src/features/cards/EditorScreen.tsx:247 and 320, src/features/cards/validation.ts:14. The list view of the editor checks each hand more than once per render, and `unplayableReason(card)` checks the whole card in the urgent render, also while the player types the card's name.
    Cost: about 30-80 ms per key press in the name box, much less after item 7.
    Fix: `const refused = useMemo(() => (settled.hands.length > 0 ? unplayableReason(settled) : null), [settled]);`, still shown only when `card.hands.length > unfinished.length`, and keep the results of `handProblems` in a `WeakMap<CardHand, HandProblem[]>`.

14. **LOW** src/ui/table/prompt.css:19, src/ui/table/Timer.tsx:11. The countdown ring gets a new value every 200 ms and a 200 ms transition on `stroke-dasharray`, so it repaints in every frame for the whole call window.
    Cost: about 1-2 ms per frame, plus battery.
    Fix: remove `transition: stroke-dasharray 0.2s linear`. The ring then moves in five small steps per second.

15. **LOW** src/ui/table/Rack.tsx:57-66. When the rack is sorted, the loop measures a tile and starts its animation in turn, so the browser may have to recalculate styles for each of up to 14 tiles.
    Cost: about 3-8 ms at the first frame of the slide.
    Fix: in the loop only fill `places` and push `{ tile, dx, dy }` to a list; call `tile.animate(...)` for the list in a second loop.

16. **LOW** src/ui/theme/tile.css:41, src/ui/table/table.css:116. Dimmed tiles, and all rack tiles of a dead hand, use a CSS `filter`, which draws each tile to its own buffer first: up to 14 at once.
    Cost: about 2-5 ms per repaint of the rack.
    Fix: a dark layer instead of the filter: `.tile.is-dim::after, .is-my-hand-dead .tbl-rack .tile::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: rgb(0 0 0 / 0.35); pointer-events: none; }`. A dimmed tile that is also `is-match` already uses `::after` for its outline, so exclude it with `:not(.is-match)`.
