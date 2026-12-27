# Key, round 3 (do not read before judging)

Sixteen games from eight new deals, each played once by the old bots ("classic") and once by the new ones as they are after the last tuning
pass ("human"), with the same levels in the same seats: East Beginner, South Intermediate, West Expert, North Intermediate. The deals were
not picked: they are the next eight seeds after round 2. The order was shuffled.

| File | Bots | Deal |
|---|---|---|
| game-1.txt | human | N |
| game-2.txt | human | L |
| game-3.txt | human | H |
| game-4.txt | classic | I |
| game-5.txt | classic | G |
| game-6.txt | classic | M |
| game-7.txt | classic | K |
| game-8.txt | human | G |
| game-9.txt | human | I |
| game-10.txt | classic | J |
| game-11.txt | classic | L |
| game-12.txt | classic | N |
| game-13.txt | human | J |
| game-14.txt | human | K |
| game-15.txt | classic | H |
| game-16.txt | human | M |

The pauses give the old bots away (always 1.5 s). To compare the moves alone, cover the bracketed times.

Written by `TRANSCRIPT=deal-g STYLE=human npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/bots/measure.test.ts`.
