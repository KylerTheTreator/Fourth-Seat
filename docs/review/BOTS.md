# Bot strategy review (src/bots)

Read by hand against docs/RULES.md; nothing was run. Strength effects are estimates: run the soak (SOAK=n) after changing them.
The gaps the Bots team already listed (atomic hand not pursued, no memory of passed tiles) are left out.

1. **HIGH** src/bots/turn.ts:98-104, src/bots/profiles.ts:47. Beginner slips do harm only at the worst moment. A slip takes the second-ranked kind if it is worth at least 0.4 of the best. While two or more useless kinds are in the rack, the second is useless too, so the slip costs nothing. With 13 good tiles and one useless one, the second choice is a tile of the finished hand, worth `decay` = 0.45 of the best, which passes the 0.4 test. So a Beginner who is one tile from Mahjong breaks the hand on about 25% of its turns, although the comment promises it never breaks a finished group by accident. The test "keeps a hand that waits for one tile" (bots.test.ts:61-65) exempts Beginner. If jokers are idle (pairs hand), the slip can throw a Joker or a Blank.
   Fix:
   ```ts
   const second = ranked.find((r, i) => i > 0 && r.k !== JOKER && r.k !== BLANK);
   const slips = rng.next() < profile.slip && second !== undefined && second.rank > ranked[0].rank * BLUNDER;
   const choice = slips ? second! : ranked[0];
   // ...
   const BLUNDER = 0.6; // above every `decay`, so losing a whole step is never a slip
   ```
   Remove the Beginner exemption in the test. Effect: Beginner gets stronger and all-Beginner wall games (42%) should drop. If it becomes too strong, raise `missCall` (0.5 to 0.6), which looks human.

2. **MED** src/bots/turn.ts:32-52 and 76, src/bots/evaluate.ts:104-105. An Expert can refuse an exchange that wins on the spot. A hand that needs no joker is multiplied by 1.35 (`JOKERLESS_HOPE`), and a hand completed with the new joker is not. So a one-away hand with a finishing chance above 1 / 1.35 = 74% scores higher than the finished hand. By the formula: pair held of the missing pung, 2 naturals and 7 jokers unseen, wall 80, chance 0.80, score 1.08 against 1.00. Waiting on a Flower group with 5 unseen it still happens at wall 50 (1.18). `exchangeBlank` has the same fault: it demands a 1.3 times gain, so a winning swap is refused when the chance is above 77%. Beginner misses a winning joker exchange half the time and Intermediate 5% (`missExchange`, line 35), and Beginner's hand preferences can outweigh the win.
   Fix: take a winning exchange before the miss roll and before any scoring. Add to `Evaluator`:
   ```ts
   /** Do these concealed tiles complete a plan? */
   completes(have: Uint8Array): boolean {
     const { count, start, kind, low, high } = this.plans;
     for (let p = 0; p < count; p++) {
       let need = 0;
       for (let e = start[p]; e < start[p + 1]; e++) {
         const held = have[kind[e]];
         if (held < low[e]) { need = Infinity; break; }
         need += Math.max(0, low[e] + high[e] - held);
       }
       if (need <= have[JOKER]) return true;
     }
     return false;
   }
   ```
   In `exchangeJoker`, before `rng.next() < profile.missExchange`:
   ```ts
   const after = knowledge.have.slice();
   after[JOKER]++;
   for (const o of legal.options) {
     const k = kindAt(o.tile);
     after[k]--;
     const wins = evaluator.completes(after);
     after[k]++;
     if (wins) return { type: 'exchangeJoker', seat: view.seat, tile: o.tile, owner: o.owner, exposureId: o.exposureId };
   }
   ```
   In the loop of `exchangeBlank`, after `rack[k]++`: if `evaluator.completes(rack)`, return that exchange at once. Effect: small gain at every level. Rare, but the results screen reveals all racks, so a player can see it.

3. **MED** src/bots/claim.ts:18, src/bots/evaluate.ts:76. Expert gets a false 35% bonus for calling with a joker. The evaluator for the position after the call checks only the exposures already on the table (`ownJokers(view)`), not the one being made. Before the call the joker sits in the rack and cancels the jokerless bonus. After the call it has left the rack, so the hand counts as jokerless although the new exposure shows a joker. Expert therefore spends jokers on marginal calls too readily.
   Fix: add `jokerShown?: boolean` to the evaluator options (mind.ts:22 and evaluate.ts:60). In claim.ts:
   ```ts
   const called = mind.evaluator([{ kind: option.kind, size: option.size }], { jokerShown: option.jokers > 0 });
   ```
   In evaluate.ts:76 replace `!ownJokers(view)` with `!ownJokers(view) && !options.jokerShown`. Effect: fewer weak joker calls by Expert, slightly stronger or neutral.

