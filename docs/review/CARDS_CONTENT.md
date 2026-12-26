# Card content review: Practice, Starter, Challenge

Reviewed at 93a0f50 by reading the card data. All 121 hands (54 / 21 / 46) were also expanded by a separate throwaway script (not the app's code, nothing in the repo was run). It covered every suit, number, wind and dragon choice.

**Clean:** every hand totals 14; every version of every hand can be built from the set (the most jokers any hand *must* use is 2: `quint-gap`, `quint-gale`, `quint-ends` on Practice); all 13 hands without a group of 3+ are concealed and worth 50 or more; every written note and sum matches its tiles; no hand is a duplicate or special case of another on the same card. The findings below are about values, clarity, balance and originality.

P = src/card/practiceCard.ts, S = src/card/starterCard.ts, C = src/card/challengeCard.ts. "Versions" = different tile combinations that make the hand. Replacement hands marked (checked) total 14, can be built, and equal no hand now on the three cards. They have not been played by bots, or compared with a League card. After changing any hand, rerun the card tests and the bot balance report.

## Originality

From memory only; no League card was available, and I cannot name years. Percentages are my confidence that the same hand has been on a League card. A short tile pattern may well be generic, so this is a caution, not a legal view.

1. **MED** P:75 `pairs-like`, prints FF 11 11 11 22 22 22 (three suits). About 70%: the same 14 tiles as a League Singles and Pairs hand I remember as "FF 11 22 11 22 11 22, any 3 suits, any 2 consecutive numbers". Only the print order differs. Fix (checked): `'F2 ax*2 bx*2 cx*2 ax+1*2 bx+2*2 cx+3*2'`, C 50.
2. **MED** P:78 `pairs-honors`, NEWS NEWS DD DD DD. About 60%: its tiles are exactly NN EE WW SS DD DD DD, the traditional all-honors seven pairs, which I believe the League has also printed. Writing the four wind pairs as two NEWS blocks also hides that this is seven pairs. Fix (checked): `'NEWS ax*2 bx*2 cx*2 D1*2 D2*2'`, C 60. If the hand stays, print it as `N*2 E*2 W*2 S*2 D1*2 D2*2 D3*2`.
3. **MED** S:23 `like-winds`, 1111 1111 NNN SSS. About 60%: the League has used NNN 1111 1111 SSS with like odd numbers (and an EEE / WWW partner with even numbers). Ours allows any number but is otherwise the same. Fix (checked): `'F2 ax*4 bx*4 W1*4'`, X 25. This also fixes item 11.
4. **LOW** About 50%: P:64 `dragon-compass` (FFFF NEWS DDD DDD). Fix (checked): `'F3 NEWS D1*4 D2*3'`, C 35. About 50%: P:12 `even-bridge` (2222 44 66 8888 FF). About 35-40%: C:48 `run-bridge` (FFF 1111 2 3 4 5555) and P:35 `quint-gale` (NNNNN FFFF 11111). Have someone who owns several recent cards compare these with the three above and P:41 `run-ladder`, already raised in CONTENT.md item 31.
5. **MED** P:9-73 section headings. I am very sure (95%) that "Any Like Numbers", "Consecutive Run", "Winds – Dragons", "Quints", "2468", "13579", "369" and "Singles and Pairs" are the League's usual headings, and Practice also lists them in the League's usual order. The words are generic, and docs/BRIEF.md asked for these categories, but together they make the default card look like a League card. Cheap fix: use the Starter Card's own headings on all three cards (Even Numbers, Odd Numbers, Like Numbers, Consecutive Numbers, "3, 6 and 9", Winds and Dragons) and put the sections in a different order. This changes display names only; keep the section ids.

## Values

6. **MED** S:35 `three-ends` pays 30, S:16 `odd-ends` pays 25. They are the same hand with 9s instead of 7s (FF, two pungs in each of two suits, 3 versions each, both X), so a learner cannot see why one is worth more. Fix: `three-ends` 25.
7. **MED** P:39-49 Consecutive Run: easier hands pay more. `run-hill` (P:44, no pairs, 42 versions, jokers usable everywhere) and `run-hops` (P:47, only FF is a pair, 30 versions) pay 30. `run-ladder` (P:41, two number pairs, one suit, 15 versions) pays 25. Fix: `run-hill` and `run-hops` 25, `run-ladder` 30.
8. **MED** P:48 `run-six` C 35 against P:15 `even-stepping` C 45. `run-six` needs four number pairs, and jokers can fill only 6 of its tiles; `even-stepping` needs two singles, and jokers can fill 12. Fix: `run-six` 45, `even-stepping` 40. This leaves `run-six` 5 under the all-pairs hands.
9. **LOW** Smaller inversions on Practice:
   - P:63 `wind-crossing` X 30 (no pairs, 27 versions) against P:62 `wind-breezes` X 25 (two pairs, 3 versions). Swap them.
   - P:12 `even-bridge` and P:54 `odd-guard` X 25 against P:25 `sum-15` X 30: all are two kongs, two pairs and FF, with 6 versions. Pay 30 for all three.
   - P:64 `dragon-compass` C 30 against P:22 `like-compass` C 35: both are NEWS plus groups, and `dragon-compass` has 3 versions against 27. Pay 35.
10. **LOW** Smaller inversions on Challenge:
    - C:17 `even-harmony` and C:55 `mixed-stairs` (C 45) need 10 tiles as singles or pairs, and jokers can fill only 4. C:40 `quint-jewel` (C 50) needs 3 such tiles besides its Flowers, jokers can fill 11, and it has 63 versions. Fix: 50 for the first two, 45 for `quint-jewel`.
    - C:22 `odd-shadow` (C 45, 60 versions, two number pairs) pays more than C:18 `even-compass` (C 40, NEWS and two pairs, 6 versions). Swap them.
    - C:60 `three-posts` X 40 and C:16 `even-core` X 35 have the same shape (four pungs, two singles). Pay 35 for both.

## Clarity, above all on the Starter Card

11. **MED** S:23 `like-winds` prints NNN SSS and means exactly North and South. S:38-40 print NNN EEE as *samples* for "any 3 winds" or "any 2 winds". The `like-winds` note ("Any like numbers, any 2 suits") says nothing about winds, so a learner has to notice what is missing. Fix: replace it (item 3), or add the note 'Any like numbers, any 2 suits, North and South only'.
12. **MED** S:10 `even-halves` and S:13 `even-line` print the same characters, FF 222 444 666 888. Only the colors and the small note tell them apart, they are three lines apart, one is X 25 and the other C 35. A beginner who calls 2s and 4s and then goes on in the same suit has a hand that fits neither. Fix (checked), replace `even-line`: `'F3 a2*4 a4*3 a8*4'`, C 35.
13. **MED** S as a whole: 10 of 21 hands are four pungs and a pair (S:10, 13, 16, 17, 18, 30, 33, 34, 35, 39), and all three Odd Numbers hands are. The card promises hands that are "easy to tell apart" (S:2). Fix: turn two or three into kong hands, for example `odd-ends` to `'F2 a1*4 a7*4 b7*4'` (checked), X 25. This also ends its likeness to `three-ends` (item 6).
14. **MED** P:47 `run-hops` is under Consecutive Run, but its numbers are not consecutive (1-3-5, 2-4-6 and so on). Its generated note is "Any numbers spaced like 1-3-5, any 2 suits", which is hard to follow. Fix: add the note 'Any 3 numbers two apart (1-3-5, 2-4-6, 3-5-7...), any 2 suits'.
15. **MED** C:77 `pairs-honors` prints NN EE W S with the note "Any 3 dragons, any 4 winds". Nothing says that you choose which two winds are the pairs, and "any 4 winds" is empty because there are only four. Fix: note 'Any 2 winds as pairs, the other 2 as singles, a pair of each dragon'.
16. **LOW** src/card/notation.ts:135 writes "any 3 dragons" when a hand uses all three (P:78, S:39, C:64, C:68, C:77). Next to DDD DDD DDD this can be read as a free choice, or as allowing repeats. Fix: for 3, write 'all 3 dragons'; for 2, 'any 2 different dragons' (and the same for winds). For C:64 `honor-dragons` add the note 'NEWS, a kong of any dragon, pairs of the other 2'.
17. **LOW** C:28 `like-jewels` prints R G 0, the only hand on the three cards with R and G. The note explains only the 0, and the rules page (src/app/screens/Rules.tsx:90-96) and the legend (src/features/tutorial/Visuals.tsx:98) do not explain R or G. Fix: note 'Any like numbers, any 3 suits, one of each dragon (R, G, 0 = Soap)'.

## Balance and near-duplicates

18. **MED** C:37-43 Quints: all five are concealed, and so are all three Mixed Suits hands (C:52-56), all seven pairs hands and four of five Winds – Dragons hands. In total 31 of 46 are C (67%). Quints are where calling matters most, but here they can never be called, so whole sections offer no table play or joker exchange. Fix: make `sextet-meadow` (C:42) X 45, `quint-jewel` (C:40) X 45 (instead of the C 45 in item 10) and `mixed-bookends` (C:54) X 35. That gives 28 of 46 (61%).
19. **MED** C:30 `like-weathervane` (NEWS 1111 D 1111 D, C 40) and C:38 `quint-compass` (NEWS 11111 D 1111, C 50) share 13 of 14 tiles. A player is always on both at once. Fix (checked), replace `quint-compass`: `'E*1 W*1 ax[4] bx*5 D1*3'`, C 50. Its generated note would be 'Any 4 consecutive numbers, any 2 suits, any dragon'; add 'East and West only'.
20. **LOW** Other close pairs on Challenge, 12 of 14 tiles shared: `run-pebbles` (C:45) and `run-bridge` (C:48), both FFF and five numbers in one suit; `honor-needle` (C:65) and `honor-court` (C:67). Fix (checked) for the first, which also helps item 4: `run-bridge` = `'F4 ax*3 ax+1*1 ax+2*1 ax+3*1 bx+4*4'`, X 35. The second pair can stay.
21. **LOW** Challenge has 3 hands each in Any Like Numbers (C:27), Number Play (C:32) and Mixed Suits (C:52), but 7 in Singles and Pairs (C:70). Fix: move `even-chain` (C:15, any two even numbers) to Any Like Numbers, or add one X hand there.

## Wording

22. **LOW** P:24 the section "Addition" contains a multiplication, 4 x 6 = 24 (P:27). Fix: call it "Number Play", as the Challenge Card does (C:32).
23. **LOW** Multiplication is written with the letter x (P:27, C:33, C:34). Fix: use ×.
24. **LOW** "Singles & Pairs" (P:73) against "Singles and Pairs" (C:70), and "Winds – Dragons" (P:59, C:63) against "Winds and Dragons" (S:37). Fix: use "and" everywhere.
25. **LOW** src/card/shorthand.ts:57 sets the author to "American Mahjong app", and the card sheet prints it as "by American Mahjong app" (src/ui/cardview/CardSheet.tsx:13). Fix: "Fourth Seat".

No British spelling was found in card names, section names, descriptions or notes.
