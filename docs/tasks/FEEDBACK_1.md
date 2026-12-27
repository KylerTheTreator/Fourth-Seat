# Owner feedback, round 1 (after his first real game on a phone)

The app is live at https://kylerthetreator.github.io/Fourth-Seat/ and the owner played a game against bots on his phone.
Five jobs came out of it, one session each. Common rules for all five:

- Read docs/TEAM.md first (8 GB laptop rules, report format). You work in your own git worktree and branch; commit there;
  `git merge main` before you finish; the CEO merges and publishes. Do not push. Never touch or read the `private/` folder.
- Browser checks: headless Edge through playwright-core, phone viewport 360x640 with touch. One browser at a time, and take a lock first:
  `mkdir /c/Users/kylea/Claude-Folders/Mahjong/.browser.lock` or `.browser2.lock` (whichever succeeds; both taken = wait 30 s;
  older than 8 minutes = stale, remove it); `rmdir` it within about 4 minutes. Use your own port for a dev server and stop it after.
  Table action buttons ignore taps for 400 ms after they appear.
- If your change alters behaviour that the e2e scripts in `e2e/` rely on (timing, default settings, new dialogs), update those scripts
  and run the affected one. Do not run two heavy commands at once.
- For a bug, find and state the ROOT CAUSE before fixing; add a test that fails without the fix.
- Final message to the CEO: "<job> done", then DONE / ROOT CAUSE (if a bug) / VERIFIED (what you actually ran or saw) / FILES / CROSS-AREA CHANGES / OPEN.

## Job 1: JOKER (visual)
The owner: "Redesign the joker tile, it looks horrible." The current art is a jester face (src/assets/tiles/joker.svg, generator in design/tile-gen).
- Draw four clearly different, original directions that belong to this tile set (ivory face, engraved-and-painted look, corner index):
  for example bold "JOKER" lettering with an ornament, a jester cap with bells and no face, an ornate J monogram with diamonds,
  a harlequin pattern with the word. No copying of any commercial set's joker.
