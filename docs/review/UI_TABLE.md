# In-game screen review (src/ui/TableScreen.tsx, src/ui/table)

Found by reading, traced through src/session and src/engine; nothing was run. Pixel positions are worked out from the CSS for a portrait phone.
Items 1, 2, 5 and 6 share one cause (a new button appears under a finger that is still tapping) and one helper. Add it to `src/ui/table/context.ts`:

```ts
/** false for a moment after `key` changes: the second half of a double tap must not press what has just appeared. */
export function useSettled(key: unknown, ms = 400): () => boolean {
  const since = useRef(0);
  useLayoutEffect(() => { since.current = performance.now(); }, [key]);
  return () => performance.now() - since.current > ms;
}
```
Tests and walk scripts that click straight after a screen change will have to wait 400 ms.

1. **HIGH** src/ui/table/Handoff.tsx:38 (with Charleston.tsx:242, 228-229, Results.tsx:156). Pass-and-play: a double tap shows the next player's rack to the wrong person. `submit()` covers the rack and names the next player in the same tick, so "I'm Bob" (24-84 px from the bottom, full width) replaces "Pass 3 tiles" (12-62 px from the bottom) at once, and the second tap confirms the handoff. The same happens after the vote, the courtesy offer and "Next game".
   Fix, in `Cover`: `const settled = useSettled(index + reason);` and `onClick={() => { if (settled()) onReveal(); }}`.

2. **HIGH** src/ui/table/CallPrompt.tsx:104-112. Pass-and-play: a double tap on "Discard" closes the call window before anyone can answer. The public screen has no action bar, so "Nobody wants it" (14-62 px from the bottom, full width) lands exactly where Discard was, and the second tap calls `closeClaims()`. The other players never get to call the tile.
   Fix, in `ClaimButtons` (above the early return): `const settled = useSettled(snapshot.table.discards.length);`, then `onClick={() => { if (settled()) client.requestClaim(index); }}` and `onClick={() => { if (settled()) client.closeClaims(); }}`.

3. **HIGH** src/ui/table/Board.tsx:69, 198-201; Hud.tsx:38; describe.ts:135. Every game the app creates has `autoDraw: true` (src/app/newGame.ts:202, src/net/hostRoom.ts:219), but `view.legal` still holds 'draw' while the session waits to draw. So before every turn of a single or online player, "Tap Draw to take a tile" and a primary "Draw" button flash up for about 0.25-0.4 s (up to 0.8 s on slow). A player who goes for that button can hit "Discard", which replaces it in the same place; if a tile was already lifted, it is discarded without a question.
   Fix: add `autoDraw?: boolean` to `TableSnapshot` and `autoDraw: this.config.autoDraw` to `sharedSnapshot()` (localSession.ts:746); check that the guest's message parser keeps it. In Board and Hud use `const canDraw = snapshot.autoDraw ? null : legalOf(view, 'draw');`. In describe.ts:135 use `detail: snapshot.autoDraw ? 'Drawing' : 'Tap Draw to take a tile'`.

4. **MED** src/ui/table/Board.tsx:61, 74. A tile lifted before a call stays selected behind the call prompt. After "Call", the bar turns back into Sort / Card / Swap / Discard, with Discard enabled for that old tile where "Call" was. A double tap on "Call" therefore calls and at once discards a tile the player had only looked at. (This happens when the claim settles at once, which is usual when nobody else can use the tile.)
   Fix, after `const call = useCall();`:
   ```ts
   const calling = call?.tile ?? null;
   useEffect(() => { if (calling !== null) setSelected(null); }, [calling]);
   ```

5. **MED** src/ui/table/CallPrompt.tsx:74-90. When a call window opens, "Pass" appears without warning over Sort and Card (it covers the left half of the bar). A player reaching for "Card" while the bots play passes instead. The answer is final, and only a possible Mahjong asks for confirmation, so the call is lost.
   Fix, in `CallActions`: `const settled = useSettled(call.tile);` and wrap the three handlers, e.g. `onClick={() => { if (settled()) call.pass(); }}`.

6. **MED** src/ui/table/Charleston.tsx:226-250. At fast or instant bot speed the bots finish 0-225 ms after the player's own pass, so the second half of a double tap on "Pass 3 tiles" lands on the next step: it votes ("Stop here" / "Go again") or sends "Offer nothing" and gives up the courtesy pass. Neither can be undone.
   Fix: `const settled = useSettled(step);` above the early return on line 104; start `send` with `if (!settled()) return;` and guard both vote buttons the same way.

7. **MED** src/ui/TableScreen.tsx:81-88. On the public pass-and-play screen, every game event closes the open sheet, because the effect runs on each new `moment` while `viewer` is null. Menu > "The card", or a tap on a player's groups, shuts again at the next bot move, about a second later. The reverse also happens: with one player per device `viewer` never changes, so an open seat sheet survives "Next game" and shows a different player, since `sheet.seat` is a wind and the dealer has moved (online guests, when the host deals).
   Fix: keep only `setQuestion(null)` in that effect, with `[moment]`, and add:
   ```ts
   const asked = handoff !== null || snapshot.claimPrompt !== null;
   useEffect(() => {
     // A sheet that pauses the game stays: closing it here would leave the game paused with nothing to resume it.
     setSheet((open) => (open && PAUSING.includes(open.type) ? open : null));
     if (viewer === null) setSuggested(NO_TILES);
   }, [viewer, snapshot.gameNumber, asked]);
   ```

