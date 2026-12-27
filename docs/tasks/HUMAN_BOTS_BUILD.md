# Build: human-like bots (owner request, 2026-12-27)

Owner's words: "the main complaint with mahjong apps in general is that the bots play unrealistically. They make dumb blunders and then
do a galaxy brain move that no human would see, and it averages out to a sensible ELO but it doesn't feel like playing against a human."

Read first, fully: `docs/research/HUMAN_BOTS.md` (the research and the specification: sections 3 and 4 are your requirements),
then docs/TEAM.md, the bots part of docs/ARCHITECTURE.md, `src/bots`, and how `src/session` drives and paces bots.
You are the only implementer. Work on your own branch, commit often, one heavy command at a time (8 GB laptop). Be economical: this
project has a usage budget, so no browser work until the final check, and run only the tests you need while iterating.

## Decisions already made by the CEO
1. **Build the human policy beside the old one**, in new files (for example `src/bots/human/`), on top of the existing evaluator.
   Everything that advises or grades the player keeps today's behaviour exactly: `src/bots/judge.ts` and the functions it calls with
   `PROFILES.expert`, the coach, "pin the closest hands", card marks. The review's calibration (random far below Beginner) must not move.
2. **Keep the old bot policy selectable by an internal option** (not in the settings screen), for example `style: 'classic' | 'human'`,
   default 'human'. It exists for A/B measurements and transcripts.
3. **Contract changes are approved**, kept minimal, and you make them yourself in src/session (and src/net only if truly needed; bots run
   on the host): (a) per-bot per-game plain-data memory passed in and returned, owned by the bot's seat controller, reset each deal,
   saved with the game if that is simple, otherwise rebuilt from the current rack on resume; (b) a "how hard was that" weight returned with
   each bot decision that the session uses to scale the pause (M7). The call-window pause must not depend on what a bot holds.
   Update docs/ARCHITECTURE.md for both.
4. The three levels keep their names in the app (Beginner, Intermediate, Expert) and map to the research's New / Club / Strong.
5. Works on any imported card: use line structure and section names only.
6. If the human-like Expert scores a little lower in the review than the old one, that is acceptable (a strong person is not the judge);
   you may lower the Expert floor in calibration.test.ts to no less than 85 with the measured number in the commit message. Random and
   Beginner limits stay.

## Phases (commit and message the CEO at each; keep going without waiting for an answer)
Keep a running log in `docs/research/HUMAN_BOTS_BUILD_LOG.md`: one page of design before you start (data shapes, where memory lives,
how candidates are chosen, how tiers work), then decisions, tuned values and the metrics table after each phase. It is also your own
memory if your context is consolidated.

- **Phase 0, harness first.** A committed measurement script or SOAK-gated test that prints, for 'classic' and 'human', per level and for a
  mixed table: wins, games with no winner, big mistakes per bot-game split by easy / medium / hard choices (the judge), needless
  set-backs, jokers thrown, calls made and missed, joker exchanges, plan switches and A-B-A switches, dealt-in rate, ms per decision.
  Plus a transcript writer: one game as readable move-by-move text from one seat's opponents' point of view (what a person at the table
  would see: discards, calls, exposures, exchanges, pauses, the final hands), with the bots' level and style hidden behind neutral labels.
