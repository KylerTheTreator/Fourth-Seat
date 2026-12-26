# Content review: what the app tells the player

Reviewed at bc0b5a0, by reading only (nothing was run). Paths are from the repository root. "UNSURE" marks points that could not be settled from the files.

1. **HIGH** src/features/tutorial/coach/advice.ts:61-64 (used at 113, 142, 173, 214, 309, 331, 350); src/features/tutorial/coach/memory.ts:186-189, 213; src/features/tutorial/coach/Coach.tsx:54. The coach names a hand with `handText(hand)`, which prints the *sample* digits and winds of an "any" hand (the lowest that fit). A player collecting 5-6-7-8 Bams is told "You are 3 away from 111 2222 3333 444. You need two 6 Bam...", and after winning "Mahjong! 111 2222 3333 444"; an "any wind" group reads "NNNN" when the plan is Wests. A beginner will collect 1s to 4s. The "any numbers" note is not shown either. Fix: name the version of the hand that was actually worked out; both results carry it, with groups in card order (`HandAnalysis.variant.groups`, `WinMatch.groups`).
   ```ts
   // read.ts
   const glyph = (k: TileKind, zero: boolean) => (zero ? '0' : /^[1-9]/.test(k) ? k[0] : k.length === 2 ? 'D' : k);
   export const planText = (hand: CardHand, groups: readonly { kind: TileKind; size: number }[]): string =>
     groups.reduce((s, g, i) => s + (i && !hand.groups[i].joined ? ' ' : '') + glyph(g.kind, hand.groups[i].tile.t === 'zero').repeat(g.size), '');
   ```
   Use `planText(hand, t.variant.groups)` in targetOf, usesOf, standing, whyPass, adviseVote, the claim hints and memory.ts `textOf`; `planText(hand, wins[0].groups)` for K1; `planText(hand, result.match.groups)` in endHint. In Coach.tsx print `t.name` instead of the bare HandNotationLine, with `<small>{handNote(hand)}</small>` under it.

2. **HIGH** src/features/tutorial/Visuals.tsx:91 (legend: "D" = "any Dragon"), src/features/tutorial/lessons/basics.ts:99, src/app/screens/Rules.tsx:90-91. On the card a **coloured** D is the dragon that matches that colour's suit; only a black D with the note "any dragon" is free. The practice card has matching-dragon hands (even-parade, run-tail, wind-crossing, like-dragons), and the engine accepts no other dragon there (src/card/compile.ts:135), so the legend leads a player to build a hand that is not Mahjong. Fix:
   - Legend: `['D', 'Dragon. In a suit’s colour: the one that matches that suit. In black: see the note']`.
   - basics.ts:99: "...On the card, **D** is a Dragon: printed in a suit’s colour, it must be that suit’s own Dragon. **N E W S** are winds, and **0** means Soap."
   - Rules.tsx: "**D** a Dragon. A coloured D is the Dragon that matches that suit (Green for Bams, Red for Craks, Soap for Dots); a black D follows the note beside the hand."

3. **HIGH** src/ui/table/Sheets.tsx:44. "Leave the table" says "The others play on without you" in every game with online guests, but when the **host** leaves, the room closes and the game ends for everyone (src/app/screens/TableRoute.tsx onExit -> endGame -> dispose -> HostRoom.close, src/net/hostRoom.ts:264, 278). No question is asked first. Fix:
   ```ts
   const hosting = !saved && snapshot.players[snapshot.perspective].kind === 'human';
   // hint:
   saved ? 'Your game is kept, so you can come back to it' : hosting ? 'You are the host: this ends the game for everyone' : 'The others play on without you'
   ```

4. **MED** src/features/tutorial/coach/advice.ts:114 and 124. Whether you are waiting for one tile is tested with `r.tiles.length % 3 !== 2`. That fails when your exposed tiles total 5, 8 or 11 (a quint; two kongs; pung, kong and kong): between turns the rack is then 8, 5 or 2 tiles. The player who is one away then gets no "One away! Watch for..." but "You may call a discard when it completes a group of 3 or more". That is wrong: any winning tile may be called, even for a pair. Fix: line 114 `if (first.distance === 1 && r.tiles.length + r.exposures.reduce((n, e) => n + e.size, 0) === 13) {`; line 124 start with `first.distance === 1 ? 'The tile that completes your hand can be called from any discard, even for a single or a pair.' : `. memory.ts:165 uses the same % 3 test for "Nice! Now N away"; compare the total with 14 there.

5. **MED** src/features/tutorial/lessons/play.ts:90 (lesson 6) and src/app/screens/Rules.tsx:155. Neither says that the call window closes by itself: after 5 seconds by default (src/shared/settings.ts:37), and no answer counts as a pass. The lessons run without a clock, so a new player loses a first real call without knowing why. Fix: add a step after line 90: "In a real game a countdown shows how long you have to call. When it runs out, you pass. You can change the time in **Settings**." Rules.tsx:155: "Only the latest discard can be called, and only until the countdown ends. No answer counts as a pass."

