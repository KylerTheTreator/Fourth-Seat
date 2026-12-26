# Tutorial and coach review: as a beginner and as a teacher

Reviewed on main by reading only (nothing was run). Items already in COPY.md, CONTENT.md and MOBILE.md are left out. "UNSURE" marks points that need a look on a device.

1. **HIGH** src/shared/settings.ts:34 (reached from src/features/tutorial/LessonScreen.tsx:325). The last lesson ends with "Play a game", but the new-game screen then offers **Intermediate** bots by default. A learner's first real game is against the wrong opponents, and nothing tells them to pick Beginner.
   Fix: `botDifficulty: 'beginner',` in DEFAULT_SETTINGS. Also change the done text in LessonScreen.tsx:319 (see item 6 for the coach half): "You know the basics. Start with Beginner bots."

2. **HIGH** src/features/tutorial/scriptedTable.ts:192 with src/ui/table/Results.tsx:145-164. `canStartNextGame: false` makes the results screen in lesson 8 say "Waiting for the host to deal again…" and show a "Leave" button, from the winning tap to the end of the steps. There is no host; the learner thinks the lesson is stuck, and "Leave" drops them out of it.
   Fix, in tutorial.css: `.tut-at-table .tbl-res-acts { display: none; }` (this also removes "See the table", which would hide the hand and payments the next steps point at).

3. **HIGH** src/features/tutorial/coach/memory.ts:44-48, 228-258. The coach argues with itself. It picks tiles by usefulness first and risk only as a tie-break (read.ts:165), but as soon as the player lifts the suggested tile, `selectionHint` can replace the advice with "That discard is risky" (D2), "… helps … Sure you want to throw it?" (D4), or in the Charleston "Careful, … helps" (CH2) and "That's a pair … Sure?" (CH3). A beginner who obeys gets told off and has no way to know which advice holds.
   Fix, replace lines 46-47:
   ```ts
   // Never warn against the coach's own suggestion.
   const obeys = !!selection?.tiles.length && base.tiles.length > 0
     && selection.tiles.every((t) => base.tiles.some((b) => kindOf(b) === kindOf(t)));
   const warning = selection && this.last && !obeys ? selectionHint(this.last.reading, selection, nameOf(snapshot)) : null;
   return warning ? { ...base, hint: warning } : base;
   ```
   The risk stays readable: the "Why?" of D1 already contains "Careful: … might want it."

4. **MED** src/features/tutorial/lessons/play.ts:41-44, 90. Two controls that every real game needs are never taught. (a) The **Card** button: the learner goes from five hands printed in the speech bubble to a full card, without being shown how to open it at the table. (b) **Pass** on the call panel: the only call lesson refuses Pass, while in a real game the panel opens for every tile that could be called, mostly to be declined.
   Fix (a), add to lesson 5 before the Sort step (the runner already lets `card` through):
   ```ts
   {
     text: 'Not sure what you need? The **Card** button opens the card at any time, and shows how far away each hand is. Tap **Card**, look, then close it.',
     glow: { anchors: ['card'] },
     gate: { type: 'anchor', anchor: 'card' },
   },
   ```
   ("shows how far away" depends on the coach setting, which is on by default.)
   Fix (b), add as the last step of lesson 6:
   ```ts
   { text: 'In a real game this panel opens whenever you **could** call. Often you shouldn’t: if the group doesn’t help your hand, tap **Pass**.' },
   ```

5. **MED** src/features/tutorial/lessons/charleston.ts:30, 35; play.ts:15, 81-83, 136-138; wisdom.ts:31, 100. The other players are called West, North and East, exactly like tiles, and no step says so or says that the learner sits South. The learner reads "Now throw the **West**", "Throw the **South**", "North showed Norths", and is asked to pass "East" to a player called West.
   Fix: charleston.ts:30: "Before play comes the **Charleston**: a tile swap. You sit **South**. The others are named after their seats too: **West** on your right, **North** across, **East** on your left. We’re aiming for **Even Stairs**." charleston.ts:35: "Choose `1 Crak`, `9 Dot` and the `East wind`, then tap **Pass 3 tiles**." play.ts:81-83: "Throw the **South wind**." play.ts:136-138: "Now throw the **West wind**." wisdom.ts:100: "The player North showed three North winds and four Red Dragons: probably **Breezes**."

