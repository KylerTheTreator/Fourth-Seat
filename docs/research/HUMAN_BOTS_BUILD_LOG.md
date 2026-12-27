# Human-like bots: build log

Working notes of the implementer. Specification: `HUMAN_BOTS.md`, brief: `docs/tasks/HUMAN_BOTS_BUILD.md`.

## Design (before the start)

**Contract.** `decideBot(ctx)` returns `{ action, memory, effort }`. `ctx` gains `memory` (what the last decision returned) and an internal
`style: 'classic' | 'human'` (default human). `chooseBotAction(ctx)` stays as the short form that returns only the action; without memory
the human policy rebuilds its plan from the rack. The judge never goes through either: it calls the old functions with `PROFILES.expert`.

**Where memory lives.** In the seat controller (`createBotController`), as plain data, committed only when the move is really made. A new
deal is recognised twice over: the controller sees a new `temper`, and the policy sees an event count that went backwards. It is not saved:
on resume the plan is rebuilt from the rack and the exposures, which is what a person coming back to the table does too.

**Memory.** Stage (explore, lean, committed, dogging), lead line, backup lines, lines given up (never taken up again), own turns without
progress, exposures noticed per opponent, joker swaps overlooked, own recent throws.

**Candidates.** Every version of every line gets a "feel": tiles away, plus rule-of-thumb extras for pairs not yet started, concealed lines,
tiles seen to be gone, minus a little for value and the player's favourite sections. A line feels as good as its best version. The best few
become lead and backups. A new lead needs a margin (level and stubbornness decide how much), so there is no drifting.

**Tile worth.** The existing `Evaluator`, but only over the versions of the candidate lines. A tile no candidate uses costs nothing, so it
goes first; among equals, habits decide (hot tiles early, tiles already thrown late). Nothing is random: ties are broken by a hash of
the bot's temper, so the same position gets the same answer.

**Tiers** therefore follow from the candidates: 0 = no loss, 1 = only a backup loses, 2 = the lead loses.

**Luck.** The only per-bot variation is a persona drawn once from `temper`: favourite sections, stubbornness, appetite for calls,
alertness, pace. What a bot overlooks (a joker swap, a new exposure) is fixed per thing, not per turn.

## Log

**Phases 1 and 2 came together.** The "would never" filter needs a leading hand, so building it on the old policy would have been thrown away.
The new policy has no dice at all, a plan with memory, junk-first discards, and rule-based calls and swaps.

- "Feel" was fitted once to the Expert's arithmetic (12 games, 9,800 lines, within-position regression, r2 0.75): spreading the missing
  tiles over several groups is easier (-0.4 per open group), a second missing copy of a pair is harder, concealed costs about half a tile,
  a last copy half a tile, 25 points of value are worth a third of a tile. These are rules of thumb a player could state.
- First version: the Beginner was as strong as the others (23% wins), because throwing junk first is already good play. It is now weak for
  human reasons: locks onto one version of one hand, knows about half the sections, is drawn to value, does not see that pairs and concealed
  hands are harder, half of them think jokers go into pairs, calls for any hand that takes the group, does not know that some tiles can
  be called, overlooks older joker swaps, never looks at the table.
- "Never calls what it just threw" only covers tiles thrown as junk. A needed tile given up for safety may be called later.

| 400 / 300 games, Beginner + 2 Intermediate + Expert | human B / I / E | classic B / I / E |
|---|---|---|
| Wins | 13.0 / 23.8 / 33.5% | 8.3 / 21.3 / 34.0% |
| Deals in | 12.0 / 11.8 / 13.3% | 13.0 / 13.2 / 8.3% |
| No winner | 6.0% | 15.0% |

Head to head (300 games, two and two): human Expert 25.8% against classic Expert 21.7%; human Intermediate 25.0% against classic 21.5%.

**Phase 3: defence, pauses, personalities.**

- Defence: Intermediate fears players with two or more groups shown and guesses one hand behind them; half of the Intermediates see a new
  group a turn late. Expert starts at one group, guesses three hands, and from the middle of the game prefers useless tiles that the
  card seldom asks for. Giving up ("dogging") is for good: no more building, no calls, the joker last.
- Pauses: 0.5x junk thrown straight back, about 1.4 to 1.9x without junk, 1.7x with somebody close to winning, 2.2x after a call, 2.6x for a
  change of plan. The Expert keeps a more even rhythm. Capped at 6 s (9 s looked like a hang at the slow speed); instant stays 0.
