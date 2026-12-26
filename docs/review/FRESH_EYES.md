# Fresh-eyes test

First-time-player run of the app on 26 Dec 2026, dev server at commit `397eb4f`, installed Edge headless, touch, phone viewport 360x640 (plus 640x360, 390x664 and 390x844 where noted). Scripted taps, with every main screen checked by eye. I skimmed some scripts and file names to build the test driver, not to work out how to play. Screenshots are in `design/shots/fresh-eyes/`.

**Result: 0 HIGH, 5 MED, 10 LOW.** Nothing got stuck, crashed or logged a console error, and no rack was shown to the wrong player. The portrait game is in very good shape; landscape is the weak spot.

## Retest (ui v4)

26 Dec 2026, 23:45-23:57Z, `main` at `a3af02b` merged in. Only findings 1-4 and 15, at 360x640 and 640x360, coach on. Same steps as below, by eye and by checking which element is on top at points across each item.

**All five are fixed. No fix made anything worse. One LOW remains that my first report missed (16).** The findings below are kept as first written.

| Finding | Result | What I saw |
|---|---|---|
| 1. Discard pile, 360x640 | Fixed | With two of my groups and one of Walt's exposed, at 30 and 22 tiles left, the latest discard and its name are clear of the pile. The pile is still packed tightly, but tapping it opens a sorted, full-size list. The side racks no longer touch the turn line. `retest-1-pile-22left.png` |
| 2. Landscape turn line and own groups | Fixed | With two groups exposed, both and "Your turn" are fully visible. During play the coach is now a small "Hint" button; opened, it covers part of the discard pile but not the turn line or my groups. `retest-2-land-groups.png` |
| 3. Landscape call prompt | Fixed | The coach card moved to the top. The option name and the red warning line are fully visible. `retest-3-land-call.png` |
| 4. Landscape Charleston | Fixed | First pass and "Go again?": pass tracker, tray, arrow, names and buttons no longer overlap. `retest-4-land-vote.png` |
| 15. Landscape pop-up over the latest discard's name | Fixed | The pop-up now sits beside the name, over part of the pile. Seen with four discards. `retest-15-land-toast.png` |

### 16. LOW: landscape, a pop-up can cover the call prompt
- **Steps:** 640x360, finish the Charleston when the first discard is one you can call.
- **Seen:** the "Courtesy pass: ..." message covers "Discarded by Walt" and the small picture of the group while the 5-second call timer runs. The option name and both buttons stay clear. Seen once in this retest; the same overlap is in my screenshots from the first run, so ui v4 did not cause it. I did not time how long it stays.
- **Expected:** no pop-up over an open call prompt, or show it afterwards.
- **Shot:** `retest-16-toast-over-call.png`
- **Owner:** table (src/ui)

Not retested: the other LOW findings, two exposed groups at 360x640 with fewer than 22 tiles left during play, and three or more exposed groups.

## Findings

### 1. MED: discard pile collapses and hides the latest discard's name once two groups are exposed
- **Steps:** 360x640, default settings, vs bots. Call two pungs, then play until about 30 tiles are left in the wall (Walt also had a group exposed).
- **Seen:** the pile overlaps itself so tightly that most tiles are unreadable strips. The big latest-discard tile sits on top of the pile, and its label ("Walt discarded 8 Dot") is hidden behind the pile tiles. It stays that way to the end of the game. The side racks also run into the "Your turn" heading. Tapping the pile does nothing, so there is no larger view of it; the only fallback I saw is the "What happened" list in the menu.
- **Expected:** the last discard and its name always readable, and some way to see all discards.
- **Note:** with one exposed group the pile is tight but the label is fine (`pile-large-360.png`, `pile-390x664.png`). At 390x844 with two exposed groups and 46 tiles left it looks fine (`two-groups-390x844.png`); I did not see that size with a nearly empty wall.
- **Shots:** `pile-overlap-25left.png`, `pile-overlap-5left.png`
- **Owner:** table (src/ui)