4. **MED** src/bots/mind.ts:40-44. The private taste per card hand changes at the first discard. Its key is card + seat + first discard, and there is no discard during the Charleston. So a Beginner collects for one set of favourite hands through all passes, then gets a new random set as soon as play starts. The spread is large: e^3.2 = 24 times between the most and least liked hand, about 4 missing tiles at decay 0.45. It can therefore throw away what it just collected. The Charleston favourites also depend only on seat and card, so the Beginner in a given seat prefers the same hands every game. Intermediate has this mildly (taste 0.2).
   Fix: add `temper: string` to `BotContext` (types.ts), set by the session to a value fixed for the game, as in localSession.ts:270: `${seed}:${gameNumber}:bot:${player}`. Pass it through `createBotController` as a getter, like `rng`, and use `const salt = temper` in `tasteOf`. It must not go into the view or to other players. Effect: Beginner more consistent and somewhat stronger.

5. **MED** src/bots/evaluate.ts:75 and 103, src/bots/profiles.ts:47. Beginner's taste keeps full weight when a hand is nearly done. A disliked hand one tile away (0.45 x 0.2 = 0.09) loses to a favourite four tiles away (0.041 x 5 = 0.20), so the bot breaks up a waiting hand for a distant one. That looks random, not like a beginner.
   Fix: let the liking fade as the hand gets close. Keep it out of `this.worth`, store it as `this.liking[h]`, and in `weigh` multiply by `this.liking[hand[p]] ** Math.min(1, Math.max(0, distance - 1) / 4)` (precompute the five powers per hand to keep it fast). Effect: Beginner stronger near the end of a hand; tune together with item 1.

6. **MED** src/bots/evaluate.ts:83-103 and 146-156. Beginner and Intermediate keep collecting groups whose tiles are gone. For groups of 3 or more, Beginner (`scarcity: 0`) never looks at the table, even when all remaining copies are discarded or exposed. Intermediate only halves the worth when no copy is left, whether one or three tiles are missing, while one ordinary missing tile costs it 65%. Both can hold a pair of a dead tile to the end instead of switching.
   Fix: in `weigh`, before the `judge === 'count'` return:
   ```ts
   // Missing tiles that no longer exist must all be jokers.
   let gone = 0;
   for (let i = 0; i < open; i++) gone += Math.max(0, gaps[i] - live[gapKinds[i]]);
   if (gone > have[JOKER] + this.jokersToCome) return 0;
   ```
   Pass `gone` to `countOdds` and start it with `let chance = decay ** (distance + Math.max(0, gone - have[JOKER]))`. Effect: both levels switch in time; modest gain, fewer wall games at Beginner tables.

7. **MED** src/bots/defence.ts:26-29. Expert underrates an opponent with 12 exposed tiles. Four pungs or three kongs leave one concealed tile, so that player is waiting for the last tile whatever the wall count. `readiness` still scales by wall progress: at wall 70 it gives 0.26, so Expert may feed an obviously waiting hand.
   Fix: first line of `readiness`: `if (exposedTiles >= 12) return 0.85;`. UNSURE about 9-11 exposed tiles: the same scaling gives only 0.26 at wall 70, and a floor of 0.4 seems closer; check it against soak data. Effect: Expert deals in less often against three or four exposures.

8. **MED** src/bots/turn.ts:80-97, src/bots/evaluate.ts:67. On the last discard (wall empty) Expert still values its own hand. `Math.max(0.4, ...)` pretends draws are left, but nobody draws again and an unclaimed discard ends the hand (R12.2). It can throw a dangerous tile to protect a hand that can no longer win in practice.
   Fix: in `discard`: `const over = danger !== null && view.wallCount === 0;`, start with `let rank = over ? 0 : keepScores[k];`, and use `(over ? 0 : top)` for `top` in the danger term. It then throws the safest tile, a Joker included (R6.3). Effect: fewer late deal-ins, more wall games by a small margin.

9. **MED** src/bots/profiles.ts:53, src/bots/turn.ts:85. Intermediate has `caution: 0` and never looks at opponents' exposures when discarding, not even at three exposures with the wall nearly empty. Players will notice it feeding an obvious hand, and only Expert differs.
   Fix: `caution: 0.4` for Intermediate, and in turn.ts compute danger for it only when it is obvious: `profile.caution === 1 || (profile.caution > 0 && view.seats.some((s, i) => i !== view.seat && !s.dead && s.rackCount <= 7))`. Effect: Intermediate somewhat stronger, more wall games. UNSURE about the right weight, because its scores are on the counting scale; tune by soak.

