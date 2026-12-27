# Key, round 2 (do not read before judging)

Six games from three new deals, each played once by the old bots ("classic") and once by the tuned new ones ("human"), with the same levels
in the same seats: East Beginner, South Intermediate, West Expert, North Intermediate. The deals were not picked: they are the next three
seeds after round 1.

| File | Bots | Deal |
|---|---|---|
| game-1.txt | classic | E |
| game-2.txt | human | D |
| game-3.txt | human | F |
| game-4.txt | classic | D |
| game-5.txt | human | E |
| game-6.txt | classic | F |

The pauses give the old bots away (always 1.5 s). To compare the moves alone, cover the bracketed times.

Written by `TRANSCRIPT=deal-d STYLE=human npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/bots/measure.test.ts`.