- It must read instantly as the joker at 41 px wide on the rack, among flowers and dragons, in dark mode and in high-legibility mode.
- Render one contact sheet, design/shots/joker-options.png: the four options at 41, 60 and 120 px wide, light / dark / legible, each next to a
  flower, a red dragon and a 1 Bam for comparison, labelled A-D. LOOK at it, pick the best, install it (joker.svg, regenerate sprite.svg,
  anything else that embeds the joker such as the home screen, icons or error page art if they show it). Keep the other three as
  design/joker-options/*.svg so the owner can swap. Also retake design/shots/turn-360x640.png.
- Tell the CEO which you picked and why in two lines.

## Job 2: PACING (bug + tuning)
The owner: "Slow speed way too fast, or maybe the setting isn't working. There is like 2 seconds between turns and only 5 seconds to call.
There is a setting in main menu for 'wait to call' but it doesn't seem to work."
- Reproduce in the real app first (solo vs bots, change speed and the wait-to-call setting from the home settings screen, also while a
  game is saved/in progress and after a reload). Find out why the settings do not reach the game (stale config in a saved game? wrong
  key? only read at creation?). Settings changed at any time must apply to the game in progress, including a resumed one.
- Then tune. Targets (use judgment, keep bots feeling human with jitter):
  time per bot action: Fast about 0.5 s, Normal about 1.5 s, Slow about 3.5 s, with a clear beat after every discard so a person can read it.
  Human call window in solo play: Fast 6 s, Normal 10 s, Slow 20 s. Pass-and-play keeps its 15 s minimum.
  "Wait for me" means NO countdown: the window stays open until I tap Pass or Call, and no countdown ring is shown. Make it the default
  for solo games against bots (nobody else is waiting), for new and existing players unless they explicitly turned it off.
- The settings screen must say in plain words what each speed does. Tests with fake timers for every speed and for wait-for-me.
- You may edit src/session, src/shared, src/app, and the countdown display in src/ui (keep that edit small).

## Job 3: SOUND (bug + design)
The owner: "Sound is broken. There is no sound other than random loud clicking noises that fired twice over my 15 minutes using the app."
- Find the root cause on a phone browser (audio context never resumed after the first touch? suspended after the screen sleeps or the tab
  hides? sounds wired to only a few events? volume levels?). Fix it so sound works from the first tap, after returning to the tab, and
  when installed to the home screen. Handle iOS (context resumed inside a user gesture, the "interrupted" state).
- Then give the game a small, pleasant, consistent sound set, synthesised (no downloads): draw (soft tick), my discard (tile clack),
  bot discard (quieter clack), call / expose (double clack and a short chime), my turn (gentle cue), Charleston pass (swish), joker swap,
  Mahjong (short happy flourish), wall game (soft low note), last 3 seconds of a countdown (quiet ticks), button tap (barely there or none).
  Nothing harsh, nothing loud: normalise levels. Add a volume choice (Off / Quiet / Normal) to settings if it is cheap; "Off" must be silent.
- Verification without ears: unit tests for the event-to-sound mapping; render every sound offline and commit WAV previews to
  design/sounds-preview/ with a small table of peak and RMS levels (peaks at or under -6 dBFS, similar loudness); in the browser, show
  that the audio context is running after the first tap and that sounds are scheduled throughout a bot game (a debug counter is fine).
- You own src/ui sound code and src/assets/sounds; you may add the volume setting in src/shared + the settings screen in src/app.

## Job 4: HINTS (behaviour change)
The owner: "Hints should be off by default. There should be an 'are you sure' thing before turning hints on. Eventually there should be
achievements for beating bots, and the achievement should be voided if you take hints."
- Hints (the coach, its light-bulb at the table, and the "N away" marks and meters on the in-game card) are OFF by default, for new players
  and for existing installs (migrate the stored setting once). The tutorial lessons keep their own guidance.
- Turning hints on, at the table or in new-game setup, asks first: a kit dialog along the lines of "Turn on hints? A game played with
  hints will not count toward achievements." Confirm / Cancel. Ask once per game.
- Lay the groundwork for achievements now, without building them: every game records whether hints were on at any point (it stays true
  after they are turned off again, survives save / reload, and applies per player in pass-and-play). Store it in the game result that goes
  to stats (for example `assisted: true`), show "with hints" on the result screen and in stats, and keep separate win counts with and
  without hints per bot difficulty so achievements can be added later. Old stats without the field count as unknown, not as clean wins.
- You may edit src/shared, src/app, src/session (result shape), src/features/tutorial (coach, bulb), and the result screen text in src/ui (small).
  Another session is editing the in-game card sheet (pins) and another the settings screen (speed, volume): keep edits there minimal.

## Job 5: PINS (new feature, visual)
The owner: "Add the ability to pin hands to the top of the card. So you look through manually and find the hands that look close and you
can pin those so you can easily open up the card and see."
- In the in-game card sheet, every hand gets a pin toggle (a real 44 px touch target). Pinned hands are shown in a "Pinned" group at the
  very top, in the order pinned, and stay marked in their own section. "Unpin all" in that group. Opening the card with pins shows them first.
- Pins belong to one player in one game: they survive closing the sheet, a reload and resume; they reset when a new game is dealt; in
  pass-and-play each player has their own and never sees another player's; online they are local to the device.
- It must work with hints off (that is the point: the owner picks by eye), and look right at 360x640, in landscape, dark and legible modes.
  With no pins, show a one-line tip in the sheet the first few times ("Tap the pin to keep a hand at the top").
- Screenshots to design/shots/pins-*.png. You own src/ui/cardview and the table's card sheet in src/ui for this job. Another session is
  changing hints defaults ("N away" marks follow the hints switch): do not change that logic.
