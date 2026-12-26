# Rules audit

Independent check of `src/engine` and `src/card` against `docs/RULES.md`, and of RULES.md against NMJL-style American Mahjong as commonly
played. The rules knowledge used is the auditor's own; no rule book or web source was consulted.

**Status:** `ok` = code agrees and a test already proved it · `new` = code agreed, test added by this audit · `FIXED` = behaviour changed ·
`outside` = belongs to session or UI (test named if there is one, otherwise not checked here).

**Tests:** `C` = engine/charleston.test.ts · `P` = engine/play.test.ts · `R` = engine/rules.test.ts · `W` = engine/practiceCard.test.ts ·
`K` = engine/soak.test.ts · `M` = card/match.test.ts · `N` = card/reference.test.ts · `S` = session tests.

## Behaviour changes

| # | Rule | Before | Now |
|---|---|---|---|
| 1 | R7.8, R13.5 | Calling a discard that completed the hand, making any joker or blank exchange, then declaring paid as a self-pick (6V instead of 4V, taken from the two players who threw nothing) | It stays a win on that discard. An exchange that really completes the hand is still a self-pick |
| 2 | R10.3, R10.4 (manual mode) | A challenge during an open call window counted the current discard as gone, so it could kill a hand waiting for exactly that tile | The current discard counts as available until the window closes |
| 3 | R6.8, R10.5 | `ExposureOption` only considered the mix with the most real tiles. For a hand such as `NN NNNN` it said `fitsCard: false` although a mix with more jokers was fine, so bots passed and the UI warned | It offers the mix with the most real tiles that keeps the hand alive. A hand-picked mix with fewer jokers than the offered one is not safe |

No type shape changed. Change 3 cannot matter on the bundled card, where no exposable hand uses one tile both in a pair and in a larger group; it matters for custom cards.

## Suggested wording for RULES.md (not edited here)

RULES.md agrees with common NMJL-style play; no rule in it was found to be wrong. Two rules need a clause to match the fixes:

- **R7.8** add: "If the called discard had already completed the hand, the win stays a win on that discard, whatever is exchanged afterwards."
- **R10.3** add: "While a claim window is open, its discard can still be claimed and does not count as discarded."

## Rules

