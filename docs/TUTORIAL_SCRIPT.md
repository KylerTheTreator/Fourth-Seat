# Tutorial Script & Coach Hints

For someone who has never played. Ten short lessons plus the coach message catalogue. Rules and tile codes follow `docs/RULES.md` (R0.1).

## A. How lessons run

- Each lesson is self-contained, can be replayed and can be skipped. Progress is saved.
- No timers. Bots are fully scripted; they never improvise.
- You are **South** unless stated. Right = West bot, Across = North bot, Left = East bot.
- A step waits for **Next** unless "Wait for" says otherwise. Only the highlighted tiles or buttons respond.
- Wrong tap: gentle shake plus "Not that one — try the glowing one." (or the step's own message).
- Opponent racks and the wall are filled with any unused tiles (fixed seed). Only the listed tiles matter. Never exceed the real copy counts.
- Check questions: tap an answer; wrong answers show the explanation and let you try again. ✅ marks the correct one.
- Copy uses friendly names: "4 Bam", "7 Crak", "5 Dot", "North", "Red Dragon", "Soap", "Flower", "Joker".

## B. The Tutorial Card (original examples)

Ship these as a separate practice card used only by the tutorial. They are invented for teaching.

| ID | Name | Pattern (14 tiles) | Suits | Type | Value |
|---|---|---|---|---|---|
| T1 | Even Stairs | `FFF 22 444 66 8888` | one suit | X | 25 |
| T2 | Triple Fives | `FFFF 555 555 5555` | three different suits | X | 25 |
| T3 | Little Ladder | `111 22 3333 44 555` | one suit | X | 30 |
| T4 | Breezes | `NNN EE WW SSS DDDD` | any one dragon | X | 30 |
| T5 | Quiet Pairs | `NN SS 22 44 66 88 FF` | numbers in one suit | C | 50 |

---

## Lesson 1 — Meet the tiles

**Goal:** recognise every tile and how many there are.

**Setup:** no game. A display rack: `B1 B5 C3 D7 WN WE DR DG DW F J`.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | Welcome! American Mahjong uses 152 tiles. Let's meet the family. | — | Next |
| 2 | Three suits run from 1 to 9: **Bams**, **Craks** and **Dots**. There are four of every tile. | B1 B5 C3 D7 | Next |
| 3 | The bird is special: it's the **1 Bam**. Tap it. | B1 | tap `B1` |
| 4 | **Winds** are North, East, West and South. Tap the North. | winds | tap `WN` |
| 5 | **Dragons** come in Red, Green and White. White is nicknamed **Soap**. Tap the Soap. | dragons | tap `DW` |
| 6 | Each dragon has a partner suit: Green–Bams, Red–Craks, Soap–Dots. Tap the dragon that goes with Craks. | dragons | tap `DR` |
| 7 | There are 8 **Flowers**. They're ordinary tiles here — no bonus draw. | F | Next |
| 8 | And 8 **Jokers**, your wildcards. Tap one — we'll master them soon. | J | tap `J` |

**Check**
1. How many of each numbered tile are there? 2 / ✅4 / 8
2. Which dragon partners with Dots? Red / Green / ✅Soap
3. When you draw a Flower, you… draw a replacement / ✅keep it like any other tile

## Lesson 2 — Reading the card

**Goal:** turn a card line into the tiles you need.

**Setup:** Tutorial Card on screen (T1, T2, T5 visible first), with a "show as tiles" preview under the selected line.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | The **card** lists every winning hand. Each line is a recipe of exactly 14 tiles. | whole card | Next |
| 2 | Tap **Even Stairs** to see its tiles. | T1 | tap `T1` |
| 3 | `FFF` means three Flowers. `22` is a pair of 2s, `8888` is four 8s. | preview | Next |
| 4 | **Colours mean suits, not which suit.** One colour = one suit, and you choose: all Bams, all Craks or all Dots. | T1 | Next |
| 5 | Tap **Triple Fives**. Three colours means three *different* suits. | T2 | tap `T2` |
| 6 | **D** is a Dragon, **N E W S** are winds, and **0** means Soap. | legend | Next |
| 7 | **X** hands let you claim other players' discards to show groups. **C** hands must stay concealed until you win. | X and C badges | Next |
| 8 | Tap the hand you must keep concealed. | T1, T2, T5 | tap `T5` |
| 9 | The number is what the hand is worth. Harder hands pay more. | values | Next |

**Check**
1. `22 444` shown in one colour means… any mix of suits / ✅both groups in the same suit / Dots only
2. A **C** hand… can't use Flowers / ✅takes no discards until the winning tile
3. In `8888`, how many tiles? 2 / 3 / ✅4

## Lesson 3 — The goal: pick a target

**Goal:** choose the hand your tiles are closest to.

**Setup:** your rack (13): `F F B2 B2 B4 B4 B8 B8 B8 D5 WN C7 J`. Full Tutorial Card available. No opponents act.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | You win by matching **one** line on the card with 14 tiles. First, see what you've got. | rack | Next |
| 2 | Lots of even Bams here! Which hand fits best? Tap it on the card. | card | tap `T1` (other: "Count again — look at those even Bams.") |
| 3 | Yes! Flowers, 2s, 4s and 8s are already on the way. | matching tiles glow by group | Next |
| 4 | Your Joker can help a group of 3 or more, so it completes `FFF`. | J → FFF | Next |
| 5 | You're **4 tiles away**: one 4, one more 8 and two 6s. | gaps shown as ghost tiles | Next |
| 6 | The D5, North and 7 Crak don't help. Those are tiles to get rid of. | `D5 WN C7` dim | Next |

**Check**
1. "4 tiles away" means… ✅you need 4 more useful tiles / you have 4 turns left
2. Can your Joker fill the pair `66`? Yes / ✅No, jokers need a group of 3+
3. Which tile is least useful here? `B4` / ✅`WN` / `J`

## Lesson 4 — The Charleston

**Goal:** pass unwanted tiles, use a blind pass, stop, and finish with a courtesy pass.

**Setup:** your rack (13): `F B2 B2 B4 B8 B8 D5 WN C7 C1 D9 WE J`. Target T1 pinned.
Scripted incoming: pass 1 `F B4 B8`; pass 2 `B6 C3 D1`; pass 3 hidden packet of three, of which you receive `F D7` (the third is forwarded blind and never shown). All bots vote "continue"; you stop.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | Before play comes the **Charleston**: a tile swap. We're aiming for Even Stairs. | T1 pin | Next |
| 2 | Pass 3 tiles **right**. Choose `1 Crak`, `9 Dot` and `East`, then Pass. | `C1 D9 WE` | select those 3 → tap `Pass` |
| 3 | A Flower, a 4 and an 8 arrived. Nice! | new tiles | Next |
| 4 | Try to pass your Joker. Go on, tap it. | J | tap `J` |
| 5 | Jokers can **never** be passed. Keep every one! | J lock icon | Next |
| 6 | Now **across**. Send `5 Dot`, `North` and `7 Crak`. | `D5 WN C7` | select → `Pass` |
| 7 | Your first 6 Bam! Next is the third pass, to the **left**. | `B6` | Next |
| 8 | Only `3 Crak` and `1 Dot` are junk. Select those two. | `C3 D1` | select both |
| 9 | On this pass you may go **blind**: send one incoming tile onward without looking. Set Blind to 1. | blind stepper | set `1` |
| 10 | Two of yours plus one mystery tile makes three. Pass! | Pass button | tap `Pass` |
| 11 | A Flower and a 7 Dot came to you. You never see the tile you sent blind. | `F D7` | Next |
| 12 | A second Charleston is optional, and **anyone** can stop it. Your hand is looking good, so tap **Stop**. | Stop / Continue | tap `Stop` |
| 13 | Last is the **courtesy pass** with the player across: 0 to 3 tiles, and the lower number wins. Choose **0**. | number picker | tap `0` |
| 14 | You're just **2 tiles away**. That's a great Charleston! | ghost tiles: `B6`, one `B4`/`B8`/`J` | Next |

End rack: `F F F B2 B2 B4 B4 B6 B8 B8 B8 D7 J`.

**Check**
1. Which can you never pass? Flowers / Dragons / ✅Jokers
2. You ask for 3 in the courtesy pass, your partner asks for 1. You swap… 3 / 2 / ✅1
3. When may you pass blind? Any pass / ✅The first left pass and the last right pass

## Lesson 5 — Draw and discard

**Goal:** understand a turn.

**Setup:** rack (13): `F F F B2 B2 B4 B4 B6 B8 B8 B8 D7 J`. East bot discards `WE` first. You then draw `WS`. After your discard, West draws and discards `C9`.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | East starts with 14 tiles, so East simply discards one. | East's discard | Next (auto-play `WE`) |
| 2 | Your turn: you **draw** a tile. It's a South wind. | drawn `WS` | Next |
| 3 | Now you have 14, so you must **discard** one. Tap the `7 Dot`, then tap it again. | `D7` | discard `D7` (on `WS`: "That works in a real game too, but throw the 7 Dot this time.") |
| 4 | Draw one, throw one. Play goes around to the right. | turn arrow | Next |
| 5 | Every discard stays face up. Watch them: they show what's gone for good. | discard area | Next (auto-play West `C9`) |
| 6 | Tap rack tiles to move them, or use **Sort**. Arrange them however you like. | Sort button | tap `Sort` |

**Check**
1. After your turn ends you hold… 12 / ✅13 / 14
2. You draw a tile you don't want. You may… ✅discard it straight away / must keep it one turn
3. When the wall runs out with no winner… ✅wall game: nobody pays / East wins

## Lesson 6 — Calling and exposures

**Goal:** claim a discard and expose a group.

**Setup:** rack (13): `F F F B2 B2 B4 B4 B6 B8 B8 B8 J WS`. West draws and discards `B8`. Bots after your discard do nothing until the lesson ends.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | You can sometimes grab another player's discard, even out of turn. | rack | Next (West discards `B8`) |
| 2 | West threw an 8 Bam, and you hold three. No one will tell you: watch the discards yourself. Tap **Call**! | Call button | tap `Call` |
| 3 | The clock stops while you choose. Choose the **kong** with three real 8s. That keeps your Joker free. | options: pung / **kong** / quint | choose kong `B8 B8 B8 B8` (others: "Even Stairs needs four 8s — and save that Joker!") |
| 4 | Three real 8s go down with it. Now tap **Call Kong**! | `B8`, Call Kong button | tap `Call Kong` |
| 5 | The group is now **exposed** for everyone to see, and it's locked in. | exposure | Next |
| 6 | After calling you don't draw; you discard. Throw the South. | `WS` | discard `WS` |
| 7 | Play continues from you, so North and East lost that turn. | turn arrow | Next |
| 8 | You're **one away**: you need another 6 Bam. A pair can only be claimed if it wins the game. | ghost `B6` | Next |
| 9 | Calls need 3 or more matching tiles, or Mahjong. If two players want a tile, Mahjong wins; otherwise the next in turn gets it. | — | Next |
| 10 | In a real game each discard waits a few seconds. **Pass** moves on at once; **Time to call** in Settings says how long it waits. | — | Next |
| 11 | You may press **Call** just to look, and then say **Never mind**. | — | Next |

**Check**
1. West discards a tile you need to make a pair, but you're not yet winning. You can call it? Yes / ✅No
2. Can you call for a **C** hand to make a pung? Yes / ✅No, only for Mahjong
3. Can a discarded Joker be called? Yes / ✅Never

## Lesson 7 — Jokers and joker exchange

**Goal:** use jokers correctly and swap for an exposed one.

**Setup:** your rack (9): `F F B2 B2 B4 B4 B6 B6 C7`; your exposure `B8 B8 B8 B8`. North's exposure `C7 C7 J` (North has 10 hidden tiles). You draw `WW`.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | A Joker stands in for any tile in a group of **3 or more**. Never in a single or pair. | examples `B4 B4 J` ✓, `B6 J` ✗ | Next |
| 2 | North used a Joker in a pung of 7 Craks. | North's `J` | Next |
| 3 | Your turn. You drew a West wind. | `WW` | Next |
| 4 | You hold a real 7 Crak. Tap North's Joker to **swap** it. | North's `J`, your `C7` | tap `J`, confirm swap |
| 5 | The Joker is yours! The swap works on anyone's exposure, including your own. | new `J` | Next |
| 6 | Swap on your own turn, after drawing or calling, as often as you can. | — | Next |
| 7 | Now throw the West. | `WW` | discard `WW` |
| 8 | Your Joker can finish `FFF` or the 4s. So a **Flower or a 4 Bam** now wins! | both ghosts | Next |
| 9 | Jokers you throw away are gone: nobody can claim them. They're too precious to toss anyway! | discard area | Next |

End rack: `F F B2 B2 B4 B4 B6 B6 J` + exposure `B8 B8 B8 B8`.

**Check**
1. Which group may hold a Joker? A pair of 2s / ✅A kong of 8s / `N E W S` singles
2. When can you swap for a Joker? Any time / ✅On your turn after drawing or calling
3. You hold `5 Dot` and an exposure shows `5 Crak, 5 Crak, Joker`. Swap? Yes / ✅No, it must be the same tile

## Lesson 8 — Mahjong!

**Goal:** call the winning tile.

**Setup:** rack (13 including exposure): `F F B2 B2 B4 B4 B6 B6 J` + exposure `B8 B8 B8 B8`. East draws and discards `F`. East, West, North each start at 0.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | You're waiting for a Flower or a 4 Bam. Keep your eyes on the discards… | ghosts | Next (East discards `F`) |
| 2 | That's your tile! Speak up: tap **Call**. | Call button | tap `Call` |
| 3 | It completes your hand, so tap **Mahjong!** | Mahjong button | tap `Mahjong` |
| 4 | Mahjong beats every other call, and any tile can be claimed to win, even for a pair. | — | Next |
| 5 | Your hand: `FFF 22 444 66 8888` — the Joker is one of your 4s. Beautiful! | full hand, group by group | Next |
| 6 | Even Stairs is worth 25. East threw the tile, so East pays double: **50**. | East | Next |
| 7 | West and North pay 25 each. You win **100** points! | score panel: You +100, East −50, West −25, North −25 | Next |
| 8 | If you had drawn the winning tile yourself, all three would pay double. | — | Next |

**Check**
1. Who pays double on a discard win? Everyone / ✅The discarder / Nobody
2. You draw your winning tile. A 25-point hand with jokers earns… 75 / 100 / ✅150
3. Someone wants a pung of the tile that completes your hand. Who gets it? Them / ✅You

## Lesson 9 — Scoring and dead hands

**Goal:** know the bonuses and the mistakes that end your chances.

**Setup:** payment diagram, then a table where "West" has no exposures and then places `D9 D9 D9` followed (next turn) by `C2 C2 C2`.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | Discard win: thrower pays double, others pay the card value. Self-pick: all pay double. | diagram | Next |
| 2 | Win with **no Jokers** and every payment doubles again. Singles & Pairs hands don't get this, since they never use jokers. | ×2 badge | Next |
| 3 | Scores add up across games in your session. | tally | Next |
| 4 | Now watch West. A pung of 9 Dots… and later a pung of 2 Craks. | West's exposures | Next |
| 5 | Which hand on our card uses both? Tap your answer. | T1–T5 + "None" | tap `None` |
| 6 | Right! West's hand is **dead**: no more drawing, calling or winning. West still pays the winner. | dead badge | Next |
| 7 | A hand also dies if the tiles it needs are all gone. Before you call, check you can still finish. | — | Next |
| 8 | Jokers in a dead hand's earlier, proper exposures can still be swapped for. Ones in the bad exposure can't. | `D9` group vs `C2` group | Next |
| 9 | Here the Mahjong button only lights when you truly have it. Some strict tables kill your hand for a false call! | — | Next |

**Check**
1. A 30-point hand, self-picked, jokerless. Each opponent pays… 60 / ✅120 / 30
2. A player with a dead hand… ✅still pays the winner / sits out payment
3. Can a player with no exposures be declared dead for an impossible plan? Yes / ✅No

## Lesson 10 — Strategy: flexible, safe, ready to switch

**Goal:** keep two plans, know when to commit, and defend.

**Setup A:** your turn, rack (14): `F F B5 C5 C5 D1 D1 D3 D3 D5 D5 J C8 WN`. Show T2 and T3.
**Setup B:** late game, 18 tiles in the wall. North's exposures: `WN WN WN` and `DR DR DR DR`. Your four candidate tiles: `D4 WS WE WW`.

| # | Copy | Highlight | Wait for |
|---|---|---|---|
| 1 | Early on, stay **flexible**: keep tiles that could serve two hands. | rack A | Next |
| 2 | You're 6 away from Triple Fives and 7 from Little Ladder. Both are alive! | both plans, colour-marked | Next |
| 3 | Discard a tile that helps neither. | rack A | discard `C8` or `WN` ("That one helps a plan — try another." otherwise) |
| 4 | Switch when another hand gets closer, or when your tiles are all in the discards. | dead-tile example | Next |
| 5 | **Exposing commits you.** Call late and only when it truly helps. | lock icon | Next |
| 6 | Now defence. North showed Norths and Red Dragons: probably Breezes. | North's exposures, T4 | Next |
| 7 | Which tile is safest to throw? | `D4 WS WE WW` | tap `D4` ("North may well need that wind!" otherwise) |
| 8 | Right. Breezes uses no numbers, so 4 Dot can't help North. | T4 | Next |
| 9 | If you can't win, make sure nobody else does. A wall game costs you nothing! | — | Next |
| 10 | You're ready. In a real game the **Coach** can give you tips: tap the light bulb, or turn on **Hints** before you deal. | note: hints are off until asked for | tap `Finish` |

**Check**
1. Best time to expose a group? Immediately, always / ✅When you're sure of your hand
2. A tile with three copies already discarded is usually… ✅safer to throw / very dangerous
3. Your plan needs a pair whose tiles are all discarded. You should… ✅switch plans / wait

---

# COACH HINTS

## C. Behaviour

- Coach is off/on per player and off in every new game; the first use in a game asks "Turn on hints?" (that game then does not count toward achievements). In pass-and-play it appears only on that player's private screen.
- **It uses only what that player can see** (`viewFor`): own rack, exposures, discards, wall count. Never hidden tiles.
- Show at most **one** hint at a time, the highest priority below (top of a table = highest; Mahjong and dead-hand warnings beat everything). Short line, with a **Why?** expander. Don't repeat the same hint twice in a row.
- Say "probably", "might" about opponents. Never claim certainty about hidden tiles.

## D. Definitions

- **away(h)** = tiles you still need for card hand `h` = 14 − the most of your rack + exposures that fit it (jokers only in groups of 3+). Impossible hands (R10.3, or clashing with your exposures) are excluded.
- **Targets** = up to 3 hands with smallest `away` (ties: higher value, then X over C).
- **Keep score** of a tile = sum over targets (weights 1.0, 0.6, 0.4) where removing it raises `away`; +0.5 if part of a pair or more; jokers are always kept.
- **Suggested pass/discard** = lowest keep score; ties broken toward the safest discard.
- **Risk** of discarding kind `k`: **High** if an opponent with 2+ exposures (or 1 exposure and wall ≤ 40) has a consistent pattern still needing `k`; **Medium** if an opponent with 1 exposure might, or `k` has never been discarded and wall ≤ 30; **Safe** if no other player could hold another copy (all others visible or in your rack) or no consistent pattern of any exposed opponent uses it and it's already been discarded.

Placeholders: `{hand}` `{n}` `{tiles}` `{tile}` `{player}` `{value}`.

## E. Catalogue

### Charleston
| ID | Trigger | Message |
|---|---|---|
| CH1 | Pass selection starts | "Pass these: {tiles}. They help your best hands the least." |
| CH2 | Selection includes a top-target tile | "Careful — {tile} helps {hand}." |
| CH3 | Selection includes a pair | "That's a pair. Pairs are hard to rebuild — sure?" |
| CH4 | Selection includes a Flower that a target uses | "{hand} uses Flowers. Maybe keep it." |
| CH5 | Player taps a Joker | "Jokers can't be passed. Lucky you — keep it!" |
| CH6 | Blind pass allowed and fewer than 3 tiles score 0 | "Only {n} spare tiles? Pass {m} blind." |
| CH7 | Stop vote, best away ≤ 6 | "Your hand is shaping up. Stopping the Charleston is a good idea." |
| CH8 | Stop vote, best away ≥ 9 | "Still scattered? Continuing gives you more chances." |
| CH9 | Courtesy number | "You have {n} tiles you don't need — ask for {n}." (max 3) |
| CH10 | Charleston ends | "You're closest to {hand}: {n} tiles away." |

### Choosing and changing hands
| ID | Trigger | Message |
|---|---|---|
| H1 | Hint button / first turn | "Best bets: {hand} ({n} away), then {hand2} ({n2} away)." |
| H2 | best away drops | "Nice draw! Now {n} away from {hand}." |
| H3 | best away = 3 | "You are 3 away from {hand}. You need {tiles}." |
| H4 | best away = 1 | "One away! Watch for {tiles}." |
| H5 | another hand is now ≥ 2 closer than the previous top target | "Consider switching to {hand}: only {n} away." |
| H6 | top target became impossible | "{hand} can't be finished now — {tile} is gone. Try {hand2}." |
| H7 | top target is concealed (first time) | "{hand} is concealed: don't call unless it wins." |

### Discarding and defence
| ID | Trigger | Message |
|---|---|---|
| D1 | Your discard turn | "Suggest discarding {tile}: none of your best hands needs it." |
| D2 | Selected discard risk High | "That discard is risky: {player} may need {tile} (their {tiles} suggest it)." |
| D3 | Selected discard risk Medium, wall ≤ 40 | "{tile} hasn't shown much. There's some risk." |
| D4 | Selected tile is in the only target's needed set | "{tile} helps {hand}. Sure you want to throw it?" |
| D5 | Selected discard is a Joker | "That's a Joker! Throwing it loses its magic for good." |
| D6 | All targets' away ≥ 5 and wall ≤ 30 | "Winning looks tough. Play safe: throw {tile}." |
| D7 | Opponent reaches 2 exposures | "{player} is getting close. Throw tiles you've already seen." |

### Calling
| ID | Trigger | Message |
|---|---|---|
| K1 | Mahjong available (claim or own turn) | "That's Mahjong! {hand}, worth {value}." |
| K2 | Exposure claim lowers away by ≥ 1 on an X target | "Calling this gets you closer to {hand}." |
| K3 | Claim possible but only target(s) using it are C | "Better pass: {hand} must stay concealed." |
| K4 | Claim would make your hand dead | "Don't call! No hand on the card works with that group." |
| K5 | Claim helps but away ≥ 5 | "You can call, but exposing early tips your plan. Maybe wait." |
| K6 | Claim offers a joker-saving choice | "Use your real {tile}s and keep the Joker." |

### Jokers
| ID | Trigger | Message |
|---|---|---|
| J1 | Legal exchange exists and it doesn't raise away | "You could swap your {tile} for {player}'s Joker!" |
| J2 | A legal exchange would complete the hand | "Swap for that Joker and you have Mahjong!" |
| J3 | Holding a joker no target can use | "Your Joker has no home in {hand}. It needs a group of 3+." |
| J4 | Own exposure holds a joker and an opponent might swap | "Heads up: others can swap for the Joker in your group." (first time only) |

### Endgame, dead hands, results
| ID | Trigger | Message |
|---|---|---|
| E1 | Wall ≤ 16 (once) | "Only {n} tiles left. Think safety." |
| E2 | Your hand becomes dead | "Your hand is dead: {reason}. You're out until the next game, but it's a great lesson." |
| E3 | Opponent's hand becomes dead | "{player}'s hand is dead. One less to worry about." |
| E4 | Strict mode, Mahjong tapped while invalid | "Not quite yet — a wrong call kills your hand. Check the groups." |
| E5 | You win | "Mahjong! {hand} — you earned {value} points." |
| E6 | Someone else wins off your discard | "That happens to everyone. {player} needed {tile} for {hand}." |
| E7 | Wall game | "Wall game: no one pays. Shuffle up!" |
