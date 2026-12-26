# Seam review findings

Severity: **High** = a player gets stuck, loses data or sees a secret; **Medium** = visibly wrong; **Low** = rare or mild.

## 1. High: the game stays paused after the menu closes itself (src/ui, open)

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