| Rule | Status | Test | Note |
|---|---|---|---|
| R0.3 | ok | K | Soak plays random combinations of every engine option |
| R1.1, R1.2 | ok | core.test `has 152 tiles…`; P EC-19 | |
| R1.3, R1.4 | new | N `expands every hand to the same versions` | Dragon-suit pairs and Soap as zero checked by a separate reading of the schema |
| R1.5 | ok | P EC-50 | |
| R2.1, R2.2 | ok | core.test `orders E S W N…` | |
| R2.3, R2.4 | outside | S `rotates the dealer…`, `lets East stay…` | |
| R3.1, R3.2 | ok | C EC-01; P EC-47 | |
| R4.1, R4.2 | ok | C EC-03, EC-04 | |
| R4.3 | ok | C EC-02, `rejects 4 tiles and jokers` | Also for the courtesy pass |
| R4.4 | new | R `R4.4` | |
| R4.5 | ok | C EC-04; K secrecy | |
| R4.6 | ok | C EC-05, `runs left, across, right…` | First Left and Second Right only |
| R4.7 | ok | C EC-06, EC-07, EC-09 | All 175 legal blind combinations, both directions |
| R4.8 | ok | C EC-08 | The chosen seat submits 3 own tiles afresh (ARCHITECTURE.md) |
| R4.9 | new | R `R4.9` | |
| R4.10 | ok | C EC-10 | |
| R4.11 | new | R `R4.11` | |
| R4.12 | ok | C `R4.12` | |
| R4.13 | ok | C EC-11, EC-12 | Offer and number are one step (ARCHITECTURE.md) |
| R4.14 | new | R `R4.14` | |
| R5.1–R5.4 | ok | P EC-13, EC-23; R `R4.14` | |
| R5.5, R5.6 | ok | P `opens after every normal discard…`, EC-42 | |
| R5.7 | new | R `R5.7`; K invariants | |
| R5.8 | outside | | |
| R6.1 | new | R `R6.1`; P EC-24 | |
| R6.2 | new | R `R6.2, R6.7` | |
| R6.3 | ok | P EC-14 | |
| R6.4 | ok | P EC-25 | |
| R6.5, R6.6 | ok | P EC-15, EC-17, EC-18, EC-19 | One tile must stay to discard: P `never lets a claim use up the rack…` |
| R6.7 | new | R `R6.2, R6.7`; P EC-15, EC-16 | |
| R6.8 | FIXED | R `R6.8`; P EC-18 | Change 3 |
| R6.9 | new | R `R6.9` | |
| R6.10 | ok | P EC-23 | |
| R6.11 | ok | P EC-26 | |
| R6.12, R6.13 | ok | P EC-16, EC-27; W `on any discard it needs…` | |
| R6.14, R6.15 | ok | P EC-20, EC-21, EC-22 | |
| R6.16, R6.17 | ok | P EC-20, `R6.17` | |
| R6.18 | ok | P `opens after every normal discard…` | |
| R6.19–R6.22 | outside | S `call window`, `claim prompt` | |
| R7.1 | new | R `R7.1`; W `with as many jokers as fit` | |
| R7.2 | ok | P EC-33; M; W `never with a joker…` | |
| R7.3 | ok | C EC-02; P EC-14 | |
| R7.4, R7.5 | ok | P EC-29, EC-30, EC-31 | |
| R7.6 | ok | P EC-31, EC-34 | |
| R7.7 | new | R `R7.7` | |
| R7.8 | FIXED | R `R7.8…` (2 tests); P EC-32 (2 tests) | Change 1 |
| R7.9 | new | R `R7.9` | |
| R7.10 | new | R `R7.10` | |
| R7.11 | ok | P EC-29 | |
| R7.12 | ok | P EC-34 | |
| R8.1 | new | N `expands every hand to the same versions` | |
| R8.2 | ok | M `never matches a concealed hand…`; P EC-27 | |
| R8.3 | ok | W (54 hands) | |
| R8.4 | ok | M `accepts exposures that equal a whole group…`, `needs a separate group…`; P EC-28 | |
| R9.1 | ok | M; N `R9.1`; W | |
| R9.2 | ok | P EC-13, EC-32, EC-48 | |
| R9.3 | ok | P EC-49 | |
| R9.4 | new | R `R9.4, R9.6` | The confirm on passing is UI |
| R9.5 | ok | P EC-13 | |
| R9.6 | new | R `R9.4, R9.6` | |
| R10.1 | ok | P EC-26, EC-38, EC-39, EC-46 | |
| R10.2 | ok | P EC-41 | |
| R10.3 | FIXED | R `R10.3`, `R10.4 manual`; N `R10.1, R10.3`; P EC-39, EC-40 | Change 2. N compares 1,500 random positions with the rule read word for word |
| R10.4 | FIXED | R `R10.4 manual`; P `R10.4 manual`, EC-39 | Change 2 |
| R10.5 | FIXED | P EC-26; R `R6.8` | Change 3 |
| R10.6 | ok | P EC-42; R `R7.10` | |
| R10.7 | ok | P EC-26 | |
| R10.8 | new | P EC-43, EC-44; R `R10.8` | Cause 2 had no test |
| R10.9, R10.10 | ok | P EC-45, `R10.10` | |
| R11.1, R11.2 | ok | P EC-28, EC-46 | |
| R11.3, R11.4 | new | P EC-46; R `R11.4` | A lone false claim had no test |
| R11.5 | ok | P `R11.5` | |
| R12.1 | new | R `R12.1`; P EC-48 | |
| R12.2 | ok | P EC-47; R `R12.2` | |
| R13.1–R13.4 | ok | P EC-35 to EC-37; W (every hand, both ways of winning) | |
| R13.5 | FIXED | R `R7.8, R13.5`, `R13.5`; P `declaring after a call…` | Change 1 |
| R13.6 | outside | S `rotates the dealer and keeps the tally` | |
| R14.1 | new | P `R14.1` (5 cases); R `R14.1` | Tile showing only in an exposure had no test |
| R14.2 | new | P `R14.2`; R `R14.2`, `R4.4` | |
| R14.3 | new | P `R14.3`; R `R14.3` | |
| R14.4 | ok | C `R4.12` | |
| R15.1 | new | R EC-51; K secrecy | See "Notes" |
| R15.2–R15.5 | outside | S; net `security.test.ts` | |
| R15.6 | ok | K `is deterministic and survives saving…` | |