### 2. MED: landscape table, the coach card covers whose turn it is and your own exposed groups
- **Steps:** coach on (the default), rotate to 640x360 during play, call two groups.
- **Seen:** the coach card sits over the turn line at bottom left; only the edge of its first letter shows. With two exposed groups, both are drawn directly behind the coach card, so none of my own groups can be seen. Checked in a second game by position: all six tiles were covered. With one exposed group it is visible beside the card, slightly covered.
- **Expected:** the turn line and my own groups stay visible, as they do in portrait.
- **Shots:** `land-own-groups.png`, `land-turn-hidden.png`, `land-table.png`
- **Owner:** table (src/ui)

### 3. MED: landscape call prompt, the coach card covers the call options
- **Steps:** as above, wait until a discard you can call.
- **Seen:** the coach card covers the option's name ("Pung") and the warning line under it. This is a five-second decision, so it matters.
- **Shot:** `land-call.png`
- **Owner:** table (src/ui)

### 4. MED: landscape Charleston, pieces overlap
- **Steps:** new game, rotate to 640x360 during the first pass.
- **Seen:** June's avatar covers the last step of the pass tracker; the coach card overlaps the three-tile tray; the Pass button covers the tray's edge and the arrow. On "Go again?" the Stop here button covers Rose's name and overlaps the explanation box. Everything can still be tapped, and the Charleston can be finished.
- **Shots:** `land-charleston.png`, `land-vote.png`
- **Owner:** table (src/ui)

### 5. MED: pass and play gives 5 seconds to claim a discard you cannot check
- **Steps:** Pass & Play, Ann and Bob plus 2 bots, default settings. Discard as Ann.
- **Seen:** "Does anyone want it?" shows for 5 seconds with every rack hidden, so Bob must remember his 13 tiles, decide and reach the phone in that time. If he taps "I want it, Bob" to check, he gets a handoff and then his rack, and can back out with "Never mind", which is good. Nothing on the prompt says that checking is free.
- **Expected:** a longer default or "Wait for me" for pass and play, and wording such as "Let me look, Bob".
- **Shot:** `claim-public-5s.png`
- **Owner:** table (src/ui) for wording; session flow (src/session) and app shell (src/app) for the default

### 6. LOW: "Pass on unseen" on the tile tray, "Pass 1 blind" in the coach
- **Steps:** play to the first Charleston's left pass, or the second's right pass.
- **Seen:** two names for one thing, a row of bare numbers 0 1 2 3, and no explanation on screen of what it does. The Rules page calls it a "blind pass". A newcomer will not know what the numbers are for.
- **Shot:** `blind-pass-wording.png`
- **Owner:** table (src/ui)

### 7. LOW: the gold button can contradict the coach
- **Steps:** reach "Go again?" with a decent hand; also any call the coach advises against.
- **Seen:** the coach says "Stop here" while "Go again" is the gold main button. Likewise "Call Pung" is gold while the coach says "Let this 7 Crak go". A beginner follows the gold button.
- **Shot:** `vote-gold-vs-coach.png`
- **Owner:** table (src/ui)

### 8. LOW: after a reload, "Since you last looked" replays the whole game
- **Steps:** pass and play, play a few turns, close and reopen the app, Resume, next handoff.
- **Seen:** the list starts again at "The tiles are dealt" and "Everyone passed three tiles right". It is too long for its box, so the last line and the "Got it" button are cut off until you scroll. Without a reload the list is short and useful.
- **Shot:** `recap-after-reload.png`
- **Owner:** session flow (src/session), table (src/ui)

### 9. LOW: a side player's exposed group is squashed and runs over the turn heading
- **Steps:** pass and play at 360x640; the left-hand player calls a pung, then take your next turn with the "Since you last looked" box open.
- **Seen:** the three tiles overlap into one narrow strip that touches "Your turn", and that player's face-down tiles are no longer drawn.
- **Shot:** `side-group-overflow.png`
- **Owner:** table (src/ui)

