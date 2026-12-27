# Key (do not read before judging)

Six games written out move by move. Three deals, each played once by the old bots ("classic") and once by the new ones ("human"), with the
same levels in the same seats: East Beginner, South Intermediate, West Expert, North Intermediate. The deals were not picked: they are the
first three seeds tried.

| File | Bots | Deal |
|---|---|---|
| game-1.txt | human | B |
| game-2.txt | classic | A |
| game-3.txt | classic | C |
| game-4.txt | human | A |
| game-5.txt | classic | B |
| game-6.txt | human | C |

The pauses give the old bots away (always 1.5 s). To compare the moves alone, cover the bracketed times.

Questions for a reader: which players feel like people, which move was odd, who seems strongest? Written by
`TRANSCRIPT=deal-a STYLE=human npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/bots/measure.test.ts`.
