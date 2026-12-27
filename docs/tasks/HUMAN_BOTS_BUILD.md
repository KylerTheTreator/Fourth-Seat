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