### 10. LOW: British spelling in an American game
- **Steps:** Tutorial list ("Recognise every tile"), lesson 2 ("Colours mean suits", "In a suit's colour"), Rules page ("Colours mean", "A coloured D").
- **Expected:** American spelling: recognize, color, colored.
- **Shot:** `british-spelling.png`
- **Owner:** tutorial (src/features/tutorial), app shell (src/app)

### 11. LOW: "1 hands"
- **Steps:** make a card with one hand, choose it, open Play vs Bots and look under the card picker.
- **Expected:** "1 hand", as My cards already says.
- **Shot:** `one-hands.png`
- **Owner:** app shell (src/app)

### 12. LOW: "Every rack is open" but the racks are drawn face down
- **Steps:** finish a game, tap "See the table".
- **Seen:** the heading says every rack is open, while the other three racks still show tile backs. The tiles are listed on the result screen.
- **Shots:** `pile-large-360.png`, `result-other-racks.png`
- **Owner:** table (src/ui)

### 13. LOW: landscape result, scores are below the fold
- **Steps:** finish a game at 640x360.
- **Seen:** the winning tiles fill the screen; the score table needs a scroll, and the card is simply cut off by the button bar.
- **Shot:** `land-result.png`
- **Owner:** table (src/ui)

### 14. LOW: hand editor has two keys for the same tile and no "Done"
- **Steps:** My cards, Type in a card, Add hand.
- **Seen:** "0" and "Soap" are both a White Dragon, with nothing saying when to use which. The only main button is "New hand", so with one hand to enter it is not obvious that Back is how you finish (it does save).
- **Shot:** `hand-editor.png`
- **Owner:** cards (src/features/cards)

### 15. LOW: landscape, pop-up messages cover the latest discard's name
- **Steps:** 640x360, wait for another player to call a tile.
- **Seen:** "Rose called 8 Bam from you for a kong" sits over the lower half of "2 Dot" under the latest discard, just when you need to decide about it. It clears by itself.
- **Shot:** `land-toast.png`
- **Owner:** table (src/ui)

## Journeys

| Journey | Outcome |
|---|---|
| 1. First run and solo game | Finished four games (two in portrait, two mostly or fully in landscape), each from Charleston through draws, discards and at least one call. A bot won all four. Next game deals and moves East on. Leaving mid-game, Resume, and the warning before replacing a saved game all work. Findings 1, 6, 7, 12. |
| 2. Pass and play, 2 people and 2 bots | Full Charleston and several turns each. For the first session (Charleston and about four turns) I logged the rack on every animation frame: it was empty on every handoff screen and between players, and never went from one player's tiles to the other's without a handoff. Reloading during a claim window did not show a rack either. Findings 5, 8, 9. |
| 3. Tutorial | Lesson 1 completed with its quiz (including wrong answers). Lesson 2 completed with its quiz. Lesson 6 (Calling a discard): all eleven steps, stopped at its quiz. Clear, resumes where you left off, and offers "Show me" after repeated mistakes. Finding 10 only. |
| 4. Cards | Looked at the bundled card, typed in a one-hand card, got a clear message while it was two tiles short, copied the link, opened it in a second tab, and dealt a game with the card. Findings 11, 14. |
| 5. Settings, stats, rules, online | No problems with dark theme, large tiles, bot speed, empty stats, the rules page, or creating a room with code and link. |
| 6. Landscape | Playable to the end, but findings 2, 3, 4, 13 and 15. |

## Not covered
- A real phone, iOS Safari, and the Android back gesture with a sheet open.
- "Copy as text", "Save as a file" and "Send link" in card sharing; adding the shared card from the second tab.
- Joining a room from a second device.
- Winning a game myself, a wall game, and stats with finished games in them.
- A pass-and-play game played to its result.
- The quiz of lesson 6, and lessons 3 to 5 and 7 to 10.
