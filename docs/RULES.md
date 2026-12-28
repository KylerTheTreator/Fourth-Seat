# American Mahjong — Game Rules (implementation spec)

Standard NMJL-style rules as this digital game plays them. Rule numbers (`R7.3`) are stable: cite them in code and tests.

- **Digital:** marks a place where table custom is adapted for a phone.
- **Varies:** marks a point where real tables or published rulings differ; the stated behaviour is the one we implement.
- `docs/ARCHITECTURE.md`, where it exists, wins on code naming. This file wins on game behaviour.

## 0. Terms, tile codes, options

**R0.1 Tile codes** used in this document and the tutorial: `B1–B9` (Bams), `C1–C9` (Craks), `D1–D9` (Dots), `WN WE WW WS` (winds), `DR` (Red dragon), `DG` (Green), `DW` (White = "Soap"), `F` (Flower), `J` (Joker), `BL` (Blank, house rule only).

**R0.2 Terms.** *Rack* = a player's hidden tiles. *Exposure* = a face-up group made by calling a discard. *Natural* = any non-joker tile. *Kind* = tile identity (all `F` are one kind; all `J` are one kind). *Group* = identical tiles a card hand asks for: single (1), pair (2), pung (3), kong (4), quint (5), sextet (6). *Live* player = not dead.

**R0.3 Options.** The engine takes these; defaults are the standard game.

| Option | Default | Meaning |
|---|---|---|
| `secondCharleston` | `true` | `false` = house rule "no second Charleston" (R4.12) |
| `blindPass` | `true` | R4.6 |
| `courtesyPass` | `true` | R4.13 |
| `deadHandMode` | `"auto"` | `"auto"` or `"manual"` (R10.4) |
| `deadHandJokersExchangeable` | `true` | R10.8 |
| `mahjongMode` | `"guarded"` | `"guarded"` or `"strict"` (R11) |
| `dealerStaysOnWallGame` | `false` | R2.4 |
| `hotWall` | `false` | R14.1 |
| `blanks` | `0` | 0 or 4 (R14.2) |
| `atomic` | `false` | R14.3 |

The time to call, the bots’ beat and the hint settings belong to the session/UI layer, not the engine.

## 1. Tile set

- **R1.1** 152 tiles: 108 suit tiles (B, C, D × 1–9 × 4), 16 winds (4 × N, E, W, S), 12 dragons (4 × DR, DG, DW), 8 Flowers, 8 Jokers.
- **R1.2** Every tile has a unique id as well as a kind. All 8 Flowers are interchangeable, whatever their artwork.
- **R1.3** Each dragon belongs to a suit: **Green ↔ Bams, Red ↔ Craks, Soap ↔ Dots**. This matters only when a card hand says "matching" or "opposite" dragons.
- **R1.4** Soap also serves as **zero** (in year-style hands). As zero it has no suit and can sit beside any suit. It is the same physical kind `DW`.
- **R1.5** There are no seasons, no bonus tiles and **no replacement draws**. Flowers are ordinary tiles: held, passed, discarded, called and exposed like any other.

## 2. Seats, turn order, dealer

- **R2.1** Four players in fixed chairs 0–3. Turn order is chair `+1` (mod 4). The chair at `+1` is "to your right", `+2` "across", `+3` "to your left". **Digital:** draw chair `+1` on the right of the screen and `+3` on the left.
- **R2.2** One chair is **East** (dealer). Seat winds follow turn order: East, South (`+1`), West (`+2`), North (`+3`).
- **R2.3** First hand of a session: East is chosen with the seeded RNG.
- **R2.4** After every hand (win or wall game), East moves to the next chair (old South becomes East). Option `dealerStaysOnWallGame` keeps East after a wall game. East has no scoring bonus or penalty.

## 3. Deal

- **R3.1** Shuffle all tiles with the seeded RNG. **East gets 14 tiles, the others 13.** The remaining 99 tiles are the wall (103 with blanks).
- **R3.2** There is no dead wall; every wall tile can be drawn.
- **Digital:** no dice or wall-breaking. A short deal animation is enough. Racks auto-sort (user can reorder or turn sorting off).

## 4. The Charleston

