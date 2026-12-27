# Human-like bots: research and specification

Researcher's report for the implementer and the owner, 2026-12-27. No production code was changed.

Every important claim is marked **[S]** sourced (a page that states it), **[T]** common teaching advice (with a link), or **[I]** our inference. "Search only" means only a search summary was seen, not the page.

## Summary in plain words

American Mahjong: four players each collect a 14-tile "hand" that must match one line on a printed card. Before play they swap unwanted tiles (the **Charleston**). Then they take turns drawing and throwing away tiles, may **call** someone's throwaway to complete a group (which puts it face up, **exposing** it), and use wild **jokers**.

1. The owner's complaint has a measurable cause in our code. Our Beginner makes about **2.2 big mistakes per game**. About 80% of them come from **one setting**: a random private "liking" for card lines that has nothing to do with the tiles dealt. Our deliberate dice rolls cause far fewer. (Section 3.)
2. None of our bots has a **plan**. Each decision starts from zero, looks at every line on the card at once, and can change direction for free. People hold one to three candidate hands and are reluctant to drop them.
3. The top two levels are inhuman in the other direction: the Expert does exact probability sums, reads opponents from every discard, and in mixed tables handed an opponent the winning tile only 2 times in 80.
4. The research that works best learns from millions of human games, which we do not have. What transfers: limit what a bot **notices and plans**, never spoil the final choice at random, and keep each bot consistent.
5. Recommendation: give every bot a short list of target hands that it sticks to, obvious-first discarding, a list of things it would never do, rule-of-thumb defence, and thinking time that follows how hard the choice is. The post-game review keeps its idealised judge untouched.

## 1. What is known about making game AI feel human