- **Phase 1: M1 + M3** (remove the dice, the "would never" filter). Message "human v1".
- **Phase 2: M2 + M4 + M5** (plan with memory, obvious-first discards, calls and exchanges by rule). Message "human v2".
- **Phase 3: M6 + M7 + M8** (human defence, thinking time by difficulty, three different people). Message "human v3".
- **Phase 4: tune and verify.** Scenario tests from the research's "How to measure it" list, each over many seeds. Tune toward:
  big-mistake rate near zero on easy choices and rising with difficulty; no absurd moves at any level; Expert deal-in rate low but not
  near zero; plan changes about 0 to 2 per game and no A-B-A; ladder Expert > Intermediate > Beginner with clear gaps in mixed tables;
  a Beginner that a new player can beat; games with no winner roughly 5 to 20% in mixed tables; decision time within the existing limits.
  Then: `npm run typecheck`, `npm test`, the SOAK and calibration tests, `npm run build`, `npm run e2e` and `node e2e/review.mjs`
  (the e2e run limit is in e2e/harness.mjs if pauses made runs longer; running e2e rewrites tracked screenshots in design/shots, restore
  them with `git checkout -- design/shots` unless you mean to update them). Write 6 transcripts to `design/bot-transcripts/`: three
  deals, each played once by classic bots and once by human bots, file names that do not reveal which is which, and a separate key file.
  Message "human done" with the final metrics table (classic vs human), what you could not achieve, and the report format in docs/TEAM.md.

## Guardrails
- Nothing a person could not see or work out at the table. Mistakes come from what a bot notices, remembers and is committed to.
- Never read or touch private/. Do not change the rules engine. Do not change src/features/review except the one threshold above.
- If something in the research turns out wrong or impractical once you are in the code, decide, write why in the log, and continue.

## Phase 5: tuning pass after a blind reading (CEO, 2026-12-27 19:30Z)

Phases 0 to 4 are merged into main locally (not published yet). Two independent readers, acting as experienced players, were given your six
transcripts with the pauses removed and without the key. Result: both placed 4 of 6 games in the right generation, with low confidence
(about 55%). Average person-likeness per seat: human games 5.4 and 6.4 out of 10, classic games 4.75 and 5.5. So the new bots read slightly
more like people on moves alone, but not clearly. What they pointed at, in the HUMAN games, is your work list, in this order:

1. **The strong player does not read an exposure back to the card.** Game 6: West (Expert) threw a flower at wall 12 and again at 8 while
   North showed a five-dragon group that fits one line on the card, a line that needs flowers; West held safer throws. Both readers called
   this the most machine-like move. When a shown group (or groups) narrows an opponent to one or two lines, the tiles those lines still
   need are dangerous for Expert at once and for Intermediate from two exposures, and being one tile from winning does not excuse feeding
   it late when a safe tile is in the rack. "Strength shows in hand-building, not in table reading" should stop being true of the Expert.
2. **Calls and jokers lack judgement about timing.** Game 4: West (Expert) called at wall 88 with two tiles and a joker, then showed four
   groups by wall 61. The research's level table says a strong player calls "when it helps and does not give the hand away early" and
   delays exposing jokers. Early in the game, a call that spends a joker should need the hand to be close; the Intermediate keeps its
   "7 in place" bar. (The classic bots did this even earlier; it was the readers' clearest tell for them.)
3. **Nobody ever stops the Charleston.** In all six games all four seats wanted the second round and passed three every time. People stop
   when they cannot spare three tiles or already hold a strong hand, use the blind pass for the same reason, and offer fewer than three on
   the courtesy pass. Make this follow the hand and the bot's level and personality, and add it to the measurement table (share of games
   stopped, blind passes, courtesy size).
4. **Jokers held with no use for them.** Game 1: the Beginner finished on a pairs hand holding a joker it could never use. Game 4: South
   and North sat on three and four jokers "going nowhere". People look at their jokers first when choosing a hand: joker count must pull
   candidate choice toward lines with groups that can take them, at every level, and away from pairs lines.
5. **The Beginner has one favourite hand.** In four games of six (both generations) East drifted to the same 60-point one-to-nine pairs
   line. New players do chase big hands, but not the same one every game: let the deal and the personality pick, and check the spread of
   lines each level wins with and aims at (add "share of games aimed at the most common line" to the table).
6. Smaller: game 4, North (Intermediate) threw a tile that improved a real hand and kept a lone wind; look at whether its defence is
   holding back a tile for no visible reason. Long stretches without any call in the human games: check calls per game against the
   research's picture of club play once item 2 is in.