## Edge cases

EC-01 to EC-12 are in `C` and EC-13 to EC-50 in `P`, each under its own id; all agree with RULES.md. EC-51 had only the random secrecy
check in the soak; `R` now also checks every view, for every viewer, after every action of four games.

## Practice card

`W` wins each of the 54 hands through the engine: self-picked with as few jokers as possible, with as many jokers as fit (the 48 hands with a group of 3 or more), on a claim of every different tile it needs, and for each of the 38 X hands with the
groups of 3 or more exposed, each one in turn being the last one called. Payments are compared with the R13 table every time. A joker never stands in for a single or half a pair.

## Soak

`SOAK=4000` on `src/engine/soak.test.ts`: 4,000 random games in 650 s, no failure. The card is picked at random per game, the 54-hand practice card or
the small example card, and half the games use random rule options. Tile conservation, hand sizes and payments are checked after every action; agreement
of `legalActions` with `applyAction`, and secrecy, are sampled along the way. The games held 19,333 calls, 11,353 joker exchanges, 6,309 dead hands,
40,063 challenges, 693 wins (462 on a discard, 231 self-picked), 2,991 empty walls and 316 games with all four hands dead.

## Saved games and custom cards

**Fixed: saved games** (`src/session/gameCheck.ts`, used by `parseSavedSession` in `persistence.ts`; done at the CEO's request). A save is now refused, and the
stored copy removed, unless the whole game holds together. These altered saves used to be accepted:

- a card or rules inside the game that differ from the checked ones in the settings (only the card id was compared);
- racks of the wrong size (only the total over all places was checked);
- Charleston passes, votes, courtesy offers or claims that are junk (the next pass threw a TypeError) or name tiles the player does not hold (nine tiles
  then existed twice);
- an exposure whose `kind` is not its tiles' kind, a dead mark without a reason, a draw from an empty wall, a call window for a tile that was not just
  discarded, a finished game without a score, junk in the log.

`gameCheck.test.ts` checks that states from real games under four rule sets are accepted and that 24 altered saves are refused. This covers everything
`src/app/savedGame.ts` checks, so that file can go.

**Open: gaps in other folders** (reported, not changed)

1. **Custom cards** (`src/features/cards/validation.ts`, `playableCard`). It promises a card that passes `validateCard` but checks hands one by one, so the
   limit on the whole card's number of versions is skipped. A card with 10 hands full of "any" choices was offered as playable while `validateCard` refused it;
   its first discard took 0.5 s here. The time grows with the number of hands, and a card may hold 200. Such a game also cannot be resumed, because loading
   does run `validateCard`. Fix: return null when `validateCard` refuses the result.
2. **Call warning** (`src/ui/table/useCall.ts`, `CallPrompt.tsx`). The "Call anyway?" warning looks only at the group size. A player who swaps a joker for a real
   tile can pick a mix that kills the hand without being warned. Fix: also warn when the picked mix has fewer jokers than `current.jokers`.

## Notes

- Views carry physical tile ids, so a modified client could recognise a tile it passed when it reappears elsewhere. At a real table identical tiles look the same. The interface does not show ids; closing this would mean renaming tiles per viewer.
- The game over screen reveals all racks after a wall game too, as types.ts says.