Order: First Charleston (**Right, Across, Left**) → stop-or-continue → optional Second Charleston (**Left, Across, Right**) → Courtesy pass → play.

- **R4.1** The First Charleston's three passes are compulsory.
- **R4.2** A normal pass: every player chooses exactly **3** tiles from their rack; all four packets move at once. Right = chair `+1`, Across = `+2`, Left = `+3`.
- **R4.3** **Jokers may never be passed**, in any pass. The engine rejects any selection containing `J`.
- **R4.4** Flowers, winds, dragons and pairs may all be passed.
- **R4.5** A player sees received tiles only after all four selections are locked in.
- **R4.6 Blind pass.** Allowed only on the **third pass of each Charleston** (First Left, and Second Right). Each player picks `own` = 0–3 tiles from their rack and forwards `blind = 3 − own` of the incoming tiles **without looking at them**. The player keeps the incoming tiles not forwarded. Every player passes exactly 3 and receives (net of forwarded tiles) exactly as many as they took from their rack.
- **R4.7 Resolving blind passes.** Let `s−d` be the player who passes to `s`.
  1. If at least one seat has `blind = 0`, that seat's packet is complete. Starting with the seat it passes to and going in pass direction, each seat builds `packet = own tiles + blind tiles taken at random (seeded RNG) from the packet coming to it`.
  2. Each seat then receives the incoming packet minus what it forwarded.
  3. A tile may travel through several blind passers, and may even return to its original owner. That is legal.
  4. A joker can never appear in a packet, because only rack selections (R4.3) start a packet.
- **R4.8 All four go blind** (every seat has `blind ≥ 1`): nothing can move yet. The seat with the **smallest** `blind` count (tie: first in order East, South, West, North) must choose that many additional tiles from their rack, making their `blind = 0`. Then resolve per R4.7.
  - **Varies:** the League has no written ruling here (tables often use an "IOU"). R4.8 is our deterministic substitute.
- **R4.9** The blind-pass player must never be shown forwarded tiles, then or later.
- **R4.10 Stopping.** After First Left, every player is asked: continue or stop. **If any one player says stop, there is no Second Charleston.** Votes are collected secretly and revealed together; the stopper need not give a reason.
- **R4.11** Once the Second Charleston starts, all three passes are compulsory.
- **R4.12** With `secondCharleston: false`, skip the vote and go straight to the courtesy pass.
- **R4.13 Courtesy pass.** Always offered after the Charleston(s), between **across** partners only (two independent pairs: chairs 0↔2 and 1↔3).
  1. Each player secretly names a number **0–3** (not more than their non-joker tile count).
  2. The pair's number is the **lower** of the two. If it is 0, nothing happens for that pair.
  3. Each then chooses exactly that many non-joker tiles; the two packets swap simultaneously.
- **R4.14** No calling, discarding or Mahjong happens during the Charleston. East may declare Mahjong once the courtesy pass is finished (R9.5).
- **Digital:** show the pass direction with a large arrow and a pass counter ("First Charleston 2/3"). On blind passes show a stepper "Pass blind: 0 1 2 3" that limits rack selection to `3 − blind`. Bots choose selections, votes and numbers from their own view only.
- **Digital (pass-and-play):** each human in turn gets a hand-off screen, selects, confirms, and the rack is hidden again. Bots and the pass resolve after the last human. Votes and courtesy numbers are also collected privately this way.

## 5. Turn structure

- **R5.1** Phases: `charleston → courtesy → eastFirstTurn → (claimWindow → turn)* → handOver`.
- **R5.2** East starts with 14 tiles: East does not draw; East may declare Mahjong or discards one tile.
- **R5.3** A normal turn: **draw** the next wall tile → optionally any number of **joker exchanges** (R7) → **declare Mahjong** if complete, otherwise **discard** one tile.
- **R5.4** A turn after calling a discard for an exposure: **no draw**; the exposure is placed; then optional joker exchanges → Mahjong or discard.
- **R5.5** Every discard is placed face up in the shared discard area, in order, and opens a **claim window** (R6).
- **R5.6** If nobody claims, the next **live** player in turn order after the discarder draws.
- **R5.7 Tile count invariant.** There are no replacement draws after a kong or larger: a complete hand is always exactly **14 tiles**. Rack tiles + exposed tiles = **13** between turns and **14** after drawing or claiming, whatever the exposure sizes.
- **R5.8** Players may rearrange their own rack at any time. There is no turn timer.
- **Digital:** drawing is automatic (the controller issues the draw as soon as the claim window closes); the drawn tile is highlighted. Discard = tap tile, tap again or drag to the table (never a single tap). The tile name is shown and optionally spoken. Misnamed discards therefore cannot happen.