Also from the CEO: with four Beginners at one table the human Beginner now wins 20.9% each and only 16% of games have no winner (classic:
14.7% and 41%). Someone learning the game sits at exactly that table. Keep the Beginner honest but slower to get home, by person-like
means only (fewer sections seen, harder hands chosen, calls and exchanges it does not know about, later noticing): aim for roughly 25 to
40% of games with no winner at an all-Beginner table and a Beginner at or under about 10% wins in the mixed table.

Method: same as before. Fix by rule and perception, never dice. Re-measure with your harness, keep the ladder and the review calibration
green, re-run typecheck, npm test, the SOAK and calibration tests, build, `npm run e2e` and e2e/review.mjs. Write six NEW transcripts from
three new deals to design/bot-transcripts/round-2/ with a key file, same format. Update the build log. Message the CEO "human tuned" with the
before/after table for the new measures and anything you could not reach. Do not `git merge main` problems away: main only has your own
merge plus this brief.

## Phase 6: last pass (CEO, 2026-12-27 21:45Z)

Phase 5 is merged and PUBLISHED: the human-like bots are live. A second blind reading used two readers who saw nothing but your round-2
transcripts (pauses removed) and the card. Both again placed 4 of 6 games correctly; person-likeness averaged 6.7 and 6.2 for the human
games against 6.3 and 5.3 for the classic ones. The worst absurdities were all in classic games (a call with a joker at wall 2 with no
draw left; a joker and flowers thrown away from a 12-of-14 hand). So: a small, consistent edge, not yet a clear one. This is the last
tuning pass; after it we stop and wait for real players. What both readers still said about the HUMAN games, in order of weight:

1. **The levels barely show.** "East is no beginner": it rarely calls early, self-exchanges jokers, waits patiently and in round-2 game 5
   quietly built a tidy 35-point concealed hand. A reader should be able to tell the new player from the club players by watching:
   eager first calls and too much shown (the research's picture), plans that favour hands it can call for and avoid concealed and
   pairs-only lines it cannot manage, jokers shown early, no table reading. And the strong player should look strong in table reading
   and restraint, not only in results. Check with your figures that the Beginner still loses for person-like reasons.
2. **Calls without a sense of "can I still win?"** Round-2 game 2: North (Intermediate) called at wall 17 showing a joker while three
   tiles short with about four draws left; West (Expert) made three calls between walls 68 and 58 that announced the hand, and lost the
   shown joker on the next draw. Club and strong players weigh tiles still needed against draws left before exposing, and a call that
   cannot realistically finish is declined. Round-2 game 3: South (Intermediate) called at wall 85; check its "7 in place" bar holds.
3. **An Intermediate fed the most readable tile on the card.** Round-2 game 2: South threw 6B at wall 58 into shown groups of 3C and
   9B (a 3-6-9 shape). Two shown groups that point at one familiar section should make the section's missing numbers dangerous for a
   club player too, not only exact single-line fits for the Expert.
4. **Concealed and pairs-only hands at every level.** Add to the table the share of games each level aims at and wins with concealed
   lines and with pairs-only lines, next to the card's own share of such lines. People find these hard: the Beginner should rarely
   choose them, the Intermediate sometimes, the Expert when the deal clearly says so.
5. **Are the bots too fast to win?** App reviews in the research complain that bots win quickly. Add "tiles left in the wall at the
   win" per level, classic against human, and say what you see. Do not slow them by dice; if the human bots win clearly earlier than
   classic, find out why.

Then verify as in Phase 5 (typecheck, npm test, SOAK, calibration, build, npm run e2e, e2e/review.mjs) and write a larger reading set:
eight NEW deals, each played once by classic and once by human bots, 16 files in design/bot-transcripts/round-3/ with a key, same
format. Update the build log, including an honest "where this stands" paragraph for the owner. Message the CEO "human final" with the
before/after table for the new measures and what you could not reach.
