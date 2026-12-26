# Card author: two more original bundled cards

Fourth Seat is an American Mahjong browser app (docs/BRIEF.md). The official National Mah Jongg League card is copyrighted and is NOT shipped;
players add it themselves in the card editor. The app ships one original card: src/card/practiceCard.ts (54 hands). Read docs/RULES.md (card
section), src/card/types.ts, src/card/practiceCard.ts + practiceCard.test.ts, src/card/validate.ts (limits), src/engine/practiceCard.test.ts.

Write two more ORIGINAL cards in the same data format. Do not copy any year of any published card: build hands from the general families
(2468, like numbers, consecutive runs, 13579, winds and dragons, 369, quints, singles and pairs) with your own combinations.

1. **Starter Card** (id 'starter', about 18-22 hands): for people learning. Mostly pungs and kongs, few pairs, no singles-and-pairs section,
   at most two concealed hands, simple colour rules, values 25-35. Hands should be easy to read in the app's notation and easy to tell apart.
2. **Challenge Card** (id 'challenge', about 45-55 hands): for experienced players. More concealed hands, more pairs and singles, quints,
   mixed-suit patterns, values 25-75 following the usual difficulty logic (harder = worth more).

For both: clear section names and short notes, every hand valid under validateCard and inside CARD_LIMITS, no two hands on one card identical or
one a strict special case of another at the same value, every hand proven winnable through the real engine (copy the pattern of
src/engine/practiceCard.test.ts, but put your tests in src/card or src/bots so default `npm test` stays fast).
Then measure with the bots (see src/bots/soak.test.ts for how a table is run): 200 games of 4 intermediate bots per card; report wall-game
rate, average length, and how often each hand wins. A hand that never wins or one that wins more than ~10% of games needs retuning. Targets:
Starter wall-game rate under 10%, Challenge between 10% and 30% for intermediates.

Register both in BUNDLED_CARDS **after** the practice card (the practice card stays first and stays the default). Then run the whole test suite
(`npx vitest run --pool=forks --maxWorkers=2`): other teams' tests may assume one bundled card; fix only what your change breaks, and tell the CEO
which files outside src/card you had to touch.

Milestone: message the CEO "cards authored" with the numbers. Final report in the docs/TEAM.md format. Touch only src/card (plus tests as said above).
8 GB laptop: one heavy command at a time; long soaks behind an env var, not in default tests.
