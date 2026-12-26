# Copy and accessible-name review (src/app, src/ui, src/features, src/net)

Read-only review; nothing was run. Paths are relative to the repo root.

1. **HIGH** src/ui/table/Charleston.tsx:140. With 3 blind tiles chosen, nothing is left to pick (limit 0, tiles 0), so the message reads "Choose no for Rose". Fix: add a branch before it: `else if (blind === 3) message = <>Passing three on to <b>{receiver}</b> unseen</>;`

2. **MED** src/ui/table/describe.ts:63. Swapping on your own group logs "You swapped 3 Bam for a joker in an own group". Fix: replace `'an own group'` with `names[event.seat] === 'You' ? 'your own group' : 'their own group'`.

3. **MED** src/features/tutorial/coach/advice.ts:196, 198 (and the why at 199). The coach says "Ask for 0." / "Ask for 2.", but the buttons say "Offer nothing" / "Offer 2 tiles". Fix: "Every tile helps you. Offer nothing."; "... Offer ${n}."; why: "... so offering more costs nothing."

4. **MED** src/features/tutorial/coach/advice.ts:184. The hint ends "Continue.", but the button is "Go again". Fix: "Still scattered? Go again for more chances." and "It’s close, but three more passes could help. Go again."

5. **MED** src/features/cards/HandEditor.tsx:268. The toggle shows "closed" / "open"; the rest of the app says "concealed" / "exposed", and its own aria-label does too. Fix: `{hand.concealed ? 'concealed' : 'exposed'}`, widening .cards-xc (48px, cards.css:171) to fit.

6. **MED** src/features/cards/HandEditor.tsx:85 and 286-294. A literal suit and a placeholder look identical in the group strip (Bam = 1st, Crak = 2nd, Dot = 3rd), and the button's accessible name is only the digits, so a player cannot tell a "Bams only" group from "first suit". Fix: print the suit on literal groups (`222 Bam`), and give each button `aria-label={\`Group ${i + 1}: ${look.text}, ${suitName}\`}` using the names in COLORS.

7. **MED** src/ui/table/results.css:18 (markup Results.tsx:17-27). The winning hand on the results screen shows its suit grouping by colour only; the card view also underlines suits 2 and 3 (CardView.css:108). Fix: add `text-decoration: underline solid 1px; text-underline-offset: 3px` to `.tbl-notation .is-suit2` and `text-decoration: underline dotted 2px; text-underline-offset: 3px` to `.is-suit3`.

8. **MED** src/app/components/ErrorBoundary.tsx:62. The raw `error.message` (e.g. "Cannot read properties of undefined") is shown to players. Fix: delete the line (componentDidCatch already logs it), or replace it with "If this keeps happening, reload the app."

9. **MED** src/engine/state.ts:88, reaching players through the toast at src/ui/TableScreen.tsx:105 (outside the four folders). A late tap can show "That is not possible now (phase: draw)." Fix: `'It is too late for that now.'`; also engine/play.ts:185 "That call window is already closed." -> "Too late: that discard can no longer be called."

10. **MED** src/net/peer.ts:21-23. The connection error says "would need a relay server (TURN), which this app does not have". Fix: "Your two phones could not connect to each other. Some office, school and mobile networks block this. Try the same Wi-Fi, or switch to mobile data."

11. **MED** Bot speed, majority "Slow" (Settings, New game, Lobby.tsx:391). Deviation: src/ui/table/Sheets.tsx:66 "Relaxed". Fix: label `'Slow'`.

12. **MED** The same settings have different names in Settings and in the in-game sheet (src/ui/table/Sheets.tsx). :81 "Automatic" -> "System"; :87 "Large print tiles" -> "Large tiles" (hint "Bigger tiles with bold numbers"); :88 "Corner marks" -> "Corner labels" (hint "Small numbers and letters on tiles"); :91 "Less motion" is Settings' "Animation: Off" (Settings.tsx:65), so rename it "Turn off animation".

13. **LOW** "call" is the majority verb; "claim" is used in src/features/tutorial/lessons/basics.ts:103, lessons/play.ts:56, 87, 145, 157, 177 and coach/advice.ts:118. Fix: claim/claimed -> call/called (play.ts:157: "Call the winning tile and see what it pays.").

