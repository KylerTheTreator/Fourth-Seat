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