## 6. Calling a discard

### What and when
- **R6.1** Only the **most recent discard** can be claimed, only while its claim window is open, and never by the discarder. Earlier discards are gone for good.
- **R6.2** A claim is either **Exposure** or **Mahjong**. There is no "chow"/sequence call.
- **R6.3** A **discarded Joker cannot be claimed** by anyone, for any reason. No claim window is needed for it.
- **R6.4** At a table the window closes when the next player racks their drawn tile or discards. **Digital:** the next player does not draw until the window is resolved. The window resolves when every eligible seat has answered or timed out (timeout = pass).

### Exposure claims
- **R6.5** Exposure sizes: pung (3), kong (4), quint (5), sextet (6). The exposure is the called tile plus tiles from the caller's rack, each either the **same kind** as the called tile or a Joker. At least two rack tiles are therefore needed.
- **R6.6** The rack may supply only jokers (e.g. called tile + `J J` = pung). Quints and sextets of suit tiles, winds or dragons need jokers (only 4 naturals exist); Flowers have 8 naturals.
- **R6.7** **Never for a single or a pair** (that includes every tile of a NEWS or year group, which are singles). Those can be claimed only as Mahjong.
- **R6.8** The caller chooses the size and the natural/joker mix, and may keep naturals back in the rack.
- **R6.9** The whole group is exposed at once; rack tiles may not be exposed at any other time. An exposure is **permanent**: it cannot be taken back, enlarged, reduced or regrouped (joker exchange, R7, is the only change).
- **R6.10** After an exposure claim the turn passes to the caller (R5.4); players between the discarder and the caller are skipped.
- **R6.11** An exposure claim does not have to fit a card hand to be a legal action; if it fits none, see R10.

### Mahjong claims
- **R6.12** A discard may be claimed for Mahjong when it completes the hand, **whatever group it completes, including a single or a pair**, for both exposed and concealed hands.
- **R6.13** The winner reveals the whole hand. The claimed tile may complete a group that also contains jokers.

### Priority
- **R6.14** **Mahjong beats exposure**, wherever the claimants sit.
- **R6.15** Between two claims of the same type, the claimant **first in turn order after the discarder** wins (`+1`, then `+2`, then `+3`).
- **R6.16** Losing claims have no effect: no tiles are revealed or moved.
- **Varies:** table rulings let a player who has already started exposing keep the tile over a nearer rival. **Digital:** claims are collected then resolved together, so only R6.14–15 apply.

### Claim window behaviour (Digital)
- **R6.17** The engine holds a claim phase: each eligible seat (live, not the discarder) submits `pass`, `expose(size, rackTileIds)` or `mahjong`; when all are in, it resolves by R6.14–15. The engine has no timers. A submitted answer is final.
- **R6.18** A seat with no legal claim answers nothing to the engine: once the wait (R6.19) is over, the session closes the claim phase for it.
- **R6.19 The wait.** Every discard by another player lies on the table for the **time to call**: 2 s (Fast), 5 s (Normal, default), 10 s (Slow) or **no limit**, with a visible countdown (it ticks through the last three seconds of waits longer than 5 s only). **Pass** ends it at once. One setting for solo, online (the host’s) and pass-and-play; a change applies to the game in progress. The wait applies as well when the waiting player is next to draw; the draw then follows by itself after the beat (R15.5). There is no wait after the player’s own discard (unless other people are at the table), after a discarded Joker or blank (nobody may ever call it, R6.3) or for a dead player.
- **R6.20 Nothing gives a hint.** A discard the player could call and one they could not look, sound and time exactly alike: Pass and Call are always there, and live for every waiting discard. **Call** stops the clock for the whole table and shows what can be made from the player’s rack (R6.5–R6.8, and Mahjong as in R11), or says “You can’t call that tile”. **Never mind** puts the tile back; the wait goes on with what was left of it, at least 2 s. A confirmed call is final. Online the choosing is capped at 20 s per player and discard, then counts as “never mind”.
- **R6.21** The answers of bots and of other people stay hidden until the wait is over; it ends early once every human has answered. If a human’s claim loses, say why (“West called Mahjong — Mahjong wins over a pung”).
- **R6.22 Pass-and-play with 2+ humans:** after each discard show a **public table screen** (no racks) with the discard, a countdown (R6.19, but at least 15 s) and one "I want it — *name*" button for **every** human except the discarder, whether or not they can legally use it (showing buttons only to those who can would leak information). Tapping one pauses the countdown, shows the hand-off screen, then that player's rack with their legal claims and "Never mind". Afterwards the public screen returns and the countdown resumes for the others. Claims resolve when the countdown ends or all humans have answered.

