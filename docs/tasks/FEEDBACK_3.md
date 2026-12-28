# Owner feedback round 3 (2026-12-28)

Two jobs, two owners, each on their own branch: `npm ci`, work, commit, verify, and message the CEO "<job> done" with the report format
in docs/TEAM.md. 8 GB laptop: one heavy command at a time, one browser at a time and close it afterwards. Never read or touch private/.
The owner is away: decide, note it, keep going. Running e2e rewrites tracked screenshots in design/shots: restore them with
`git checkout -- design/shots` unless you mean to update them.

## Job A: CALL-FLOW (calling a discard, and what the speed setting means)

Owner's words:
"When a 'Call' is available, don't automatically prompt the user to call. The call button should always be there during the main phase
of the game. Once you press the call button it should prompt you for pung quint etc depending on whats possible, and also give you a
window of time to say nevermind and return the piece to the board.
The 'Speed' setting on the bots should apply to how much time the user has to call before the next person starts their turn. The bots
should always draw and discard as fast as possible. Then the discard sits there for a length of time depending on the setting to give the
user a chance to call. The settings should be like 2 seconds for fast, 5 seconds for normal, 10 seconds for slow, and also there should
be a no limit setting. User can also press a 'pass' button at any time to speed it along."

This is how the game is played at a real table (you speak up for a discard before the next player takes their turn, and you may change
your mind until you have shown tiles), and it fits the owner's rule that the game gives no advice while hints are off: a prompt that
appears only when a call is possible is advice. Decisions by the CEO:

1. **Scope.** Solo against bots and online play. Pass-and-play keeps its private per-player claim screens as they are.
2. **No prompt of any kind.** No call prompt, no "you may call" sound, no highlight, no badge, and above all no difference in timing or
   layout between a discard the player could call and one they could not. (With hints agreed and on, the coach may still mention it.)
3. **Buttons.** During the play phase the action bar always shows Call and Pass. They are live while another player's discard is waiting
   and look inactive otherwise (own turn, own discard), without changing the layout.
4. **Pressing Call** stops the clock for the whole table, lifts the discard toward the player, and shows what can legally be made with
   it from the player's rack: Pung, Kong, Quint, Sextet (with the choice of tiles and jokers, nothing pre-picked while hints are off) and
   Mahjong when that is legal, following the existing strict-Mahjong setting. If nothing can be made: one plain line ("You can't call
   that tile") and back. **"Never mind"** puts the tile back and the wait goes on with what was left of it, but never less than 2 seconds.
   Once the player confirms the tiles to show, it is final, as at a real table. Online only: the chooser itself is capped (about 20 s)
   so one player cannot freeze the table; when it runs out it counts as "never mind".
5. **One setting, "Time to call":** Fast 2 s, Normal 5 s (default), Slow 10 s, No limit. It replaces the speed setting, the call-time
   values and "Wait for me" in Settings, new-game setup and the in-game menu. Migrate stored values: fast, normal, slow map across;
   an old "Wait for me" does NOT become "No limit" (they now mean different things): use the speed value.
6. **Bots draw and discard at once.** Keep only a short fixed beat so the eye can follow each move (about 0.3 to 0.4 s, identical for
   every bot and every decision, so timing never tells anything). The thinking pauses that follow a bot's decision difficulty (added
   with the human-like bots) are switched off for play; bots also pass at once in the Charleston. Leave the bots' decision code alone.
7. **The wait.** After every discard by another player the tile sits for the full time with a visible countdown, whether or not this
   player could call it. Pass ends it at once. "No limit" waits for Pass or Call. After the player's own discard there is no wait: bots
   decide at once. Other players' calls are shown when the wait ends, and who gets the tile follows the rules as now (Mahjong first, then
   turn order). When the player is next in turn the same wait applies before their draw; say in your report how the draw then happens.
8. **Online.** The host's setting is the wait; it ends early once every human has passed.
9. **Everything that depended on the prompt:** the tutorial lessons that teach calling (they may point at the Call button: lessons keep
   their own guidance), the coach, e2e/player.mjs and the e2e flows, sounds (drop the "you may call" cue; keep the last-seconds ticks),
   the review (missed calls must still be judged), docs/RULES.md timing rules, the in-app Rules text and the Settings descriptions.
10. **Verify** in headless Edge on the production build at 360x640 and 390x844: by stopwatch, the wait is 2 / 5 / 10 s and unlimited;
    a callable and a non-callable discard look and time identically; Call, choose, never mind, tile returns and the wait resumes; Call
    and confirm exposes; Call with nothing possible; Pass ends the wait; a bot's call appears only after the wait; Mahjong on a discard
    through Call. Then typecheck, npm test, build, npm run e2e, node e2e/review.mjs. Screenshots to design/shots/call-flow-*.png.

Note: another session (Job B) is changing how the card panel is sized at the same time (src/ui/table/CardSheet.tsx, cardpanel.css).
Stay out of those two files where you can, and `git merge main` before your final report.

## Job B: CARD-SLIDE (resize the card panel by sliding)

Owner's words: "can you make the 'Card' dropdown slidable or have a second toggle for it? it would be cool to be able to slide it up a
bit during the main phase of the game so you can see the recent discard, the card, and your own tiles all at once."

- The open card panel gets a grab handle on its bottom edge. Dragging it changes the panel's height continuously between a small size
  (header, filters and about two hands) and today's full size (ending above the player's own groups and rack). It settles on release;
  give it two natural resting sizes, full and a shorter one that leaves the latest discard and the middle of the table in view, and let a
  tap on the handle switch between them (that is the "second toggle"). Remember the last size on the device.
- At the shorter size the latest discard, with its countdown, must be fully visible between the card and the rack, and nothing of the
  card may cover the action buttons. The card must still scroll, filter and pin comfortably at every size.
- Touch, mouse and keyboard (the handle can be focused; arrow keys resize). Reduced motion respected. Dark and legible modes.
  Landscape: choose what serves the same goal there (card beside the table with the discard in view) and say what you chose.
- Pass-and-play still closes the card at every handoff; lessons still wait while the card is open.
- Job A is replacing the call prompt with always-present Call and Pass buttons in the action bar at the same time, so do not build
  anything that depends on the call prompt's position; keep to src/ui/table/CardSheet.tsx, cardpanel.css and what they need.
- Verify in the gallery and the real app at 360x640, 390x844 and 844x390 (drag, tap, keyboard, remembered size, discard visible);
  extend design/card-rack-check.mjs; run e2e/solo.mjs. Screenshots to design/shots/card-slide-*.png. Typecheck, the ui tests, build.