- The controller now decides first and waits afterwards. A decision withdrawn during the wait (game paused, somebody else won) is forgotten
  with its memory, so the bot decides again and, having no dice, answers the same.
- A call only changes the plan once the group lies on the table, because somebody else may be served first.
- Left out: joker bait (rare, and looks odd without its reason) and tilt. Memory is not saved: rebuilding from the rack was simpler and safe.

**Phase 4: tuning.** What moved the ladder, over 1,000 games per setting:

- Fewer hands in mind does not weaken a bot; commitment helps. What separates levels is how well they judge which hand is hard. The
  Intermediate feels only a third of the extra difficulty of pairs and concealed hands (`weighsShape: 0.35`), the Beginner none of it.
- The Beginner locks onto its first hand, is drawn to value, knows about 30% of the sections, and does not know that some tiles can be called.
- Nearly every joker thrown now comes from a singles-and-pairs hand one or two tiles from winning, where a joker is of no use: a move a
  person makes too. That is why jokers thrown per table (0.3 to 0.5) stay above the research's 0.2.

**Does the Expert feed winners less than the Intermediate?** Yes, but by little in the mixed table: 11.7% against 12.3% of games (1,000 games),
and more clearly in other tables (two and two, 500 games: 11.8% against 14.3%; four of a kind, 200 games: 9.6% against 12.3%). Why not by more:
(1) about 80% of its deal-ins go to winners who had shown no group or one, which nobody at the table can read. To winners with two or more
groups shown it fed 2.3% of games, against 3.1% for an Intermediate and 7% for a Beginner (600 games, measured during tuning, shortly before the final settings; so are the rates in (2)). (2) Per discard, two or more tiles away, it is as safe as or
safer than the Intermediate; one tile away it keeps going (3.6 to 4.3% per discard in the middle and late game, against 2.0 to 2.4%), and it is one away more often. Making
it more careful (`care` 2.2 instead of 1.4) cost wins and changed the mixed figure only within the noise. Even the classic Expert, put at
this table, dealt in 10.7%. The spread between runs is about 1 point at 1,000 games.

### Final figures

Ladder, 1,000 games, Beginner + 2 Intermediate + Expert: wins 12.7 / 23.1 / 31.5%, deals in 17.4 / 12.3 / 11.7%, no winner 9.6%.

Four of a kind, 80 games each:

| Per bot-game | classic beginner | human beginner | classic intermediate | human intermediate | classic expert | human expert |
| --- | --- | --- | --- | --- | --- | --- |
| Games with no winner | 41.3% | 16.3% | 15.0% | 13.8% | 3.8% | 3.8% |
| Wins | 14.7% | 20.9% | 21.3% | 21.6% | 24.1% | 24.1% |
| Points per game | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| Dealt in | 8.1% | 15.0% | 11.9% | 14.4% | 10.9% | 12.8% |
| Big mistakes: discards | 2.08 | 1.03 | 0.28 | 0.35 | 0.00 | 0.09 |
| ... rate easy / medium / hard | 3.7% / 10.0% / 10.1% | 2.8% / 4.0% / 9.0% | 1.3% / 1.7% / 1.6% | 0.5% / 1.6% / 2.8% | 0.0% / 0.0% / 0.0% | 0.0% / 0.6% / 0.5% |
| Big mistakes: passes, calls | 0.17, 1.46 | 0.09, 0.78 | 0.02, 0.28 | 0.03, 0.31 | 0.00, 0.00 | 0.00, 0.17 |
| Needless set-backs | 1.09 | 0.12 | 0.02 | 0.03 | 0.10 | 0.04 |
| Set-backs under threat | 0.28 | 0.12 | 0.05 | 0.07 | 0.13 | 0.29 |
| Jokers thrown | 0.11 | 0.12 | 0.36 | 0.11 | 0.15 | 0.07 |
| Calls made / missed | 0.50 / 1.91 | 0.86 / 0.83 | 0.59 / 0.38 | 0.63 / 0.46 | 1.13 / 0.00 | 1.04 / 0.30 |
| Joker swaps made / turns with one left | 0.13 / 0.41 | 0.22 / 0.93 | 0.26 / 0.22 | 0.19 / 0.30 | 0.35 / 0.21 | 0.29 / 0.25 |
| Best-looking line changes (A-B-A) | 2.70 (0.894) | 1.33 (0.331) | 1.38 (0.369) | 1.15 (0.287) | 0.90 (0.178) | 0.78 (0.209) |
| Own plan changes (A-B-A) | 0.00 (0.000) | 0.58 (0.000) | 0.00 (0.000) | 0.41 (0.000) | 0.00 (0.000) | 0.36 (0.000) |
| Discards while dogging | 0.0% | 0.0% | 0.0% | 3.7% | 0.0% | 1.7% |
| Average effort | 1.00 | 0.76 | 1.00 | 0.85 | 1.00 | 0.91 |
| ms per decision (max) | 0.77 (40) | 0.57 (9) | 0.94 (11) | 0.72 (8) | 0.65 (6) | 0.68 (5) |

