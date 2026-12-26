# Seam review findings

Severity: **High** = a player gets stuck, loses data or sees a secret; **Medium** = visibly wrong; **Low** = rare or mild.

## 1. High: the game stays paused after the menu closes itself (src/ui, fixed in f73d75b)

The menu, settings, rules and log sheets pause the session. Two paths lose the sheet but not the pause. Every tap is then
refused with "The game is paused.", bots stand still, and nothing on screen says how to go on (opening and closing the
menu does it, by accident).

- Any mode: open the menu, go back with the browser or a swipe, tap "Resume your game". `ActiveGame.suspend()` sees an
  existing pause and leaves it alone, so `unsuspend()` does nothing.
- Pass-and-play: open the menu during your turn, lock the phone, unlock, tap "I'm Ann". The session covers the rack, so
  `viewer` becomes null and the effect in `TableScreen` drops the sheet without `setPaused(false)`.

Both reproduced with the real `<App />` in a throwaway happy-dom test. Checked fix for `src/ui/TableScreen.tsx`:

```diff
     if (viewer === null) {
-      setSheet(null);
+      // A sheet that pauses the game stays: closing it here would leave the game paused with nothing to resume it.
+      setSheet((open) => (open && PAUSING.includes(open.type) ? open : null));
       setSuggested(NO_TILES);
     }
   }, [moment, viewer]);

+  // A new table screen has no sheet open, so a pause left by the menu of the previous one (Back was pressed) is over.
+  useEffect(() => {
+    if (client.getSnapshot().paused) client.setPaused(false);
+  }, [client]);
```

The second effect must stay in `TableScreen` (a child), so it runs before `TableRoute` calls `start()` and `unsuspend()`.

## 2. Low: cards that freeze the bots (src/card, fixed)

A shared card could pass validation with up to 500,000 variants. Measured at 383,040: 2 to 4 s per bot move and 540 MB on
the laptop, so a phone would freeze or run out of memory. The limit is now 100,000. Generous home-made cards still pass
(tests in `src/card/validate.test.ts`).

## 3. Low: "Edit as text" turns a blank name into sections (src/features/cards, open)

The editor lets you clear the card's name. `formatCardText` then writes a bare `Card:` line, which `parseCardText` reads as
a heading. After any edit and Save, the card has extra sections "Card" and "By: Rose", and the author is gone. "Copy as
text" followed by Import does the same. Checked fix in `src/features/cards/cardText.ts`: allow an empty value.

```diff
-const META = /^(card|name|by|author|about|description)\s*:\s*(.+)$/i;
+const META = /^(card|name|by|author|about|description)\s*:\s*(.*)$/i;
```

Failing test today:

```ts
it('keeps a card without a name in one piece', () => {
  const card = { ...EXAMPLE_CARD, name: '', author: 'Rose' };
  const back = applyCardText(card, parseCardText(formatCardText(card)));
  expect(back.sections).toEqual(card.sections);
  expect(back.author).toBe('Rose');
});
```

## 4. Low: messages (src/engine and src/card, fixed)

Refused moves no longer name engine phases (COPY.md item 9), and "Unknown or malformed action." and "There is no such
exposure." are in plain words too. The duplicate-hand warning now counts within the section, as the editor does (COPY.md
item 31): "This is the same as hand 3 in 2468."

## 5. An idle guest stalled an online game (src/net, fixed)

A bot covers a guest who leaves, or whose link drops, but a guest who stayed connected and walked away blocked the table.
Now, after 3 minutes (`IDLE_MOVE_MS`) without doing anything about a move they owe, an Intermediate bot makes that one move from
their own view (`HostRoom.checkIdle`). Tests: `src/net/idle.test.ts`.

- The controller is not swapped: the host answers the session's open request, as the guest's message would, in one
  synchronous step. So it cannot overlap with a drop, the cover, or the guest's own late move.
- Only a move ends the wait. A pause by the host, or the host's device sleeping, starts it again; refused actions, holding
  the timer, dropping and coming back do not (see batch 5).
- After a call or an exchange the bot also finishes that turn.
- Known limit: the host only sees moves sent, so someone still choosing tiles after that time counts as idle.

## 6. Low: a test on main always fails (src/app/resume.test.tsx, open)

"removes a save with a missing tile" does `s.game.wall.pop()`. In that seeded game the last saved turn has an empty wall,
so nothing is removed and the save is rightly accepted. The app is fine. Checked fix: `s.game.seats[0].rack.pop()`.

## What was run and found clean

All with throwaway tests in happy-dom or plain vitest; random, so not proof.

- Whole app, random taps (solo, pass-and-play with 2 and 4 people, 3 rule sets, phone lock, Back and Resume, reload):
  13,500 steps before the kit restyle, 7,200 after (4,500 of them with the double-tap guards). No crash, no stuck table, no rack or coach on a public or handoff
  screen. Few of the 4-person games reached the end, so their late screens are the least covered.
- Online, host and 3 guests over loopback with hostile messages, drops, leaves and reloads: about 19,000 updates compared
  with the host's true state. No hidden tile leaked, no hang.
- Storage: every `amj.*` key damaged at random, 15 routes, 1,800 rounds. No error screen.
- Card editor, 2,250 random edits: whatever was stored loaded again, listed cards always validated, and share codes and
  text kept every hand.

## Batch 4: regression pass (main with bots v3, d0fa40b)

- Whole suite: 1059 passed, 27 skipped, 1 failed (finding 6, with the Integrator).
- Read against the session contract: double-tap guards, `autoDraw`, the host's leave question, the idle-guest move. Nothing
  found that leaves a player stuck or shows a rack to the wrong person in pass-and-play. Log lines and toasts still use
  public information only, and no lesson step waits on a guarded button.
- Not wired yet: nothing outside `src/bots` calls `prepareBots` or passes `temper`. Bots work without both.

## Batch 5: docs/review/SECURITY.md

Checked by running the old code on a laptop first.

| Item | Before | Now |
|---|---|---|
| 1.1 heading regex | about 4,000 characters froze the page for 138 s | line limit first, no regex for `==`, U+2028/2029 end a line |
| 1.2 spaces in a code | 7 s for 40,000 spaces, 4 times that for twice as many | linear |
| 2.4 impossible hands | 150 ms per hand, not counted: about 30 s for 200 | counted before they are tried |
| 1.3 two limits | 500,000 on import, 100,000 in games | one limit, `tooManyVariants` in src/card |
| 2.1 idle clock | restarted by refused actions, `holdTimer` and rejoining | only a move ends the wait |
| 2.3 host updates | `rackCount`, history and names unchecked | seats, exposures, discards, phase type, history and names checked |

- 2.1, second half, open: the host still cannot remove a guest during a game. That needs a button.
- 2.3, partly open: events, legal moves and the details of a phase are still trusted. A modified host can make the guest's
  table fail (the error screen catches it), but no longer through the counts above.
- 3.1, no change: in the current build the page's two asset links match the service worker's test and are both in its list,
  and every listed file exists. Only a change of `base` or of the asset folder would break it.
- 2.2 and the other LOW items: not done.
