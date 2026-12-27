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

## Phase 5: tuning pass after the blind reading

What the two readers pointed at, and what was done. Every change is a rule or something a bot sees; there are still no dice.

1. **Reading groups back to the card** (`defence.ts`). When a player's groups leave at most two card hands (counting tiles that are gone and tiles
   that player threw), the bot knows what those hands need. The Expert does this from one group, the Intermediate from two (half of the
   Intermediates a turn late). Such tiles cost far more than before, and with fewer than 30 tiles in the wall they stay in the rack as long as
   a safe tile is there, even one tile from winning.
2. **Calls.** Before the wall is down to 70, a call that shows a joker must leave the hand at most two tiles away (Expert) or three
   (Intermediate). The Expert also wants seven or eight tiles in place now, and early calls must be worth a little more than waiting.
3. **Charleston.** The vote to stop follows the hand: no three tiles to spare, or a hand that is close already (three tiles away, give or take
   one by personality). The courtesy pass no longer offers flowers or pairs that some hand could use. The Intermediate passes blind sooner.
4. **Jokers first.** Every joker a hand cannot take makes it seem 0.9 tiles further away, at every level. The Beginner's idea that jokers do
   for pairs is gone.
5. **Beginner's favourite.** Pull of value, liked sections and liked hands now differ between Beginners. It has one hand in mind, knows fewer of the
   calls it could make, and holds on longer.
6. **Giving up.** Nobody gives up for fear alone with more than 50 tiles left or with two jokers in hand, and who has given up still keeps the good
   tiles when others are as safe. In game 4, North seems to have given up at wall 60 (read off its pauses, not replayed): that would be why it threw useful tiles and kept a lone wind.

**Before and after**, old and new bots with the same measuring code: 80 games of four Beginners, 160 mixed games (Beginner, 2 Intermediate, Expert).

| Mixed table, B / I / E | before | after |
|---|---|---|
| Games in which somebody stopped the Charleston | 17.5% | 21.3% |
| Votes to stop | 0.6 / 4.1 / 10.0% | 2.5 / 7.8 / 5.0% |
| Blind passes where allowed | 3.4 / 3.9 / 22.6% | 1.4 / 8.7 / 19.9% |
| Tiles offered on the courtesy pass | 2.85 / 2.74 / 2.21 | 2.67 / 2.42 / 2.03 |
| Calls with a joker at wall over 70, per game | 0.20 / 0.18 / 0.29 | 0.18 / 0.10 / 0.05 |
| Turns holding a joker the hand cannot take | 20.5 / 19.3 / 7.5% | 12.2 / 12.0 / 5.1% |
| Fed a readable hand with a useless safe tile at hand, two or more groups shown, per game | 0.338 / 0.056 / 0.013 | 0.325 / 0.066 / 0.013 |
| Fed a readable hand late (wall under 30) with any safe tile at hand, per game | 0.019 / 0.041 / 0.044 | 0.019 / 0.016 / 0.013 |
| Games aimed at the most common hand | 8.1 / 10.9 / 15.6% | 9.4 / 8.4 / 13.1% |
| Calls per game | 0.82 / 0.61 / 1.09 | 0.68 / 0.68 / 1.00 |
| Big discard mistakes per game | 0.97 / 0.39 / 0.13 | 1.48 / 0.34 / 0.14 |

| Four Beginners | before | after |
|---|---|---|
| Games with no winner (400 games) | 17.8% | 33.0% |
| Wins each (400 games) | 20.6% | 16.8% |
| Games aimed at the most common hand (80 games) | 12.2% | 9.1% |
| Wins with the most common hand (80 games) | 23.9% | 14.0% |

| Ladder, 1,000 games, B / I / E | before | after |
|---|---|---|
| Wins | 12.7 / 23.1 / 31.5% | 9.8 / 23.6 / 29.9% |
| Deals in | 17.4 / 12.3 / 11.7% | 20.4 / 10.1 / 8.5% |
| No winner | 9.6% | 13.1% |

Intermediate against Expert, two and two (600 games): 19.8 against 22.7%.

### Not reached, and what to know

- **"Nobody ever stops" was partly chance.** The old bots stopped in 17.5% of mixed games; none of the three deals shown was one of them. It is 21% now. We have
  no figure for real tables. `settledAt` in `levels.ts` moves it: at 4 instead of 3 about half of the games are stopped.
- **The favourite hand was not the 60-point pairs line** over many games: during this pass it was 5 to 6% of the Beginner's aims (not counted for the bots before). The most common one is a 25-point
  run hand that all levels like. The spread is wider now, but the change per game is small.
- **Reading with two groups shown** improved late in the game, not earlier: the rate of needless feeding is within the noise for the Intermediate (0.056 and
  0.066) and was low already for the Expert. The Intermediate still reacts a turn late half of the time, on purpose.