6. **MED** src/features/tutorial/Visuals.tsx:41 and LessonScreen.tsx:319. The coach switch in the last lesson only writes the setting. The new-game screen uses the remembered choice instead (src/app/newGame.ts:130), so for anyone who has started a game or changed anything on that screen before, the switch has no effect on the next game. The done screen also promises "The Coach will be there to help" when the learner just switched it off.
   Fix, in Visuals.tsx (import `STORAGE_KEYS, loadJson, saveJson` from '../../shared'):
   ```ts
   const setCoach = (coach: boolean) => {
     updateSettings({ coach });
     const stored = loadJson(STORAGE_KEYS.newGame);
     if (stored && typeof stored === 'object') saveJson(STORAGE_KEYS.newGame, { ...stored, coach });
   };
   ```
   and `onChange={setCoach}`. In LessonScreen.tsx:319 use `getSettings().coach ? 'You know the basics. Start with Beginner bots, and the Coach will help you.' : 'You know the basics. Start with Beginner bots.'`

7. **MED** src/app/screens/TableRoute.tsx:47, src/ui/table/Hud.tsx:22, src/ui/TableScreen.tsx:72, 162. The coach can be switched off at the table but not on. In a game started without it the bulb is missing, and the table's own Settings sheet has no coach switch, although lesson 10 says "Change it any time in Settings"; the player has to leave the table for the app's Settings. The other way round, a coach closed with the bulb is open again after leaving and resuming.
   Fix: always give the table a coach and let the choice decide whether it starts open.
   ```tsx
   // TableScreen props: coachStartsOpen?: boolean; onCoachToggle?: (open: boolean) => void;
   const [coachOpen, setCoachOpen] = useState(coachStartsOpen ?? true);
   const coach = renderCoach ? { open: coachOpen, toggle: () => { setCoachOpen(!coachOpen); onCoachToggle?.(!coachOpen); } } : null;
   // TableRoute
   renderCoach={renderCoach} coachStartsOpen={game.coach}
   onCoachToggle={(coach) => {
     setCoach(coach);
     const choices = applyDefaults(loadJson(STORAGE_KEYS.newGame), { coach }, getSettings());
     if (choices) saveJson(STORAGE_KEYS.newGame, choices);
   }}
   ```
   "What happened" stays reachable from the menu.

8. **MED** src/features/tutorial/coach/advice.ts:338-346 with src/ui/table/Board.tsx:169 and useCall.ts:37. "Calling this gets you closer to …" does not say **which** group. The panel preselects the smallest one (Pung), the coach may mean the Kong, and its tile marks are not drawn during a call (`marked={call ? call.picked : suggested}`). A beginner who trusts it and taps "Call Pung" can lock in the wrong group.
   Fix: add `const GROUP: Record<number, string> = { 3: 'Pung', 4: 'Kong', 5: 'Quint', 6: 'Sextet' };` and use
   K6: `` `Call a ${GROUP[best.o.size]}! Use your real ${kindName(kind)}s and keep the Joker.` ``
   K2: `` `Call a ${GROUP[best.o.size]}: it gets you closer to ${hand}.` ``

9. **MED** src/features/tutorial/tutorial.css:61 with LessonScreen.tsx:183. When a step lights nothing, the bubble is centred without a maximum height, so a tall one is cut off at top and bottom and cannot be scrolled. Worst case is lesson 9 "Which hand on our card uses **both** groups?": text, five hands, "None of them" and the action row need roughly 520 to 570 px. On a phone held sideways (about 360 px high) the text, "Show me" and part of the "None of them" answer are off screen. (Height added up from the CSS, not measured.)
   Fix: `.tut-floating { max-height: calc(100dvh - 20px); }` (the bubble inside already scrolls).

10. **MED** src/features/tutorial/lessons/basics.ts:14, 103, 110. The first three lessons (23 steps, 9 questions) never say what a game looks like, yet lesson 2 already uses "claim other players' discards", "show groups", "concealed" and "expose". Discards come in lesson 5 and exposing in lesson 6.
    Fix, line 14: "Welcome! Four players race to complete a hand of 14 tiles. On your turn you draw one tile and throw one away. First, let’s meet the **152 tiles**." Line 103: "The letter says how you may collect. **X**: you may also pick up tiles that others throw away. **C** (concealed): you collect it all yourself, and may pick up only the very last tile." Line 110: 'That one is marked X. Look for the C.'

11. **MED** src/features/tutorial/lessons/play.ts:105-122. Lesson 7 looks like the same hand as lesson 6 (same groups, same four 8s on the table) but silently has one Flower and the Joker less and a 6 Bam and a 5 Crak more. Lesson 6 ended "one away, you need a 6 Bam"; the learner now sees that pair and no win, and wonders where the Joker went.
    Fix, line 106: "A new game, and Even Stairs again. This time you have no Joker. A Joker stands in for any tile in a group of **3 or more**, never in a single or a pair."

12. **MED** src/features/tutorial/LessonScreen.tsx:157-171, 226-243. At the table there is no visible way out of a lesson: the app's Back bar and "All lessons" are covered (tutorial.css:54), and the only exit is Menu, then "Leave the table", with the hint "Your game is kept", which no lesson mentions. A learner who wants to stop halfway thinks they are locked in. Progress is saved; they just cannot know it.
    Fix, in Bubble after the "Previous step" button: `{compact && <IconButton icon="close" label="All lessons" onClick={toList} />}`