14. **LOW** "discard" is the majority verb; "throw/thrown/thrower" appears in src/app/screens/Rules.tsx:186, 242; src/ui/table/outcome.ts:47 ("Threw the tile ×2"); RulesSummary.tsx:34; features/tutorial/coach/advice.ts:241, 263-268; coach/memory.ts:150, 158, 216, 220, 249, 254, 257; lessons/play.ts and wisdom.ts throughout. Fix at least the payment wording: "Discarder pays", "Discarded the tile ×2", "Whoever discarded the winning tile".

15. **LOW** Self-drawn win has four names: "Drew it yourself" (Rules.tsx:205, 211), "Self-drawn" (outcome.ts:48), "self-pick / self-picked" (lessons/wisdom.ts scoring steps and check), "completed the hand yourself" (Results.tsx:50). Fix: use "self-picked" in outcome.ts ("Self-picked ×2") and add "(self-picked)" after "Drew it yourself" in Rules.

16. **LOW** "Mahjong" capitalisation: src/app/screens/Home.tsx:50 shows "2 mahjongs". Fix: `plural(stats.gamesWon, 'win')`, matching the Stats screen's "Wins".

17. **LOW** Call-timer "no limit" is "Wait for me" in src/app/labels.ts:11 but "No limit" in src/net/ui/Lobby.tsx:405. Fix: Lobby label "Wait for me".

18. **LOW** src/app/screens/Stats.tsx:32 and 105 say "money tally", but the app counts points everywhere else. Fix: "your points" and title "Scores by sitting".

19. **LOW** "My Cards" (src/app/screens/Home.tsx:102, comment in newGame.ts) vs "My cards" (features/cards/LibraryScreen.tsx:96). Fix: Home "My cards".

20. **LOW** Plurals in accessible names: "1 earlier discards" (src/ui/table/Pool.tsx:39), "1 concealed tiles" (Seats.tsx:26, 73), "1 exposed groups" (Seats.tsx:73), "1 seconds left" (Timer.tsx:18). Fix: add the `s` only when the count is not 1.

21. **LOW** src/ui/table/describe.ts:45. "so you must pass three own tiles". Fix: "Everyone passed blind, so ${who(...)} must choose three tiles from their own rack" ("your own rack" for You).

22. **LOW** src/ui/table/Sheets.tsx:244. The title "Swap for a joker" is also used when only a blank swap is offered. Fix: `title={owners.length === 0 && blanks?.blanks.length ? 'Swap a blank' : 'Swap for a joker'}`.

23. **LOW** src/ui/table/Board.tsx:196. The action-bar button "Joker" does not say what it does. Fix: `label="Swap"` in both cases.

24. **LOW** src/ui/table/Hud.tsx:54. When the wall is tappable to draw, its name is only "99 left in the wall". Fix: `aria-label={\`Draw a tile, ${wallCount} left in the wall\`}` on that button.

25. **LOW** src/ui/cardview/CardView.tsx:144-149. `aria-label` on a plain span is often ignored, so screen readers hear "C" or "X"; EditorScreen.tsx:327 has no label at all. Fix: `<span aria-hidden="true">C</span><span className="ui-sr">concealed</span>` (same for exposed) in both places.

26. **LOW** src/features/tutorial/Visuals.tsx:27. In lesson tile groups the "still needed" tiles are marked only by fading. Fix: `<Tile kind={kind} size="xs" hint={missing ? 'needed' : undefined} />`.

27. **LOW** src/features/cards/EditorScreen.tsx:339-344. Every row's arrows are named just "Move up" / "Move down". Fix: `label={\`Move hand ${i + 1} up\`}` and `down`.

28. **LOW** src/net/ui/Lobby.tsx:284. Several buttons are all named "Remove". Fix: add `aria-label={\`Remove ${player.name}\`}`.

29. **LOW** src/net/ui/net.css:115-116. The invitation-link input is 14px, so iOS zooms the page when it is tapped. Fix: `font-size: 1rem`.

30. **LOW** src/features/cards/shape.ts:96, 117-160, 222. Import errors read like code: "Unknown tile type", "Bad group size", "Bad hand value", "A hand has a bad id". Fix: in decodeCode (share.ts:139) show "This card file is damaged or was not made by Fourth Seat." and log `parsed.error`, keeping only the "newer version of the app" message as is.

31. **LOW** src/card/validate.ts:272 (outside the four folders, shown in the card editor). "This is the same hand as hand 17 on the card" counts across the whole card, but the editor numbers hands per section. Fix: name the hand by section and position ("same as hand 3 in 2468").