10. **MED** src/bots/plans.ts:34-41, src/bots/defence.ts:111, src/bots/claim.ts:18, src/bots/turn.ts:62-69. Time risk on big custom cards. Only the plan list without exposures is cached. With exposures, the whole card is filtered again on every decision: for the bot itself, for each exposed opponent (Expert) and for each call option. `exchangeBlank` also scans all plans once per different discarded kind, up to 34 scans in one decision. A card may have 100,000 variants (validate.ts:191), and the soak's "largest card" test uses 200 hands of ordinary size. UNSURE about the time on a phone: not measured.
    Fix: cache by exposures too:
    ```ts
    const byExposure = new WeakMap<Card, Map<string, Plans>>();
    // in plansFor, when exposures.length > 0:
    const key = exposures.map((e) => e.kind + e.size).sort().join();
    let known = byExposure.get(card);
    if (!known) byExposure.set(card, (known = new Map()));
    let plans = known.get(key);
    if (!plans) {
      if (known.size >= 16) known.clear();
      known.set(key, (plans = build(card, exposures)));
    }
    return plans;
    ```
    In `exchangeBlank`, make one shortlist from an evaluator whose `live` is raised by 1 for every retrievable kind, then only call `score` per kind. (Reusing the normal shortlist would miss hands that count as dead because the needed tile is in the discards.) Effect: no change in strength.

11. **LOW** src/bots/turn.ts:94. House rule Blanks: Expert may throw a Blank as a "safe" tile early in the game. The evaluator gives a Blank no value, so its only protection is 2% of the best score. The danger subtracted from an ordinary useless tile can exceed that when the own hand is weak.
    Fix: `if (k === BLANK) rank -= top * 0.5; else if (k === JOKER) rank -= 1e-6 + top * 0.02;`. Effect: small gain with Blanks on.

12. **LOW** src/bots/charleston.ts:40. The Charleston slip has no limit: a Beginner takes the second choice 25% of the time per tile, even when it breaks a finished pair or pung and the first choice was free. With Blanks on it can also pass a Blank, which line 33 calls the last thing to give away.
    Fix: slip only if `ranked[1].k !== BLANK && ranked[1].rank > ranked[0].rank * 0.6`. Effect: Beginner slightly stronger.

13. **LOW** src/bots/turn.ts:91 and 106. House rule Hot wall (R14.1): Expert ignores it. With 20 or fewer tiles in the wall, the discarder of a kind not seen before pays all three shares (4V, not 2V).
    Fix: `const hot = view.rules.hotWall && view.wallCount <= 20;`. For a kind with no copy in the discards or exposures, use `danger.cost[k] * STAKE * 4`: the thrower then pays 4V where it would pay V if somebody else threw the tile or nothing at a wall game. Effect: only with this rule on; fewer costly deal-ins.

14. **LOW** src/bots/turn.ts:84-95 and 36-48. When no hand is possible any more, every score is 0 and the random tie-break (`top * 1e-6`) is 0 too. Beginner and Intermediate then discard in rack order, lowest Bam first, which is a visible pattern. Such a bot also never takes an exposed joker (`0 > 0` is false), so it leaves it for the others.
    Fix: tie-break `(top * 1e-6 + 1e-7) * rng.next()`; in `exchangeJoker` start with `let best = evaluator.score(rack, shortlist) * SAME || -1;`. Effect: negligible on strength.

15. **LOW** src/bots/know.ts:49. Jokers in the exposure that killed a hand cannot be exchanged (R10.8), but they are counted as obtainable, so `jokersToCome` is too high for the rest of the game.
    Fix: count a joker only if `!seat.dead || (view.rules.deadHandJokersExchangeable && (seat.dead.exposureId === null || e.id < seat.dead.exposureId))`, the engine's own test in play.ts:50-57. Effect: tiny, Expert only.

16. **LOW** src/bots/challenge.ts:16. Manual dead-hand mode: no bot, Expert included, challenges a hand that is dead because its tiles are gone (R10.1 cause 2). Only exposures that fit nothing are noticed.
    Fix, Expert only and only with `view.rules.blanks === 0`: pass `handsMatchingExposures` its third argument, the public tiles: unclaimed discards (without the discard in an open call window) and the real tiles in all other players' exposures. Effect: small, only in manual mode.