- **The Beginner makes more big mistakes** (1.5 instead of 1.0 per mixed game; the old bots 2.0). That is the price of being slower without dice: most of the
  55 I looked at one by one follow from staying with a hand it should have dropped, or from not seeing what is gone. But the research's target was 1.
- **The Expert's review score fell** from 98.3 to 95.5 (24 games). The judge calls early and does not mind showing jokers, the Expert now does.
  The floor in `calibration.test.ts` went from 95 to 92. A liking for single hands, tried for all levels, cost it another 2 points: only Beginners have it now.
- **Calls stay rare**: about 3 per table per game. The research has no figure for real play. Long stretches without a call are still there.
- The transcripts used to label the last turn of a game without a winner "99" instead of "0". Fixed in the new ones.

Six new games: `design/bot-transcripts/round-2/`.

## Phase 6: last pass

What was asked after the second blind reading, and what was done. Still rules and things a bot sees, never dice.

1. **Levels that show** (`levels.ts`, `plan.ts`). Every level now shies away from concealed and pairs-only hands by its own amount, counted in "tiles
   further away" (Beginner 2.2 and 1.5, Intermediate 0.8 and 1, Expert 0.9 and 0.4). The Beginner calls eagerly, also when the call leaves it further
   from winning, shows jokers early and rarely sees a joker swap. The Intermediate and the Expert wait for a call that is worth it.
2. **"Can I still win?"** (`claim.ts`). The two trained levels decline a call that cannot finish: a quarter of the wall must be at least twice the
   tiles still missing after the call; for a hand that needs one tile, three tiles in the wall are enough. An early call that shows a joker must leave the
   Intermediate at most two tiles away (until wall 70) and the Expert at most one (until wall 60). The bar of "7 in place" holds: no call under it in 160 games by either.
3. **One familiar section** (`defence.ts`). Two or more shown groups now count as read when one section of the card holds at least half of the weight of the
   hands that still fit, not only when at most two hands are left. So 6B is dangerous after 3C and 9B, for the Intermediate too. Nobody reacts a turn late any more.
4. **New rows in the measuring** (`src/bots/testing/measure.ts`): concealed and pairs hands aimed at and won with, first calls, calls with too few draws left, calls
   with under 7 tiles in place, own needed tiles thrown away, tiles left in the wall at the win.

**Before and after**: phase 5 bots and final bots with the same measuring code, 160 mixed games (Beginner, 2 Intermediate, Expert).