## 7. Jokers and joker exchange

- **R7.1** A Joker may stand for any tile **only inside a group of 3 or more identical tiles** (pung, kong, quint, sextet). A group may be entirely jokers when completed from the rack.
- **R7.2** Jokers can **never** be used in a single or a pair, including NEWS and year-style groups.
- **R7.3** Jokers cannot be passed (R4.3). They may be discarded; a discarded joker is dead (R6.3).
- **R7.4 Exchange.** On **your own turn**, after drawing or calling (or on East's first turn), you may give a natural tile from your rack to an exposure containing a joker **of that same kind**, and take one joker from it into your rack.
- **R7.5** The exposure may be **anyone's, including your own**. An exposure's kind is that of its natural tiles; its size never changes.
- **R7.6** Any number of exchanges per turn, one tile at a time, in any order. A joker just taken may be used in your winning hand or discarded this same turn (it cannot be used to add to an exposure, R6.9).
- **R7.7** The tile given may be the one just drawn or any other rack tile. A tile still in the discard area, or the current unclaimed discard, cannot be used.
- **R7.8** You may **exchange and then declare Mahjong**. Such a win counts as **self-picked** (R13.2), even on a turn that began with a call. No claim window arises from an exchange. If the called discard had already completed the hand, the win stays a win on that discard, whatever is exchanged afterwards.
- **R7.9** A concealed-hand player may exchange (it exposes nothing).
- **R7.10** Dead players cannot exchange. For exchanging *from* a dead hand see R10.8.
- **R7.11** Exchanging out of turn is impossible. **Digital:** tap an exposed joker to see whether you hold its tile; it glows when an exchange is legal.

### Jokerless
- **R7.12** A winning hand is **jokerless** if its final 14 tiles (rack + exposures) contain no joker, however that came about (e.g. a joker from your own exposure was later exchanged out).

## 8. Card hands and concealed hands

- **R8.1** Each card hand has a value, a type — **X** (may be exposed) or **C** (concealed) — and one or more concrete 14-tile patterns (a list of groups). Colours on a card mean "different suits", not specific suits. The card schema belongs to `src/card`.
- **R8.2** **C hands:** no exposures at all. The only discard you may claim is the one that gives you Mahjong. A C hand may of course be won by self-pick.
- **R8.3** **X hands** may include any number of exposures, or none; winning with none earns no extra.
- **R8.4** Each exposure must correspond to **exactly one group** of the pattern with the same kind and the same size (an exposed pung cannot be part of a kong, or a kong be split). Exposures can never match singles or pairs.

## 9. Mahjong (winning)

- **R9.1** A hand wins if rack + exposures = 14 tiles and, for some pattern of a card hand: every exposure matches a distinct group (R8.4); the remaining groups are covered exactly by the rack with no tile left over; groups of size 1–2 use naturals only; groups of size 3+ use naturals and/or jokers; and if the hand is type C there are no exposures.
- **R9.2** Ways to win: (a) claimed discard; (b) self-pick — drawn tile; (c) self-pick via joker exchange (R7.8); (d) East's dealt 14 (R9.5).
- **R9.3** If a hand matches several card hands, score the one giving the **highest total payment to the winner**.
- **R9.4** Declaring is optional; a player may decline a win and keep playing. **Digital:** the Mahjong button is prominent; passing on a win needs a confirm.
- **R9.5** East may declare Mahjong with the 14 tiles held after the Charleston. It scores as self-pick.
- **R9.6** The hand ends immediately on a valid Mahjong. **Digital:** reveal all racks on the results screen and name the card hand.

## 10. Dead hands

### Causes
- **R10.1** A hand is dead when:
  1. its exposures fit no hand on the card in play (includes an exposure that fits only C hands, or two exposures no single hand holds together);
  2. its exposures fit only hands that can **no longer be completed** given public tiles (R10.3);
  3. it declares a false Mahjong in `strict` mode (R11);
  4. at a physical table also: wrong tile count, an illegal exposure left uncorrected, exchanging a joker out of turn. **Digital:** the engine makes these impossible; do not implement penalties for them.
- **R10.2** A player with **no exposures is never dead** for causes 1–2 (no one can see their plan), even if their rack is hopeless.
- **R10.3 "Can no longer be completed"** uses **only public information** (all exposures and the discard area, never any rack). While a claim window is open, its discard can still be claimed and does not count as discarded.
  - `remaining[kind] = copies in the set − copies discarded − naturals of that kind in any exposure (anyone's, including the player's own)`.
  - Take a pattern consistent with the player's exposures (R8.4) and look only at its **unexposed** groups. It is impossible if, for some kind, the singles and pairs need more than `remaining[kind]`; or if the total shortfall of naturals for its groups of size 3+ (after reserving those for singles and pairs) exceeds `8 − jokers discarded`.
  - The hand fails only if **every** consistent pattern of every X hand is impossible. This test is deliberately generous to the player.
  - With `blanks > 0`, skip this availability test (discards can be retrieved); cause 1 still applies.

### Detection
- **R10.4** `deadHandMode: "auto"` (default): the engine checks a player's exposures (a) immediately after they place one, and (b) for every exposed player after each claim window closes. A failing hand is marked dead at once.
  - `"manual"`: nothing happens automatically; on their turn or during a claim window any live player may **challenge** another. If R10.1 holds, the target is dead; if not, nothing happens (no penalty).
- **R10.5 Digital:** in auto mode, warn before a claim that would kill the caller's own hand ("No hand on this card uses that. Call anyway?"). Bots never make such a claim.

### Consequences
- **R10.6** A dead player **may not** draw, discard, claim, exchange jokers or win. Their turns are skipped. Their rack stays hidden and their exposures and discards stay on the table.
- **R10.7** If a player dies on their own turn (e.g. on placing an exposure), the turn ends at once without a discard; the next live player after them draws.
- **R10.8** **Jokers in a dead player's exposures that were valid when made remain exchangeable** by live players. Jokers in the exposure **that caused** the death (cause 1) are **not**. Under cause 2, all exposures were valid when made, so all stay exchangeable. With `deadHandJokersExchangeable: false`, no joker may be taken from a dead hand.
- **R10.9** A dead player still **pays** the winner like any other non-winner.
- **R10.10** Play continues with the remaining live players, even if only one is left. If all four are dead, the hand ends as a wall game.

## 11. Mahjong in error

- **R11.1** `mahjongMode: "guarded"` (default): the Mahjong action is legal only when R9.1 holds, so errors cannot happen.
- **R11.2** `"strict"`: Mahjong may be declared on your own turn or as a claim at any time. **Digital:** confirm first ("Are you sure? A wrong call kills your hand.").
- **R11.3** A false declaration makes the declarer's hand **dead** (R10.6). No points change hands. Their rack stays hidden.
- **R11.4** If the false call was a discard claim, ignore it and resolve the remaining claims; if none, play continues from the discarder's next live player. The declarer's rack keeps its 13 tiles.
- **R11.5** If the false call was on the declarer's own turn, the turn ends with no discard (R10.7).
- **Digital:** other players never "throw in" their tiles, so the table penalties for that do not exist.

## 12. Wall game

- **R12.1** The last wall tile is played normally: its drawer may exchange, declare Mahjong or discard, and that discard may be claimed. An exposure claimant then discards as usual, and that discard may be claimed too.
- **R12.2** When a player would have to draw and the wall is empty, the hand is a **wall game**: nobody pays or scores.
- **Digital:** always show the wall count.

## 13. Scoring and payments

`V` = card value of the winning hand. Only the winner is paid.

- **R13.1 Win on a discard:** the **discarder pays 2V**; each of the other two pays V. Winner receives **4V**.
- **R13.2 Self-pick** (R9.2 b–d): all three pay **2V**. Winner receives **6V**.
- **R13.3 Jokerless bonus:** if jokerless (R7.12), **double every payment** above.
- **R13.4 Exception:** no jokerless bonus for **Singles & Pairs** hands — defined as any pattern with no group of 3 or more (this also covers user-made cards).

| Case | Discarder | Each other | Winner gets |
|---|---|---|---|
| Discard | 2V | V | 4V |
| Discard, jokerless | 4V | 2V | 8V |
| Self-pick | — | 2V each (×3) | 6V |
| Self-pick, jokerless | — | 4V each (×3) | 12V |

- **R13.5** A claimed **exposure** earlier in the hand has no effect on payment; only the source of the **winning** tile matters. "Discarder" means whoever threw the winning tile.
- **R13.6 Session tally:** each player keeps a running total starting at 0; totals may be negative and always sum to 0. Keep a per-hand history (winner, card hand, value, payments, wall game). The tally resets only when a new session starts.
- **Digital:** results screen shows each payment and why ("Discarder ×2", "Jokerless ×2").

## 14. Optional house rules (all default off)

- **R14.1 Hot wall** (`hotWall`): once **20 or fewer** tiles remain in the wall, show a "Hot wall" badge. If a discard thrown in this zone wins, and no other tile of that kind was already in the discards or exposures, the **discarder pays the whole amount** the three would have paid (including any jokerless doubling); the other two pay nothing. **Varies widely** (some tables ban calling instead).
- **R14.2 Blanks** (`blanks: 4`): 4 extra `BL` tiles (156 total). A blank can be passed, but is never part of a hand. On your turn you may swap a blank for any **non-joker** tile in the discard area; the blank goes there instead and is permanently dead. A discarded blank cannot be claimed. A win completed by a swap scores as self-pick. **Varies widely.**
- **R14.3 Atomic** (`atomic`, lowest priority): a player may also win with **any seven pairs**, no jokers (Flowers allowed; four of a kind counts as two pairs). Value 50, treated as type C, no jokerless bonus. **Varies** (tables usually require announcing it before the Charleston; we do not).
- **R14.4 No second Charleston:** `secondCharleston: false` (R4.12).
- Not implemented: cold wall, table-specific pot or penalty payments.

## 15. Digital adaptations: privacy, bots, flow

- **R15.1** `viewFor(seat)` exposes only: own rack; all exposures; the discard area; per-seat rack tile counts; wall count; public claim/pass history; tallies. Never other racks, wall order, others' Charleston selections or unresolved claims.
- **R15.2** Bots, pass-and-play humans and remote humans receive the same view and the same actions.
- **R15.3 Pass-and-play:** before showing any rack, a full-screen hand-off ("Pass the phone to *name*" + "I'm *name*" button). Hide the rack when that player's turn ends, and also when the app goes to the background. After a hand-off show a short recap of what happened since that player last looked.
- **R15.4** With 2+ humans, bot turns and discards play out on the public table screen. With exactly one human, that human's rack stays visible all the time.
- **R15.5** Bots draw, discard, pass and answer after one short fixed beat (0.35 s), the same for every bot and every decision, so timing never tells anything.
- **R15.6** The full state is serialisable so a hand can be resumed; on resume in pass-and-play, start at a hand-off screen.

## 16. Edge-case checklist (unit tests)

| ID | Case | Correct outcome |
|---|---|---|
| EC-01 | New game | 152 tiles; East 14, others 13, wall 99 |
| EC-02 | Charleston selection includes a joker | Rejected |
| EC-03 | Selection of 2 or 4 tiles on a normal pass | Rejected |
| EC-04 | First Right from chair 0 | Chair 1 receives it |
| EC-05 | Blind option requested on First Right or Across | Rejected |
| EC-06 | One seat blind 3, three seats blind 0 | Its 3 incoming go on unseen; its rack is unchanged |
| EC-07 | Three seats blind 3, one blind 0 | Anchor's 3 tiles travel round and return to anchor; all racks unchanged |
| EC-08 | All four choose blind (1,1,2,3), East has 1 | East must pick 1 more rack tile, then resolve |
| EC-09 | Any blind resolution | Every rack keeps its size; no tile duplicated or lost; no joker moves |
| EC-10 | One player votes stop, three continue | No Second Charleston |
| EC-11 | Courtesy: partners name 3 and 1 | Exactly 1 tile each |
| EC-12 | Courtesy: partners name 0 and 3 | No tiles move; the other pair is unaffected |
| EC-13 | East has a winning 14 after the Charleston | May declare; scores as self-pick |
| EC-14 | Joker discarded | No claim possible; next player draws |
| EC-15 | Call for a pair, not completing the hand | Illegal |
| EC-16 | Call for a pair or single that completes the hand | Legal Mahjong claim |
| EC-17 | Call with 0 naturals + 2 jokers in rack | Legal pung exposure |
| EC-18 | Quint of `B3` | Needs at least 1 joker |
| EC-19 | Sextet of Flowers with no jokers | Legal if the rack holds 5 |
| EC-20 | West wants a kong; North wants Mahjong on South's discard | North wins the tile |
| EC-21 | South discards; East and North both claim Mahjong | North wins (nearer in turn order: West, North, East) |
| EC-22 | South discards; East and West both claim a pung | West wins |
| EC-23 | West claims East's discard | South is skipped; West discards without drawing; North is next |
| EC-24 | Claim on the previous-but-one discard | Illegal |
| EC-25 | Claim timeout | Counts as pass |
| EC-26 | Exposure claim by a player pursuing a C hand, fits no X hand | Auto mode: dead at once; next live player draws |
| EC-27 | C hand completed by claiming a discard for a pung | Legal Mahjong |
| EC-28 | Pung exposed, hand needs kong of that kind only | That pattern does not match (R8.4) |
| EC-29 | Exchange before drawing, or on another's turn | Illegal |
| EC-30 | Exchange `B5` into an exposure of `C5 C5 J` | Illegal (kind mismatch) |
| EC-31 | Two exchanges in one turn, one of them from own exposure | Legal |
| EC-32 | Draw, exchange, joker completes the hand | Mahjong; self-pick payments |
| EC-33 | Joker offered in a pair or NEWS single | Never matches |
| EC-34 | Player exchanges out their only exposed joker, wins with no jokers | Jokerless bonus applies |
| EC-35 | Jokerless Singles & Pairs hand, V=50, self-pick | Each pays 100 (no jokerless double) |
| EC-36 | V=25, discard, with a joker | Discarder 50, others 25, winner +100 |
| EC-37 | V=25, self-pick, jokerless | Each pays 100, winner +300 |
| EC-38 | Exposed `D9` pung and `C2` pung, no card hand has both | Dead |
| EC-39 | Exposed group valid; all hands using it need a pair whose 4 copies are all discarded | Dead (auto) |
| EC-40 | Needed pair: two copies discarded, the other two unseen in an opponent's rack | Not dead (only public tiles count) |
| EC-41 | Player with no exposures and a hopeless rack | Not dead |
| EC-42 | Dead player's turn comes | Skipped; cannot claim |
| EC-43 | Exchange a joker from a dead player's earlier valid exposure | Legal by default; illegal if option off |
| EC-44 | Exchange a joker from the exposure that caused the death | Illegal |
| EC-45 | Winner while one player is dead | Dead player pays the normal amount |
| EC-46 | Strict mode: false Mahjong claim while another seat claims a pung | Declarer dead; pung succeeds |
| EC-47 | Last wall tile drawn and discard unclaimed | Wall game; no payments; East rotates |
| EC-48 | Last discard claimed for Mahjong | Normal win, discarder pays double |
| EC-49 | Winning hand matches two card hands | Highest payment chosen |
| EC-50 | Flower drawn | Stays in rack; no replacement draw |
| EC-51 | `viewFor` for any seat at any time | Contains no other rack, wall order or unrevealed choices |
