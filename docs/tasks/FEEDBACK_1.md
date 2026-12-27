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

## Addendum A (owner, a few minutes later): more hints, and a shared contract for Jobs 4 and 5
The owner added: "the feature on the card where it crosses out impossible hands and tallies tiles you have in each hand should be off by
default and count as a kind of hint. And there should be a kind of hint in the card where it pins the closest hands for you."
(His pin sentence ended: "...so you can easily open up the card and see what hands you are going for.")

So there are three kinds of hint, all off by default, all behind the same once-per-game "are you sure", all marking the game as played with hints:
the coach; the card marks (crossed-out impossible hands, tile tallies, "N away", meters); and "Pin the closest hands for me".

Shared contract: BOTH sessions create the file `src/ui/hintsContract.ts` with EXACTLY this content (byte for byte, so the two branches merge cleanly):

```ts
import { createContext, useContext } from 'react';

/**
 * Hints control for one player in one game. Provided by the app (src/app TableRoute); read by the table and the card sheet.
 * "Hints" are: the coach, the card marks (crossed-out impossible hands, tile tallies / "N away"), and "pin the closest hands".
 * All are off by default. The first time any of them is wanted in a game, call request(): it shows the "are you sure" dialog
 * (once per game) and marks the game as played with hints.
 */
export interface HintsControl {
  /** True once the player has agreed to use hints in this game. */
  allowed: boolean;
  /** Ask to use hints now. Shows the confirm dialog the first time in a game. Resolves true if hints may be used. */
  request: () => Promise<boolean>;
  /** Whether the card marks are currently shown. Always false while allowed is false. */
  cardMarks: boolean;
  /** Turn the card marks on or off. Call request() first when turning them on. */
  setCardMarks: (on: boolean) => void;
}

const off: HintsControl = { allowed: false, request: async () => false, cardMarks: false, setCardMarks: () => {} };

export const HintsContext = createContext<HintsControl>(off);

export function useHints(): HintsControl {
  return useContext(HintsContext);
}
```

- Job 4 (HINTS) provides it: wrap the table in `<HintsContext.Provider>` in src/app (TableRoute), implement request() with the kit confirm
  dialog, keep allowed / cardMarks per player per game (saved with the game), set the assisted flag when request() resolves true, and route
  the coach light-bulb through request() too. New-game setup gets one "Hints" switch (off by default) that asks the same question and starts
  the game with allowed = true. Do NOT edit the card sheet; do not add props to TableScreen for this.
- Job 5 (PINS) consumes it with `useHints()` inside the card sheet: (a) the card marks are shown only when `cardMarks` is true (replace the
  current "marks follow the coach bulb" rule); (b) a switch in the sheet, "Show how close I am" or better words, which on turning on does
  `if (await hints.request()) hints.setCardMarks(true)`; (c) a button "Pin the closest hands for me" which does
  `if (await hints.request())` then pins the 3 to 5 closest hands from the card analysis (they become ordinary pins the player can remove).
  With hints not allowed, the card is the plain printed card plus the player's own pins.

## Job 6: REVIEW (new feature)
The owner: "add a post-game breakdown feature like in chess.com. So you can go through and see which of your moves were bad and how you can improve."
- After a game, the result screen offers "Review my game" (and Stats offers it for the last few games if cheap). The review steps through
  every decision the player made: each Charleston pass (also blind, vote, courtesy), each discard, each call taken or passed up, joker swaps,
  a missed Mahjong. For each one show: the rack and table as the player saw them then (only what they could know), what they did, what a strong
  player would have done (the Expert bot's evaluation and the card analyzer), a rating (Best / Good / Inaccuracy / Mistake / Blunder, plus
  Missed call / Missed win), and one or two plain sentences on why (which hands it kept open, tiles away before and after, dead tiles).
  Reuse the coach's explanation logic in src/features/tutorial where it fits.
- A summary first: an accuracy-style score, counts per rating, the three key moments to jump to, the hand they ended closest to, and two or
  three tips that are true for this game (for example "you changed target hand five times"). Then prev / next, "next mistake", and a
  timeline strip with coloured marks. It must work at 360x640, in landscape and in dark mode, in the app's existing look (kit, tokens).
- Data: keep a faithful record of each finished game. Prefer deterministic replay (seed + config + the ordered actions through the real
  engine) to rebuild the player's view at every decision; store the records of the last 10 games, bounded and versioned. Solo games first;
  pass-and-play and online only if it stays simple and never shows one player's hidden information to another during a game.
- A review happens after the game, so it does not count as hints.
- Analysis runs in small slices with a progress indicator; never freeze the phone.
- Quality bar: ratings must be defensible. Rate by how much worse the move is than the best one in the evaluation; calibrate so an Expert bot
  reviewing its own games scores about 95% or more and a Beginner bot clearly lower, and commit a test or script that prints those numbers.
- You own the new folder src/features/review. You may add record-keeping to src/session (small, tested), the button on the result screen
  (small edit in src/ui) and a route in src/app. Other sessions are editing pacing in src/session, settings and TableRoute in src/app, and the
  card sheet: keep your edits there small. Screenshots to design/shots/review-*.png. Final message: "review done" in the common format.

## Addendum B (owner): how the sounds are made, and an optional soundtrack (Job 3)
The owner: "If you want to add a soundtrack use FluidSynth. It always sounds bad when bots try to make instrument sounds by manually writing waveforms."
This replaces "synthesised (no downloads)" in Job 3:
- Anything with pitch or an instrument character (chimes, the Mahjong flourish, cues, any music) must be rendered with FluidSynth through a
  real SoundFont, not built from oscillators. Percussive tile sounds may come from the SoundFont's percussion (woodblock, claves, rim,
  castanets, temple blocks...) layered and trimmed; filtered-noise clicks are acceptable only for the smallest ticks.
- Tooling must be project-local, never a system or user-wide install (installs from this app's shell land in a private container on this
  machine): for example the `js-synthesizer` npm package (FluidSynth compiled to WebAssembly) run from Node as a dev dependency, or a
  portable FluidSynth build unpacked under a git-ignored `tools/` folder. Use a SoundFont whose licence allows redistribution of rendered
  audio (for example FluidR3_GM or GeneralUser GS); keep the .sf2 itself out of git (git-ignore it, document where it came from and its
  licence in design/sounds/README.md, and add the credit to public/licenses.txt). Commit the generator script and the note data so the
  sounds can be rebuilt.
- Ship the rendered sounds as small compressed files that iOS Safari and Android Chrome both decode (MP3 or AAC/M4A; check Safari support
  before choosing Opus), decoded once and played through WebAudio. Budget: all effects together under about 300 KB; cached by the
  service worker for offline play.
- Optional soundtrack, only if the effects are done and solid: one calm, unobtrusive loop of 60 to 120 seconds that suits a relaxed
  mid-century American card-table mood (for example vibraphone or electric piano, upright bass, brushed drums; no pastiche of Chinese
  music), written as MIDI and rendered with FluidSynth, seamless loop, under about 700 KB, loaded lazily. Settings get separate
  "Sound effects" and "Music" volume choices; Music is OFF by default; music pauses when the tab is hidden. Nobody on the team can listen,
  so keep the harmony and rhythm simple and conventional, check levels and the loop seam numerically, and say plainly in your report that it is unheard.