| Mixed table, B / I / E | before | after |
|---|---|---|
| Aimed at a concealed hand (30% of the card's hands) | 28.1 / 46.6 / 20.6% | 0.6 / 31.3 / 20.6% |
| Aimed at a pairs-only hand (11% of the card's hands) | 9.4 / 21.3 / 8.8% | 0.6 / 11.6 / 7.5% |
| Wins with a concealed hand, share of own wins | 40.0 / 43.0 / 17.8% | 0 / 22.4 / 16.2% |
| Wins with a pairs-only hand, share of own wins | 20.0 / 16.5 / 6.7% | 0 / 5.9 / 2.7% |
| Games with at least one call | 53.1 / 40.9 / 58.1% | 88.8 / 51.3 / 56.9% |
| Wall at the first call | 69 / 70 / 68 | 83 / 70 / 68 |
| Calls per game | 0.68 / 0.68 / 1.00 | 1.37 / 0.86 / 0.94 |
| Calls with a joker at wall over 70, per game | 0.181 / 0.097 / 0.050 | 0.494 / 0.056 / 0.013 |
| Calls with too few draws left, per game | 0.075 / 0.009 / 0.013 | 0.094 / 0 / 0 |
| Calls with under 7 tiles in place, per game | 0.013 / 0 / 0 | 0.050 / 0 / 0 |
| Fed a readable hand needlessly, two or more groups shown, per game | 0.325 / 0.063 / 0.013 | 0.269 / 0.041 / 0.019 |
| The same with the wall under 30, any safe tile at hand | 0.019 / 0.016 / 0.013 | 0.013 / 0.025 / 0.025 |
| Turns holding a joker the hand cannot take | 12.2 / 12.0 / 5.1% | 0.9 / 5.1 / 3.5% |
| Joker swaps per game | 0.22 / 0.21 / 0.24 | 0.08 / 0.28 / 0.41 |
| Big discard mistakes per game (classic 1.96 / 0.28 / 0) | 1.48 / 0.34 / 0.14 | 1.21 / 0.40 / 0.30 |
| Threw a tile its own hand needs, for no reason, per game (classic 0.41 / 0.03 / 0.01) | 0.01 / 0.08 / 0.09 | 0.01 / 0.12 / 0.07 |

| Ladder, 1,000 games, B / I / E | before | after | classic |
|---|---|---|---|
| Wins | 9.8 / 23.6 / 29.9% | 9.9 / 23.5 / 28.5% | 9.5 / 20.8 / 35.9% |
| Deals in | 20.4 / 10.1 / 8.5% | 17.4 / 10.3 / 8.5% | 16.0 / 12.4 / 9.5% |
| No winner | 13.1% | 14.6% | 13.0% |
| Tiles left in the wall at its wins | 31 / 39 / 42 | 37 / 39 / 44 | 31 / 39 / 38 |
| Groups shown per game | not counted | 1.34 / 0.79 / 0.97 | 0.33 / 0.55 / 1.17 |

| Four Beginners | before | after | classic |
|---|---|---|---|
| No winner (400 games) | 33.0% | 27.3% | 40.8% |
| Big discard mistakes per game (80 games) | 1.33 | 2.65 | 2.08 |
| Threw a tile its own hand needs, for no reason, per game (80 games) | 0.02 | 0.01 | 0.78 |
| Games with at least one call (80 games) | 49% | 91% | not noted |

**Does the Beginner lose for person-like reasons?** Yes, by these figures: it shows too much too early, locks itself into poor hands, clings to them and
feeds shown groups. It almost never throws away a tile its own hand needs, which is what the classic Beginner does.

**Are the bots too fast to win?** Not clearly. Over all wins about 40 tiles are left in the wall, against about 38 with the classic bots: less than one round of the
table. The Beginner wins earlier because it calls early; the Expert, probably, because it wins less often late (it declines hopeless calls and gives up in time).
Nothing was slowed down.

### Not reached, and what to know

- **Expert and Intermediate stay close**: 28.5 against 23.5% of the wins; with the classic bots it was 35.9 against 20.8%. They differ in restraint more than in results.
- **The two stronger levels blunder more often than the old bots** by these measures: they throw a tile their own hand needs for no reason the measure can see 0.12 and 0.07 times
  per game (classic 0.03 and 0.01), and the Expert makes 0.30 big mistakes per game (classic 0, but the judge is built on the same calculation as the classic Expert).
- **Reading barely moves the figures.** Needless feeding with two groups shown went down a little for Beginner and Intermediate, late feeding went up a little; both are within the
  noise. The measure only knows a hand as readable by the same rule the bots use.
- **Four Beginners make more big mistakes by the judge** (2.65, more than the classic ones): the price of eager calls.
- **The most common aim is still the 25-point run hand** (Beginner 13.8%, Expert 17.5% of games).
- **Calls** are about 4 per table per game. The research has no figure for real play.
- **Review scores were measured on other bots than the ones people play.** `src/features/review/testing/botGames.ts` calls the bots without their memory, so in
  `calibration.test.ts`, and in every review score quoted in this log, they make a new plan at every move. That way it gives 95.3 for the Expert and 91.9 for the
  Intermediate (24 games). A scratch run with memory gave 93.0, 91.8 and 67.6 for the Beginner: Expert and Intermediate are then 1.2 apart, and the test asks for 2.
  Settled by the lead afterwards: the judge's limits are checked against the classic bots (Expert 99.8, floor 95 again), and a second check plays the human bots with their memory. The Expert loses points mostly because the
  judge wants early calls that show a joker, which the Expert now declines on purpose.
- Two tests of other areas depended on how one deal runs and were adapted: `src/net/idle.test.ts` allows 2,500 steps (that game now ends after 1,535, without a winner),
  `src/session/replay.test.ts` uses another seed (in the old deal the viewer was never offered a call).

Sixteen new games, eight deals, each once classic and once human: `design/bot-transcripts/round-3/`. Nobody has judged them yet.

### Where this stands

Your main complaint was dumb blunders followed by a move no person would see. Both are rarer now, not gone. The computer players pick a hand, stick with it, and change
their mind for reasons you could explain. Throwing away a tile their own hand needs, for no reason we can name, happens about once in ten games or less per player. A new player now looks like one: it grabs tiles early, shows too much and gets stuck. The two stronger ones wait, turn
down calls that cannot win any more, and keep dangerous tiles back.

The proof is still thin. Two readers compared games without knowing which bots had played; each got 4 of 6 right, and they rated the new bots 6.7 and 6.2 for being
person-like against 6.3 and 5.3 for the old ones. That is a small edge, and it was measured before this last pass. Those readers were also AI, not Mahjong players. The strongest level is
only a little stronger than the middle one, and it wins less than the old Expert did. Every threshold is a reasoned guess. What helps most now is a few people who play the
game, and what they say after an evening with it.