6. **MED** src/features/tutorial/lessons/play.ts:90. "Calls need 3 or more matching tiles, or Mahjong" reads as three in your own hand; you need two plus the discard, and Jokers count. Fix: "To call for a group you need at least two tiles from your rack, matching tiles or Jokers, to go with the discard. If two players want a tile, Mahjong wins; otherwise the next in turn gets it."

7. **MED** src/features/cards/SyntaxHelp.tsx:80-83. `11~ 22^` is given as "two separate any numbers", but a marked digit means placeholder + digit - 1 (src/features/cards/quickEntry.ts:44). So `22^` is a pair of y+1: that hand can never use a 1 there, and `[y 2 4]` would allow 3s and 5s, not 2s and 4s. Fix: change the code to `11~ 11^` and the text to: "two separate “any” numbers in one hand. Write both with the digit 1: ~ marks the first, ^ the second (2~ means one more than the first). Limit them with [x odd] or [y 2 4]".

8. **MED** The words for X hands suggest that you *must* expose: Visuals.tsx:91 "X / C: exposed / concealed"; Coach.tsx:56 "3 away, exposed" (also when nothing is exposed yet); src/ui/cardview/CardView.tsx "Exposed: you may call for groups." and the aria-label "exposed"; SyntaxHelp.tsx:71; HandEditor.tsx:268 "open/closed". X hands may be won with nothing exposed (R8.3). Fix: legend "X: may show groups. C: concealed, call only to win"; Coach "may call" / "concealed"; CardView "X: you may call for groups." and aria-label "may be exposed"; SyntaxHelp "may be exposed (X) or concealed (C), and the points"; HandEditor "may call" / "concealed".

9. **MED** src/features/tutorial/coach/memory.ts:256. "5 Dot hasn’t shown much. There’s some risk." is also used when a player with one exposed group may want the tile (read.ts:89), even if several copies have already been thrown. The line is then false. Fix: `` text: `There’s some risk in throwing the ${kindName(kind)}.` ``; the reason already comes from riskReason.

10. **MED** src/features/tutorial/lessons/wisdom.ts:28. The "After three games" table cannot happen under the payments just taught. You +100 (East threw it, as in lesson 8), then you −25 as another player wins on East’s discard, then a wall game gives East −100, West **+75**, North **−50**; the lesson shows West +50, North −25. A learner who checks the sums gets confused. Fix: West '+75', North '−50'.

11. **LOW** src/features/tutorial/lessons/play.ts:177 "any tile can be claimed to win" and src/app/screens/Rules.tsx:163 "For Mahjong: any tile that finishes your hand". A discarded Joker cannot be claimed even to win (R6.3). play.ts:177 also says "Mahjong beats every other call", but a nearer player's Mahjong beats yours. Fix: "Mahjong beats any call for a group, and you may claim any discard except a Joker to win, even for a pair. If two players call Mahjong, the next in turn wins." Rules.tsx: "any discard, except a joker, that finishes your hand".

12. **LOW** src/features/tutorial/lessons/basics.ts:16. "There are four of every tile" is wrong for the Flowers and Jokers on screen (eight each). Fix: "There are four of each numbered tile."

13. **LOW** src/features/tutorial/coach/memory.ts:162. "You may still call the very last tile" can be read as the last tile of the wall. Fix: "You may still call the one tile that completes your hand."

14. **LOW** src/features/tutorial/coach/advice.ts:115-118. `winningTiles` covers every hand on the card, but the text says all the listed tiles complete the first target and pay its value. Fix: start the why with "Your closest hand is ${name}, worth ${first.value}. You can claim a winning tile from any discard, whoever’s turn it is."

15. **LOW** src/features/tutorial/coach/advice.ts:268. "Every X is in sight, so nobody can use it": the copy you throw can still be claimed, as someone's winning single or with two Jokers for a pung. Fix: "You can see every other ${name}, so it is unlikely that anyone is waiting for it."

16. **LOW** src/features/tutorial/coach/memory.ts:146. "Their exposed groups fit no hand that can still be made" is also shown when the hand died from a false Mahjong (Strict Mahjong). Fix: if `view.seats[died].dead!.reason === 'false-mahjong'` use "They called Mahjong without a winning hand. They still pay the winner."

17. **LOW** src/features/tutorial/coach/read.ts:46-61 (hints H0, H6) and src/ui/table/Sheets.tsx:141 ("not possible" on the card). With the Blanks house rule a discard can be fetched back and the engine skips the "tiles are gone" test (R10.3), but the coach and the card still say hands "can’t be finished". Fix: when `view.rules.blanks > 0`, leave the discards out of both lists of dead tiles.

