# Rules audit (independent reviewer; may fix src/engine and src/card)

Fourth Seat is an American Mahjong browser app (docs/BRIEF.md). The rules engine (src/engine) and card matcher/analyzer (src/card) were
written by two teams that are now finished. You are a fresh pair of eyes: find where the code and docs/RULES.md disagree, or where
RULES.md itself is wrong about American (NMJL-style) Mahjong as commonly played, and fix it.
Read first: docs/TEAM.md, docs/RULES.md (all 51 edge cases), docs/ARCHITECTURE.md, then src/engine and src/card with their tests.

## Do
1. Rule-by-rule audit: for every rule and edge case in RULES.md, find the code and the test that proves it. Missing test -> write it.
   Wrong behaviour -> fix it with a test. Keep a table in docs/RULES_AUDIT.md (rule id, status, test name, note).
2. Areas that deserve the most suspicion: Charleston (blind pass on first-left and last-right only, stop vote needs one objection, courtesy
   pass negotiated to the lower number), call priority (Mahjong beats exposure; then next in turn order), calling only for pung/kong/quint/
   sextet (never for a pair or single unless it is Mahjong), jokers (never in singles or pairs, never passed, joker exchange only on your
   turn after drawing or calling, exchange from any exposure including your own, discarded jokers are dead), concealed hands (X/C),
   dead hands and who keeps playing, wall game, scoring (self-pick doubles for all, discarder pays double, jokerless bonus except
   Singles & Pairs, dealer/East rules per RULES.md), flowers, wrong tile counts, redaction (no leak of racks, wall or passes).
3. Run the long soak with the real 54-hand practice card (`SOAK=500` style; see src/engine tests) and check invariants + that every
   category of hand on the practice card is actually winnable by the matcher (construct a winning 14 for each of the 54 hands, with and without jokers where legal).
4. Saved states and custom cards are untrusted input: confirm session/app validate before calling the engine (read only; report gaps to the CEO, do not edit other folders).

Do not change exported type shapes in src/engine/types.ts or src/card/types.ts without messaging the CEO first (other teams are building on them).
Default test run must stay fast (long soaks behind the SOAK env var). Run `npx vitest run --pool=forks --maxWorkers=1 src/engine src/card` only.

Message the CEO "audit v1 committed" after the first batch of fixes (so they can merge early), then a final report in the docs/TEAM.md format,
listing every behaviour change. Commit often. 8 GB laptop: one heavy command at a time; no browser.