"Corpus" = needs a collection of human games. Most strong evidence is **move prediction** (does the model pick the human's move?), which is not the same as **perception** (do people think it is a person?).

| Idea (two sentences) | Evidence that it feels human | Corpus |
|---|---|---|
| **Maia / Maia-2** (chess): a network learns what players of a given rating actually play. Maia-2 makes one model cover all ratings. | [S] Prediction only: Maia-2 about 53% top-1. [Maia](https://arxiv.org/abs/2006.01855), [Maia-2](https://arxiv.org/html/2409.20553v2) | yes, huge |
| **Allie** (chess): predicts moves and thinking time, and searches longer where humans would think longer. | [S] 55.9% move match vs 51.6% Maia; think-time correlation 0.70; 7,483 games. In a survey 28.9% strongly agreed it was human-like vs 24.8% for Maia, a modest gap. [paper](https://arxiv.org/html/2410.03893) | yes |
| **piKL / KL-regularised search** (chess, Go, Hanabi, Diplomacy): search for good moves but penalise straying from a model of what humans do. Used in Cicero. | [S] Better prediction and strength than imitation alone ([paper](https://arxiv.org/abs/2112.07544), [Diplomacy](https://ar5iv.labs.arxiv.org/html/2210.05492)). [I] A hand-written "ordinary player" preference could replace the learned model; untested. | yes |
| **KataGo Human SL** (Go): a network imitates a chosen rank and can be blended with strong search. | [S] Its config warns that low temperature copies the majority vote and loses individual blunders, and that blending in search can stop play being human-like. [config](https://raw.githubusercontent.com/lightvector/KataGo/master/cpp/configs/gtp_human5k_example.cfg) | yes |
| **Weakened engines** (Stockfish, Chess.com bots): pick among top moves with a random bonus, or blunder on purpose. **Known not to work.** | [S] Stockfish skill levels add randomness ([source](https://raw.githubusercontent.com/official-stockfish/Stockfish/master/src/search.cpp)). Players report strong moves mixed with absurd ones: [Lichess thread](https://lichess.org/forum/game-analysis/why-is-stockfish-level-1-so-difficult--inconsistent-to-beat), [Chess.com thread](https://www.chess.com/forum/view/for-beginners/chess-bots-with-less-obvious-blunders) (both search only, anecdotal). | no |
| **"Intelligent mistakes"**: cutting computation produces errors no human would make. Choose errors that look natural. | [S] A game developer's article, opinion not study. [article](https://www.gamedeveloper.com/programming/intelligent-mistakes-how-to-incorporate-stupidity-into-your-ai-code) | no |
| **Limited-planning model** (four-in-a-row): shallow search that prunes, adds noise, and randomly fails to notice features (attention lapses). Experts plan deeper and miss less. | [S] The best perception result for a hand-built model: 30 observers told model from human only 55.4% of the time (chance 50%). [paper](https://www.cns.nyu.edu/malab/static/files/publications/2023_Opheusden,Kuperwajs,Galbiati,BnayaLi,Ma.pdf) | small one, to fit numbers |
| **Quantal response / softmax**: better choices are picked more often, not always. | [I] Fine among near-equal choices; independent noise on every decision is a likely source of "dumb, then brilliant". No perception study found. | no |
| **Level-k / cognitive hierarchy**: players differ in how many steps they think about others. | [S] Predicts lab games, average about 1.5 steps ([Camerer et al.](https://econpapers.repec.org/RePEc:oup:qjecon:v:119:y:2004:i:3:p:861-898.), search only). [I] Level 0 ignores opponents, level 1 reads exposures and discards. | no |
| **Human timing**: people think longer when thinking pays off. | [S] Behaviour in 12M chess games ([Russek et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC12553403)). Not a perception test. | no |
| **Commitment, personas, tilt**. | [I] No controlled evidence found that bot personas or plan inertia raise humanness. Treat as design hypotheses. Tilt is real in poker players ([study](https://pubsonline.informs.org/doi/pdf/10.1287/mnsc.1090.1044), search only). | no |

Also: [S] in a 24-person chess [Turing test](https://www.sr-research.com/case-studies/can-you-spot-an-ai-chess-engine-the-turing-test/), full-strength Stockfish was spotted 75% of the time and Maia often passed as human. [S] Players detected rule-based bots more easily than learned ones in a fighting-game [study](https://openlab.ncl.ac.uk/research/bot-or-not-user-perceptions-of-player-substitution-with-deep-player-behavior-models), a caution for our approach. [S] For riichi mahjong, [Suphx](https://arxiv.org/abs/2003.13590) has a recognisable defensive style (search only); we found no human-likeness evidence for NAGA or Mortal.

## 2. How people really play American Mahjong

Sources are mostly teachers' blogs and Tom Sloper's columns, so read numbers as conventions. We did **not** open Elaine Sandberg's books, Michele Frizzell / Mahjong Central or Modern Mahjong, and found no usable Reddit threads.

### By phase and level

| | New player | Regular club player | Strong player |
|---|---|---|---|
| Sorting, choosing | [S] Sorts by suit and number, hunts the card line by line, locks onto one hand or chases a high value ([MKE](https://www.mkemahjong.com/blog/hand-selection-101), [Bougie](https://www.bougiemahjong.com/blogs/mahjong-guides/american-mahjong-beginner-mistakes)) | [T] Thinks in card sections, holds 2–3 candidates through the Charleston, then narrows ([MKE](https://www.mkemahjong.com/blog/hand-selection-101), [Mahj Parlour](https://mahjparlour.com/blog/how-to-choose-a-hand-in-american-mahjong/)) | [S] Reads sections at a glance; looks at jokers, then pairs, then what goes with the pairs ([Sloper 725](https://sloperama.com/mahjongg/column2/column725.html)) |
| Charleston | [S] Passes pairs without checking the card, or clings to useless ones | [T] Keeps pairs, flowers, versatile tiles; splits an unwanted pair across two passes ([I Love Mahj](https://ilovemahj.com/american-mahjong-strategy), [Pals](https://mahjongpals.com/guides/mahjong-tips)). [S] Removes junk, does not aim at one hand without a strong holding ([Sloper 762](https://sloperama.com/mahjongg/column2/column762.html)) | [S] Remembers what did not come back and who kept what ([FAQ8](https://sloperama.com/mjfaq/mjfaq08.html)) |
| Commit / switch | [S] Keeps going when needed tiles are gone | [T] Favourite by the end of the first Charleston, one hand by the second or third draw. Switches when key tiles are dead or exposed, a backup is now closer, or after 5–7 draws with nothing ([Pals](https://mahjongpals.com/guides/mahjong-tips)). Never after exposing into one line | [S] Recounts distance every few turns, counting unstarted pairs as harder ([MKE](https://www.mkemahjong.com/blog/hand-selection-101)) |
| Calling | [S] Calls the first throwaway that completes a group; exposes too much ([FAQ8](https://sloperama.com/mjfaq/mjfaq08.html), Bougie) | [T] Does not call early; a common bar is about 7 tiles already in place; will not break a flexible pair for a group (Pals, I Love Mahj) | [T] Delays exposing jokers and splits them between groups |
| Jokers | [S] Misses joker exchanges; plans jokers into pairs (not allowed) | [T] Takes exchanges, sometimes just to deny others ([FAQ8](https://sloperama.com/mjfaq/mjfaq08.html)) | [T] "Joker bait": throws a spare hoping to redeem a joker later. [S] Discarding a joker can be right: hand cannot use it, going jokerless, or safe defence ([FAQ19](https://sloperama.com/mjfaq/mjfaq19.html)) |
| Reading, defence | [S] Watches only their own rack ([Bougie](https://www.bougiemahjong.com/blogs/mahjong-guides/american-mahjong-beginner-mistakes)) | [I] Reacts to exposures, late and unevenly. [S] "Never discard to a third exposure", second "at great risk" (quoted in [FAQ8](https://sloperama.com/mjfaq/mjfaq08.html)) | [S] Combines exposures, dead key tiles and discards ([Sloper 710](https://sloperama.com/mahjongg/column2/column710.html), [755](https://sloperama.com/mahjongg/column2/column755.html)); throws a tile that is heating up while the wall is long ([724](https://sloperama.com/mahjongg/column2/column724.html)) |
| Endgame | [I] Keeps building | [T] Far from winning, defends; a game with no winner beats feeding one ([I Love Mahj](https://ilovemahj.com/american-mahjong-strategy)) | [S] "Dogging": deliberately breaks up the hand, saves safest tiles, jokers last (FAQ8). Three phases: develop, attack, defend ([Sloper 542](https://sloperama.com/mahjongg/column2/column542.html)) |

**Blind pass, stopping, courtesy.** [S] A blind pass (handing on incoming tiles unseen) is only possible on the first-left and last-right passes and tells others your rack is strong ([BAM](https://www.beginnersmahjong.com/news/the-blind-pass)). [T] Stop the second Charleston when you cannot find three tiles you can spare ([I Love Mahj](https://ilovemahj.com/american-mahjong-strategy), [Pals](https://mahjongpals.com/guides/mahjong-tips)); BAM suggests a higher bar, about 10 tiles toward one hand. [S] The courtesy swap across survives a stop, and stopping annoys some tables ([Sloper FAQ28](https://sloperama.com/mjfaq/mjfaq28.html)).

Safety rules of thumb [T]: tiles already thrown and not called are safer; three visible copies mean the fourth cannot complete anyone's pair (not flowers, which have eight); late flowers are dangerous ([Sloper 670](https://sloperama.com/mahjongg/column2/column670.html), [755](https://sloperama.com/mahjongg/column2/column755.html)).

**Essentially never** [I]: pass a joker (rules forbid it); at club level and above, throw a joker early from a live hand that can use it, think hard over an obviously useless tile; strong players do not feed an obvious three-exposure hand while far from winning or miss an open joker exchange. Do **not** make absolute: passing a pair or a flower, throwing a joker late, declining an exchange. All have legitimate cases.

**Tempo.** [S] Early turns go very quickly, the middle slows, the endgame slows a lot (Sloper 542). The Charleston should move (725). Players are advised to decide during others' turns ([Mahjician](https://mahjician.com/blog/mahjong-etiquette-unwritten-rules)) and to take equal time on every draw so timing reveals nothing (FAQ8), which strong players try to do and others do not [I].

### What people say feels fake in the apps

From US App Store written reviews via Apple's public review feed (Real Mah Jongg = RMJ, Mahjong 4 Friends = M4F). Themes in our rough order of frequency; not a systematic count. No Reddit or Google Play reviews were obtained; nothing found on the League's own game.

1. **Win too fast with implausible hands.** [S] "The Bot almost always wins and it wins fast. This is not realistic." (M4F, [page](https://apps.apple.com/us/app/mahjong-4-friends/id1552704332)). RMJ reviewers cite concealed hands won very early ([page](https://apps.apple.com/us/app/real-mah-jongg/id1249840399)).
2. **Bots get all the jokers.** [S] "bots always get 3-4 jokers" (M4F); "the computers get 3 out of 3 or 4 out of 4 all of the time" (RMJ).
3. **"Cheating"**, including "seem to predict their tiles" (M4F). Developers answer that bots see only public tiles ([I Love Mahj](https://ilovemahj.com/kb/67000755046)) and that random walls "can feel 'wrong'" ([MyJongg](https://myjongg.net/help)).
4. **Too dumb.** [S] Missing joker swaps: "Even on the hardest difficulty the bots will discard a tile they could swap for a joker" ([Maylee](https://apps.apple.com/ca/app/maylee/id6758261607)). No defence: throwing the obviously needed tile into three exposures (RMJ).
5. **Choices no person would make**, e.g. a huge joker-filled group exposed very early (RMJ); bots that all play the same way (M4F, Hong Kong style).

[S] I Love Mahj expects a 22.5% win rate among equal players ([source](https://ilovemahj.com/kb/67000755046)), which implies about 10% of games with no winner [I]; one RMJ reviewer says about 5% in live play.

## 3. Audit of our bots

### How each level is produced today (`src/bots`)

Every decision is independent: digest the view, weigh **every concrete version of every card line**, add them up, pick the best (`mind.ts`, `evaluate.ts`). There is no memory and no plan. The levels differ only by numbers in `profiles.ts`.

- **Beginner:** counts missing tiles; ignores what is on the table; only the single best line matters (`focus: 12`); a random per-line liking from 0.11x to 9x (`taste: 2.2`, an 81-fold spread); 30% chance to throw the second-best tile (`slip`); 60% chance to ignore any call, 50% per turn to ignore a joker exchange; never defends.
- **Intermediate:** counts missing tiles, notices scarce ones, spreads over a few lines, small dice (2–5%), defends at weight 0.4 and only against players with 6+ exposed tiles.
- **Expert:** probability estimate per line from live tile counts, expected claims and joker supply; full defence (`defence.ts`): weighs every line consistent with each opponent's exposures, lowers lines using tiles they threw, remembers every tile they let pass, uses a readiness curve fitted to bot games. No dice.
- **Pacing** (`session/speed.ts`): a flat delay per kind of move (normal speed: discard 1.5 s, pass 0.9 s, draw 0.6 s) ±25%, identical for all levels and all difficulties of choice.

### Measured (40 games per level, four bots of one level; a throwaway script, not committed)

"Judge" = the post-game review's verdict (`judgeAction`), which **is** the Expert, so Expert mistakes are zero by construction. "Big mistake" = loses 30% or more of the position.

| Per bot per game unless stated | Beginner | Intermediate | Expert |
|---|---|---|---|
| Games with no winner | 19 of 40 | 4 of 40 | 1 of 40 |
| Wins per bot, share of games | 13% | 23% | 24% |
| Big mistakes on a discard | 2.2 | 0.26 | 0 |
| Big-mistake rate: easy / medium / hard choices | 2.8 / 9.6 / 11.9% | 0 / 2.0 / 1.5% | 0 |
| Discards that move its nearest hand further away for no reason | 1.5 | 0.04 | 0.31 |
| Discards while aiming at a hand 2+ tiles worse than its best | 4.2% | 0% | 0.6% |
| Jokers thrown, per table per game (not per bot) | 0.5 | 0.8 | 0.9 |
| Calls made / good calls the judge says it missed | 0.44 / 1.6 | 0.49 / 0.28 | 1.2 / 0 |
| Joker exchanges | 0.09 | 0.18 | 0.43 |
| Target-line switches (of which A→B→A, per 100 bot-games) | 1.1 (6) | 0.74 (6) | 1.1 (14) |

"Easy" = at least half of the possible discards were about as good as the best; "hard" = under a fifth were. "Target line" = the line with the highest weight after a discard, a proxy. Mixed tables (beginner, 2x intermediate, expert; 80 games): wins 10 / 20 / 35%; handed someone the winning tile in 22.5 / 17.5 / 2.5% of games. The Expert also gave up 20% or more of its own hand for safety 24 times in 160 bot-games, 11 times by throwing a joker.

**Which Beginner setting causes the blunders** (same 40 deals, one change at a time):

| Change | Big mistakes per bot-game | Needless set-backs | Wins per 160 |
|---|---|---|---|
| none | 2.21 | 1.46 | 21 |
| `taste: 0` | **0.41** | **0.05** | 33 |
| `slip: 0` | 1.81 | 1.25 | 24 |
| `focus: 3` | 2.25 | 1.46 | 19 |
| `missCall: 0` | 2.26 | 1.36 | 24 |
| taste, slip, focus all off | 0.39 | 0.03 | 35 |

### Mechanisms likely to produce "dumb blunder, then galaxy-brain move"

Ordered by our estimate of harm. Numbers above; the rest is [I].

1. **Random per-line taste** (Beginner). The bot chases a line its tiles do not suggest, throwing what a person would obviously keep; when something gets within 1–2 tiles the taste fades (`FADE`) and it suddenly plays well. This is the owner's complaint in code.
2. **No plan, free switching.** A flip costs nothing, including right after the Charleston. Nothing keeps a bot from passing a tile and wanting it next turn.
3. **Whole-card arithmetic.** Every line, every suit, every decision, in milliseconds. The Expert's "odds" judgement produces throws that look like blunders (0.31 per game move further from the nearest hand) but are clever averaging.
4. **Exact defence.** Perfect memory of passed tiles and inference over all lines; near-zero deal-ins; jokers thrown for safety early enough to look insane.
5. **Independent dice.** `slip`, `missCall`, `missExchange` re-roll every time: the same exchange ignored now and taken two turns later; the same kind of call taken once and ignored next.
6. **Calling is inverted for beginners.** Real beginners over-call (section 2); ours calls 0.44 times a game and misses 1.6 good ones.
7. **Uniform timing**: the same pause for junk and for a turning point, and instant perfect exchanges.
8. **Clones.** Intermediate and Expert opponents differ only in seat.

## 4. Recommendation

### Principles

1. **Mistakes come from what a bot notices, remembers, knows and is committed to, never from a dice roll on the final choice.** Noise is allowed only between near-equal options.
2. **One bot is one person for a whole game.** Same habits, same plan until there is a reason, a missed thing stays missed until something draws attention to it.
3. **Nothing a person could not see or work out at the table**: tiles away, visible copies, rules of thumb. Not joint probabilities over every line.
4. **Cap both tails**: no absurd moves at any level, no clairvoyant ones either.
5. **The judge stays ideal.** `judge.ts` calls `chooseTurn`, `chooseClaim`, `choosePass`, `gifts`, `weighDiscards` and `PROFILES.expert`. Build the human policy in new files (e.g. `src/bots/human/`) on top of the evaluator, and leave those paths behaving exactly as now.

### Level table (starting values, all [I], to be tuned)

| | New | Club | Strong |
|---|---|---|---|
| Candidate lines held | 1, rarely 2 | 2–3 | 3–4, then 1–2 |
| Lines it can "see" | familiar sections only | whole card, ranked by tiles away | whole card, plus live tiles |
| Drops a plan when | it is visibly impossible, noticed late | a key tile is dead, a backup is 2+ tiles closer, or 6 draws stall | a backup is 1+ tile closer and as live |
| Calls | first group for its favourite, early | when 7+ tiles in place | when it helps and does not give the hand away early |
| Joker exchange | notices when the drawn tile matches; misses some older ones | always for useful or free swaps | plus occasional bait |
| Defence | none | rule of thumb at 2+ exposures, sometimes late | reads likely lines, dogs deliberately |
| Memory of the table | own rack | exposures, recent discards | counts copies of tiles it cares about, passes |

### Mechanisms, in order of effect per unit of work

**M1. Remove the noise makers (hours).** Delete `taste` as a per-line multiplier, `slip` and `BLUNDER` from the bot policy. If variety is wanted, a mild section preference (at most ±20%, fixed by `temper`) that only breaks near-ties between lines the deal already supports. Expected: about 80% of big Beginner mistakes gone [measured]. The Beginner also gets stronger, so weaken it through M2 and M4, not dice.

**M2. A plan with memory (the main work).**
- Keep a small plain-data `BotMemory` per bot per game: candidate line ids, stage, draws without progress, things noticed.
- Choose candidates from the deal the way people do: jokers, pairs, tiles in place, tiles away. No odds. Lines needing many pairs count as further.
- Restrict evaluation to candidates: `Evaluator.score` and `withoutEach` already take a `shortlist` of plans, so filter it by line id. This is cheaper than today.
- Stages: **explore** (first Charleston: pass junk, keep 2–4 options) → **lean** (favourite plus backup) → **committed** (after exposing, or late) → **dogging** (cannot win; stays on, no return).
- Switch only by the level table's rule (hysteresis). Never A→B→A.
- When a plan dies, pick the new one from what is on the rack now, and take a visible pause.
- Contract change: `ctx.memory` in, updated memory out, owned by the seat controller, reset each game. "Same view + card + rng + memory = same action". On resume or a dropped guest, rebuild from the current rack if missing. Replays store actions, so they are unaffected. Touches `src/session` and `src/net`, which have other owners.

**M3. A "would never" filter (small).** Applied to the ranked choices before picking, all levels unless noted: never discard a tile the leading candidate needs while a tile used by no candidate is in the rack; never break a pair or group the leading candidate needs while junk remains; never throw a joker unless no candidate can use one or it is dogging; never miss a swap that wins; (club, strong) never ignore a swap using a tile it was about to throw; never expose a large joker-filled group in the first few turns unless it brings the hand to within 2; (club, strong) never throw an untested tile that fits an opponent's three exposures when another tile is as useful.

**M4. Obvious-first discarding.** Sort tiles into tiers as a person would: (0) used by no candidate, (1) only by the backup, (2) spare copy, (3) needed. Throw from the lowest tier. Inside a tier use habits: early, throw popular tiles that will get hot (winds, flowers you do not need); late, prefer already-thrown ones. Softmax only among tiles that are close in the same tier. Errors can then only come from holding the wrong candidates, which is how people err.

**M5. Calling and exchanges by rule, not dice.** Replace `callEdge`/`missCall` with the level table: the New bot calls eagerly and pays for it; Club waits for 7 in place; Strong weighs what the exposure reveals. Replace per-turn `missExchange` with "noticed or not" stored once per (exposed group, tile); a freshly drawn tile is always more noticeable.

**M6. Human defence.** For the bots (not the judge) replace `assessDanger` with: threat = number of exposures and how late it is; for a threatening player guess 1–3 lines that fit the exposures; safe = already thrown recently or three copies visible; danger = fits the guess, or a late flower. New: none. Club: reacts from two exposures, and may notice a new exposure one turn late. Strong: reacts at once. Once a bot decides to dog, it stays dogging.

**M7. Thinking time that follows the choice (session work).** The bot decides first and returns a weight; the session scales the delay: snap (drawn junk thrown straight back) 0.5x, normal 1x, close call between tiles 1.8x, change of plan / call / exposure 2.5–3x, with a skewed jitter and quicker early turns. Charleston: longer first pass. Speed settings still scale everything and "instant" stays 0. **The call-window pause must not depend on a bot's rack**, or timing leaks who holds pairs. Add a short beat before a joker exchange ([S] one RMJ review asks bots to stop taking jokers so fast).

**M8. Three different people.** From `temper`: section preference, stubbornness (switch margin), call appetite, defence alertness, pace. Small spreads. Tilt: skip for now.

Order to build: M1, M3, M2+M4, M5, M6, M7, M8. M1 and M3 can ship alone.

### How to measure it

1. **Scenario tests** ("a person would / would never"), each over many seeds: keeps four tiles that fit one line rather than chase another; never throws a needed pair while holding junk; takes a free joker swap (club+); New calls the first useful group, Club does not at 4 in place; does not switch after one bad draw; switches when the key tile is dead; does not feed three exposures (club+); New does not notice exposures; after dogging never rebuilds; same kind of decision answered the same way twice.
2. **Error shape** with the judge (reuse the table above): big-mistake rate near zero on easy choices and rising with difficulty. Starting targets per bot-game: New ≤1, Club ≤0.4, Strong ≤0.15; jokers thrown per table ≤0.2.
3. **Superhuman detector**: count switches to a line 2+ tiles further, safety sacrifices with no visible threat, jokers thrown, "needless set-backs", deal-in rate (Strong should be low, not near zero).
4. **Consistency**: plan changes per game (about 0–2), A→B→A = 0, no call of a kind it just threw.
5. **Blind comparison**: render old and new games as move-by-move text, shuffled, and ask an experienced player "which opponent is a bot, which move was odd?". The owner does not play, so this needs a recruited player; an AI reader is a weak stand-in [I].
6. **Strength ladder and review**: `SOAK=1` "ranks the levels" test stays green (Expert > Intermediate > Beginner); `calibration.test.ts` stays green with unchanged judge (Expert bot ≥95 on the review, so the new Strong bot must deviate only in low-cost ways). Watch games-with-no-winner: aim roughly 5–20% for mixed tables, and higher is normal for beginners.
7. **Time per decision** on a phone: existing limits (50 ms, 150 ms Expert); the soak prints it.

### Risks and open questions

- **All thresholds are guesses.** No corpus exists; the levels need tuning against the soak numbers and, ideally, one real player.
- A plan with memory will make bots **weaker**, especially Strong. If Strong falls below ≥95 on the review or below Intermediate, widen its candidate list before anything else. Do not lower the judge.
- Candidate selection must work on **any imported card**; use only line structure and section names, never knowledge of particular lines.
- Rule-based bots can still be spotted (section 1). Aim: nobody can point to a move and say "no person does that".
- Jokers: complaints that bots "get all the jokers" are partly perception [S, developers]; a joker count on the end-of-game screen would let players check (a UI idea to flag, not part of this task).
- Not verified: the Sandberg, Frizzell and Modern Mahjong material; Reddit and Google Play opinion; how often real players call or exchange per game.

### What would need human game records

Real call, switch and discard frequencies per level, honest timing curves, and any Maia-style or piKL-style learned preference. **Flag for the owner only:** the app already saves replays (actions, card, rules), so an opt-in "share this game" and a one-tap "that bot move was weird" button could collect them later. That sends player data off the device, so it needs an explicit owner decision and a privacy note.