Mixed table, 160 games:

| Per bot-game | classic beginner | classic intermediate | classic expert | human beginner | human intermediate | human expert |
| --- | --- | --- | --- | --- | --- | --- |
| Games with no winner | 11.3% | 11.3% | 11.3% | 12.5% | 12.5% | 12.5% |
| Wins | 10.0% | 20.9% | 36.9% | 10.0% | 24.1% | 29.4% |
| Points per game | -29.8 | 3.1 | 23.5 | -22.7 | 4.9 | 12.8 |
| Dealt in | 18.1% | 11.3% | 8.8% | 21.3% | 11.9% | 8.8% |
| Big mistakes: discards | 1.96 | 0.28 | 0.00 | 0.97 | 0.39 | 0.13 |
| ... rate easy / medium / hard | 5.5% / 8.3% / 15.8% | 1.3% / 1.8% / 1.5% | 0.0% / 0.0% / 0.0% | 3.2% / 3.8% / 9.6% | 2.4% / 1.8% / 3.1% | 1.0% / 0.7% / 0.8% |
| Big mistakes: passes, calls | 0.07, 1.07 | 0.02, 0.21 | 0.00, 0.00 | 0.09, 0.81 | 0.02, 0.28 | 0.00, 0.16 |
| Needless set-backs | 0.59 | 0.01 | 0.10 | 0.11 | 0.03 | 0.11 |
| Set-backs under threat | 0.41 | 0.08 | 0.11 | 0.11 | 0.10 | 0.21 |
| Jokers thrown | 0.04 | 0.33 | 0.20 | 0.08 | 0.13 | 0.05 |
| Calls made / missed | 0.40 / 1.46 | 0.58 / 0.32 | 1.27 / 0.00 | 0.82 / 0.70 | 0.61 / 0.44 | 1.09 / 0.31 |
| Joker swaps made / turns with one left | 0.18 / 0.72 | 0.27 / 0.34 | 0.20 / 0.08 | 0.17 / 0.55 | 0.24 / 0.35 | 0.28 / 0.31 |
| Best-looking line changes (A-B-A) | 2.06 (0.581) | 1.34 (0.397) | 1.01 (0.237) | 1.55 (0.388) | 1.30 (0.434) | 1.00 (0.244) |
| Own plan changes (A-B-A) | 0.00 (0.000) | 0.00 (0.000) | 0.00 (0.000) | 0.56 (0.000) | 0.39 (0.000) | 0.42 (0.000) |
| Discards while dogging | 0.0% | 0.0% | 0.0% | 0.0% | 4.2% | 2.5% |
| Average effort | 1.00 | 1.00 | 1.00 | 0.76 | 0.87 | 0.92 |
| ms per decision (max) | 0.81 (7) | 0.92 (8) | 0.65 (8) | 0.54 (6) | 0.69 (12) | 0.69 (10) |

"Big mistake" = the review's judge says 30% or more of the position was lost. The judge is the classic Expert, so classic Expert is 0 by definition.
Review scores over 16 games (random moves for comparison): Expert 98.3, Intermediate 93.4, Beginner 82.4, random 27.8. The Expert floor of 95 stays.

### Not reached, and what to know

- Expert against Intermediate alone is close (24.0 against 21.6% over 500 games). The Intermediate is a sound player with a blind spot, not a weak one.
- Beginners call about 0.8 to 0.9 times a game, more than Intermediates (0.6), but still miss calls they do not know about.
- Nearly half of the Beginner's and Intermediate's wins are concealed hands (Expert 19%). The old bots were the same. The practice card has
  many concealed hands; real tables probably see fewer.
- Early changes of the "best-looking line" are the judge's view after each discard. The bots' own plans never go back to a hand they gave up.
- All thresholds are guesses checked against figures and our own reading of games. No experienced player has judged them yet: the six
  games in `design/bot-transcripts` are for that.

Measure again with `MEASURE=40`, `LADDER=400` or `TRANSCRIPT=<seed>`, see `src/bots/measure.test.ts`.
