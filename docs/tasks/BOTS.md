# Bots team (owner of src/bots)

Fourth Seat is an American Mahjong browser app (docs/BRIEF.md). You build the computer players.
Read first: docs/TEAM.md, docs/ARCHITECTURE.md, docs/RULES.md, src/bots/types.ts, src/engine/types.ts, src/card/types.ts, src/card/index.ts.

State of main: `src/card` is real (matcher + analyzer; `analyzeHand`/`analyzeCard`, HandAnalysis has `improves`).
Analyzer notes from the Card team: leave jokers in exposures, and a discard you could still claim, OUT of `knownDeadTiles`.
`src/engine` is still stubs on main (Engine team is on it). Code against the contracts in src/engine/types.ts and build
small hand-made views for unit tests. When the CEO tells you the engine is merged: `git merge main`, then add the soak test below.

## Deliverables
- Every difficulty named in src/bots/types.ts, clearly different in strength. Bots never cheat: only the information in their own PlayerView.
- Charleston: pick candidate hands, pass the least useful tiles, never pass jokers, blind pass, second-Charleston vote, courtesy pass.
- Play: discard choice (progress toward the best few hands, weighted by tiles still live), switching hands when one dies,
  calling only when the target hand allows exposure and the call helps, joker exchange when it helps, always declare Mahjong when legal.
- Expert: defence (don't feed visible exposures late in the game, track dead hands), better hand selection (value x probability), cheap look-ahead if it fits the time budget.
- Beginner: plausible human-like mistakes (tunnel vision on one hand, misses some calls), but always legal and never stalls.
- Deterministic given the seeded RNG passed in. Time budget per decision on a mid-range phone: under 50 ms (beginner/intermediate), under 150 ms (expert).
- Tests (vitest) for each decision type. After the engine merge: 4 bots play 200+ full games through the real engine with zero illegal
  actions and zero hangs; print win rate, wall-game rate and ms/decision per difficulty; expert must clearly beat beginner in mixed tables.

## Milestones (message the CEO)
- "bots v1 committed": all difficulties make legal decisions against the contract, tests green.
- "bots v2 committed": soak against the real engine done, with the numbers.

Report in the format in docs/TEAM.md. Only touch src/bots. Commit often. 8 GB laptop: run vitest only on your own folder (`npx vitest run src/bots`), one heavy command at a time.