8. **MED, UNSURE** src/ui/table/poolFit.ts:30, table.css:64. Long games on small phones: rows never get closer than 42% of a tile, and nothing handles what does not fit, so the discards run over the latest discard and below the felt. My estimate for 360x640 with the coach's one-line hint, two own groups and one group across: about 55 px are left for the grid, enough for 3 rows of 11, so it overflows from about the 34th discard. With "Why?" open it is sooner. Estimated from the CSS, not measured.
   Fix: `.tbl-discards { overflow: hidden auto; }`, and in Pool.tsx, after `fit`, keep the newest in sight:
   ```ts
   useLayoutEffect(() => { if (grid.current) grid.current.scrollTop = grid.current.scrollHeight; }, [settled.length, fit.width, fit.pitch]);
   ```

9. **LOW** src/ui/table/Rack.tsx:119. A drag remembers the slot number it started from. If the rack changes during the drag (rearranging while the others finish passing: three tiles leave, three arrive and the rack re-sorts), the drop moves whichever tile now stands in that slot, and also turns off auto-sort.
   Fix:
   ```ts
   else if (current.over !== null) {
     const at = latest.current.slots.indexOf(tile);
     if (at >= 0 && at !== current.over) latest.current.onMove(at, current.over);
   }
   ```

10. **LOW** src/ui/table/Rack.tsx:108, 114-120. A tap that slides 9 px or more counts as a drag. Released over its own slot it does nothing, so a slightly shaky tap is ignored without any sign.
    Fix, in `finish` before the move branch: `if (current.over === from && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 20) { latest.current.onTap?.(tile); return; }`. `wasDragged` already swallows the click that may follow.

11. **LOW** src/ui/table/useTableEvents.ts:99. Pass-and-play: a player who claims a tile and loses it is never told why (R6.21). The window usually settles on the public screen, where `snapshot.view` is null, so `lost` is never set, and the note is then cleared.
    Fix: store the seat with the claim (`noteClaim(action.claim, action.seat)`, `claimed.current = { claim, seat }`) and use `describeLostClaim(claimed.current.claim, claimed.current.seat, event, names)` without the `snapshot.view` test. Toasts are hidden on a handoff screen, so if one follows directly, add the line to that player's next recap instead.

12. **LOW** src/ui/TableScreen.tsx:102-108. The claim is noted before it is sent and stays noted when it is refused. A call that arrives too late first shows the refusal, then "Bea was next in turn, so the tile is theirs", which is not the reason.
    Fix: let `noteClaim` accept `null`, and in the `!result.ok` branch add `if (action.type === 'claim') noteClaim(null);`.

13. **LOW** src/ui/TableScreen.tsx:99, Board.tsx:82-85. Online, `busy` stays set until the host answers, up to 8 s (guestRoom.ts:18). Every button looks enabled, but taps are dropped without a word. `discard` also clears the selection before it knows the result, so a dropped or refused discard loses the lifted tile.
    Fix: on line 99 `if (busy.current) { toast('Still sending your last move'); return false; }` (local games answer at once, so it only shows online), and in Board `const send = async () => { if (await act({ type: 'discard', seat: view.seat, tile })) setSelected(null); };`, called with `void send()`.

14. **LOW** src/ui/table/Sheets.tsx:55-73. Online guests see the "Bot speed" control whenever a bot is at the table, but `setSpeed` does nothing on a guest's device (remoteClient.ts:68), so the choice jumps back.
    Fix: `const bots = snapshot.canStartNextGame && snapshot.players.some((player) => player.kind === 'bot');` (`canStartNextGame` is false only for guests).

15. **LOW** src/ui/table/describe.ts:153, Seats.tsx:81, 88. "See the table" after a win says "Every rack is open", but the board still shows the other players' tiles face down.
    Fix: change the detail to `'See the result for everyone’s tiles'`.

16. **LOW** src/ui/table/Results.tsx:68, 111. Pass-and-play: `me` is whoever last held the phone. If that player won, the shared results screen says only "Mahjong!" without a name in the heading, while any other winner gets "Bob wins"; the last holder's score row is highlighted for everybody.
    Fix: line 68 `heading = names[win.winner] === 'You' ? 'Mahjong!' : ...`; line 111 `className={!passAndPlay && row.seat === me ? 'is-me' : undefined}`, taking `passAndPlay` from `useTable()`.

17. **LOW** src/ui/table/table.css:88-89. Two large own groups do not fit: the strip does not wrap and its tiles are 32 px. Two quints need about 342 px of the 336 px available on a 360 px phone; quint + sextet needs about 376 of 366 on a 390 px phone. The end is cut off, possibly the joker.
    Fix: inside `@media (orientation: portrait)` add `.tbl-mine.is-stacked:not(.is-crowded) .tbl-melds { --tw: min(32px, calc((100vw - 52px) / 12)); }`.

18. **LOW** src/ui/table/useCall.ts:37. House rule Blanks: a discard fetched back with a blank can be discarded again with the same tile id. A player who changed the group the first time gets that old choice back, possibly with tiles no longer on the rack, and "Call" is then refused.
    Fix: `const tiles = choice?.tile === tile && choice.tiles.every((id) => view.rack.includes(id)) ? choice.tiles : (options[0]?.tiles ?? []);`

19. **LOW** src/ui/table/Rack.tsx:198. While a tile is dragged up in the Charleston, screen readers hear "Let go to discard 3 Bam", although it is only chosen for the pass.
    Fix: add a prop `throwHint = 'discard'`, use `Let go to ${throwHint} ...`, and pass `throwHint="choose"` in Charleston.tsx:210.
