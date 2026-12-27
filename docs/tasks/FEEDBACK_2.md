# Owner feedback round 2 (2026-12-27)

The owner played the live build on his phone. Three small jobs. Each owner works on their own branch: `git merge main` first,
commit there, verify, and message the CEO "<job> done" with the report format in docs/TEAM.md. 8 GB laptop: one heavy command at a time,
one browser at a time, close it afterwards.

## Job 1: SNARE (Sound session)
Owner's words: "the brushed snare in the soundtrack is way off beat, i think that the brush reaches its highest volume at a weird
almost half-beat from when you are probably trying to trigger it."
- The brush sample swells slowly, so its loudest point lands late. Fix it properly: measure where the peak/onset of each percussion voice
  actually lands in the rendered audio against the beat grid, then either use a percussion voice with an immediate attack (a brush tap, rim,
  closed hat, shaker) or start slow-attack voices early by their measured rise time. Check every instrument in the loop the same way, not only the snare.
- Verify by numbers since you cannot hear it: onset/peak positions against the grid, within about 15 ms for percussion, and that the loop
  point still joins cleanly. Put the measurement table in design/sounds-preview/music.md and re-render the WAV preview.
- If the result is at all doubtful, prefer simpler and steadier: a soundtrack with a plain, tight rhythm beats a clever one that drifts.

## Job 2: RESUME (Pacing session)
Owner's words: "I don't think there is any way to resume a bot game... after you exit to menu and hit play vs bots the only option is to
make a new game, and it warns you 'are you sure you want to abandon the game in progress' but there is no actual way to resume."
- Reproduce it in the browser the way he did it (solo game vs bots, table menu, leave to the home screen, then look for a way back in).
  Find out whether a resume control exists and is just not visible/obvious on a 360-390 px phone, or whether it is missing or broken in this path.
- Make it impossible to miss: a prominent "Continue game" as the first action on Home whenever a saved game exists (with a line of what it is,
  for example "vs 3 bots, your turn, 62 tiles left"), and the abandon warning must offer "Continue that game" as well as "Start a new one" and Cancel.
  Same for pass-and-play saves.
- Add or extend the e2e flow so it follows the owner's exact path, and a unit test for the Home state.

## Job 3: CARD-RACK (Pins session)
Owner's words: "when we hit the 'card' button the card window goes down over the table but it keeps your own hand visible, so you can easily
compare your hand to the card."
- In portrait, the open card covers the table (opponents, discards) but stops above the player's rack: both rack tiers and the player's own
  exposed groups stay visible underneath it. The rack should stay usable for rearranging and Sort while the card is open; decide what happens to
  the action bar and say what you chose. The card must still scroll, filter and pin comfortably in the remaining height.
- It must stay correct when a call prompt or the player's turn arrives while the card is open, in pass-and-play (never show a rack across a
  handoff), in the tutorial lessons, in landscape (choose the best arrangement, for example card beside or above a single-row rack) and in dark and legible modes.
- Verify in the gallery and the real app at 360x640, 390x844 and 844x390; save screenshots as design/shots/card-rack-*.png. Run e2e/solo.mjs.

## Job 4: NO-ADVICE (Hints session)
Owner's words: "when a call was available and hints were turned off but the call didn't fit a hand on the card I got the option to call but
there was a big 'Careful: this group fits no hand on the card' warning. If playing a call that makes you lose is legal, then there shouldn't
be a warning against it if hints are off."
- With hints off the game gives no advice. Remove that warning unless hints are on for this player in this game (use the existing HintsContext;
  do not ask the "Turn on hints?" question from here).
- Then audit the whole table UI, the Charleston screens, the call prompt, joker swap and the result flow for anything else that judges or
  recommends a move while hints are off: warnings, "careful" notes, suggested tiles, pre-selected best options, highlighted "useful" tiles,
  confirmations that only appear for bad moves. Gate each clear case of advice behind hints the same way.
- Do NOT change things that are rules or plain mechanics (a button that is disabled because the move is illegal, the call prompt appearing
  when a call is legal, the countdown). List borderline cases in your report instead of changing them, one line each, so the owner can decide.
- Tutorial lessons keep their own guidance. Add tests for the gate; run e2e/solo.mjs.

## Job 5: REVIEW-CALIBRATION (Review session)
Owner's words: "I think the game review mechanic is broken. I literally made random moves through a whole game and it said 17 out of 25
moves were 'Best'."
- Reproduce first: add a random player (uniformly random legal Charleston passes, discards and call decisions) to the calibration test and
  measure its score and rating counts over 30+ games next to Beginner, Intermediate and Expert. Find out why random moves earn "Best":
  a real bug (the played move compared with itself, the wrong seat or step replayed, a rating threshold in the wrong units), or a judge that is
  too coarse (for example it only looks at "N away", so most discards tie), or a tolerance that is too wide. Say which in your report, with numbers.
- Fix the cause. Requirements after the fix:
  - A random player must score clearly below Beginner (aim: average under 45, and under about a quarter of its decisions rated "Best").
    Expert stays high, Intermediate and Beginner keep their order. The calibration test must fail if random ever rates above Beginner.
  - "Best" must mean the choice mattered and the player found it. When several moves are honestly equivalent, do not hand out a star: show a
    neutral rating (for example "Fine: no real difference") that neither raises nor lowers the score much, so the score is driven by decisions that mattered.
  - The judge has to separate moves that the "N away" count cannot: tiles still live, how many hands a tile serves, hand value, keeping
    flexibility early, jokers, pairs that cannot use jokers, safety late in the game. Throwing a joker or breaking a made group must never be "Best".
  - Random Charleston passes and random calls (calling a group that fits no hand, passing a call that wins) must be rated as the mistakes they are.
- Keep analysis fast on a phone (about 1 s for a game, no long pauses). Re-run e2e/review.mjs. Put the before/after table in your report.