18. **LOW** src/features/tutorial/lessons/wisdom.ts:57. "A hand also dies if the tiles it needs are all gone" contradicts the check question at line 67: without exposed groups a hand never dies. Fix: "Once you have shown groups, your hand also dies if the tiles needed to finish are all gone. Before you call, check you can still finish."

19. **LOW** src/features/tutorial/lessons/wisdom.ts:62. "Here the Mahjong button only appears when you truly have it" is not true with this app's own Strict Mahjong rule on. Fix: "In the standard game the Mahjong button only appears when you truly have it. With the **Strict Mahjong** house rule, a false call kills your hand!"

20. **LOW** src/features/tutorial/lessons/play.ts:47. "After your turn ends you hold 13 tiles" is only true if exposed tiles are counted, which the learner meets one lesson later. Fix the explanation: "Thirteen between turns, fourteen during your turn. Groups you have shown on the table count too."

21. **LOW** src/features/tutorial/lessons/play.ts:141. "A Flower or a 4 Bam now wins" leaves out that drawing or swapping for another Joker wins as well. Fix: "So a **Flower or a 4 Bam** now wins (and so does another Joker, if you draw one)!"

22. **LOW** "The lower number wins" for the courtesy pass (src/features/tutorial/lessons/charleston.ts:75 and 88, src/app/screens/Rules.tsx:139) sounds like a contest. Fix: "you both swap the lower of the two numbers". Also advice.ts:196-198 says "Ask for 2" while the button says "Offer 2 tiles": use "Offer".

23. **LOW** src/ui/table/Charleston.tsx:190. "Pass on [tiles from East] unseen" with buttons 0-3: "pass on" can mean "decline". Fix: "Send on this many <span>tiles from {giver}</span> without looking".

24. **LOW** src/ui/table/CallPrompt.tsx:66. In Strict Mahjong `canMahjong` is true for every discard (useCall.ts:60), so "You can only take it for Mahjong" also appears when the tile does not win, which invites a call that kills the hand. "Nothing on your rack can take this tile" is also unclear. Fix: in strict mode "You cannot make a group with it. Call Mahjong only if it completes your hand"; for the other text "You can’t use this tile: a group needs two matching tiles or jokers from your rack".

25. **LOW** src/ui/table/RulesSummary.tsx:26-31. The in-game summary always describes the second Charleston, blind pass and courtesy pass, also when they are switched off for this game, and never mentions rules that are on (hot wall, blanks, strict, seven pairs). It also leaves out the second cause of a dead hand. Fix: read `snapshot.table.rules`, show those sentences only when the rule applies, list the changed house rules, and add "or if the tiles it needs are gone" to Dead hands.

26. **LOW** src/app/screens/Rules.tsx:236-254. The House rules topic does not explain three of the options on the setup screen (NewGame.tsx:261-267): "Call dead hands yourself", "Dead-hand jokers" (on by default) and "East stays after a wall game". Fix, add: "**Call dead hands yourself**: dead hands are not marked; open a player’s groups to challenge them.", "**No dead-hand jokers**: jokers in a dead hand cannot be exchanged.", "**East stays**: after a wall game the same player is East again."

27. **LOW** src/app/screens/NewGame.tsx:246. Hot wall: "Late winning discards pay for everyone" does not say who pays, or that the tile must be new to the table. Fix: "Near the end, whoever throws a winning tile not seen before pays for all three".

28. **LOW** src/ui/table/describe.ts. Line 45 "must pass three own tiles" -> "must pass three of their own tiles" ("your own" for You). Line 63 "in an own group" -> "in their own group" ("your own group" for You).

29. **LOW** src/features/tutorial/coach/advice.ts:334. "exposing early tips your plan" is not idiomatic. Fix: "You can call, but exposing early gives away your plan. Maybe wait."

30. **LOW** src/features/tutorial/coach/advice.ts:61-64, 214, 309. A Seven pairs win has no card hand, so the text reads "That’s Mahjong! your hand, worth 50." Fix: use "Seven pairs" when `handId === ATOMIC_HAND_ID`. memory.ts:214 likewise says "the hand".

31. **LOW, UNSURE** Copying the official card. src/card/practiceCard.ts says every hand is our own invention, but its section names (2468, Any Like Numbers, Addition, Quints, Consecutive Run, 13579, Winds – Dragons, 369, Singles & Pairs) are the League card's usual ones. Some patterns, such as "111 22 3333 44 555" (run-ladder, and Little Ladder in src/features/tutorial/card.ts:32) and the help examples "FF 1111b 2222 3333c" and "111 222 3333 4444" (SyntaxHelp.tsx:36, 47), look like lines from past cards. I had no card to compare with. Fix: have someone who owns recent cards compare the practice card, and use practice-card hands as the help examples. No claim of affiliation was found in the files read; Settings.tsx:122 has a clear disclaimer.