13. **LOW** src/features/tutorial/lessons/charleston.ts:61-63. In the blind step, choosing 2 or 3 instead of 1 also takes one or both chosen tiles back (src/ui/table/Charleston.tsx:196). Going back to 1 does not restore them, and the text and hint keep saying "First choose 1 blind tile", which is by then already done. The way on (tap the glowing tile again) exists but is not named, and "Show me" appears only after two refused taps.
    Fix: hint: 'You need the 3 Crak, the 1 Dot and 1 blind tile. If a tile jumped back to your rack, tap it again.' and end the text with "Choose **1** under your two tiles."

14. **LOW** src/features/tutorial/coach/memory.ts:109-116. News that comes up during your turn is held back and shown after your discard until your next move, without checking it again. "Nice! Now 3 away" (H2) can appear after a discard that put you back to 4, and "Only 16 tiles left" (E1) stays while the wall counter beside it drops.
    Fix: keep `private newsAway = 14;`, set `this.newsAway = now.away` wherever `lastNews` is set to `news`, and add to the condition on line 115: `&& !(['H2', 'H5'].includes(this.lastNews.id) && now.away !== this.newsAway)`. E1 text: 'The wall is almost empty. Think safety.'

15. **LOW** src/features/tutorial/coach/advice.ts:227. "You could swap your 5 Crak for Rose’s Joker!" outlines the 5 Crak in the same way as a suggested discard, does not say where to tap, and hides the discard advice until the swap is made. A beginner may throw the outlined tile.
    Fix: text `` `Don’t throw your ${kindName(kind)}: swap it for ${whose} Joker. Tap the Joker button.` `` (with the Blanks house rule the button is called "Swap", Board.tsx:196).

16. **LOW** src/features/tutorial/lessons/play.ts:129. Tapping North's group opens a sheet over the lesson text, and the sheet needs a second tap that the step does not announce.
    Fix: "You hold a real **5 Crak**. Tap North’s group, then tap **Give 5 Crak, take joker**."

17. **LOW** src/features/tutorial/lessons/play.ts:25. "Your turn: you **draw** a tile" sounds like something to do, and in lesson 7 a glowing **Draw** button is on screen for two steps and answers "Nothing to do here yet". In real games the app draws by itself (src/app/newGame.ts, `autoDraw: true`).
    Fix: "Your turn: you **draw** a tile. The app does that for you. It’s a South wind."

18. **LOW** src/features/tutorial/lessons/play.ts:70, 79. The panel shows "Pung", "Kong" and "Quint", but only Kong is explained; Pung appears first in a check question and Quint never.
    Fix, line 70: "West threw an **8 Bam**, and you hold three, so you may **call** it. A **Pung** is three alike, a **Kong** four, a **Quint** five (with a Joker). Choose **Kong**."

19. **LOW** src/features/tutorial/lessons/basics.ts:145. "Which tile is least useful here?" is asked on a page that no longer shows the rack or the hand.
    Fix: ask: 'You are building Even Stairs, `FFF 22 444 66 8888`, in Bams. Which tile is least useful?'

20. **LOW** src/features/tutorial/lessons/basics.ts:135. The likeliest wrong answer, Quiet Pairs, is only one tile worse (5 away against 4: it has the Flowers, 2s, 4s, 8s and one North). "Count again, and look at those even Bams" does not help, because those are in Quiet Pairs too.
    Fix: `wrong: (h) => (h === T5 ? 'Close! But Quiet Pairs is all pairs, so your third 8 and your Joker are no use there. Look for a line with bigger groups.' : 'Count again, and look at those even Bams.')`

21. **LOW** src/features/tutorial/lessons/wisdom.ts:23. "Singles & Pairs hands" is a card section the learner has not been told about.
    Fix: "Win with **no Jokers** and every payment doubles again. Hands made only of single tiles and pairs don’t get this, since they can never use Jokers."

22. **LOW** src/features/tutorial/LessonList.tsx:37-41, progress.ts:38-42. A half-finished lesson always reopens in the middle, with no way to start it again except tapping "Previous step" up to 13 times. Only one place is kept: going past the first step of another lesson forgets the first one's.
    Fix for the restart, before the Skip button (saveStep with 0 already clears the place):
    ```tsx
    {resume?.lesson === lesson.id && (
      <button type="button" className="tut-skip" onClick={() => saveStep(lesson.id, 0)} aria-label={`Start ${lesson.title} from the beginning`}>
        Restart
      </button>
    )}
    ```
    Fix for the place: store `resume` as `Record<string, number>` (lesson id to step) plus `last: string | null` for the "Continue" button.
