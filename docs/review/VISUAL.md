# Visual review of the committed screenshots

Pictures only; nothing was run. All paths are under `design/shots/`. I looked at every picture except four 390x844 near-duplicates (error and empty Stats, light and dark). Causes and file references come from reading the code.

Count: 1 HIGH, 13 MED, 14 LOW.

What the pictures cannot show:
- The `cards/` pictures (13:23) are older than the current card screens (wooden footer, "may call" instead of "open"). Differences already fixed there are not listed.
- `tutorial/390-light-mahjong.png` still says "Threw the tile", and the 390x844 lesson lists in `app/` still say "Claim"; the code already has the new words.
- No picture shows Home with a game to resume, the menu, seat or swap sheets, Results at 360x640, the Charleston at 360x640 without something on top of it, or the table with Large tiles on.

## Findings

1. **HIGH: Dead-hand label cut off at the screen edge**
   - Where: `tutorial/390-dark-scoring.png`
   - Problem: Right-hand player: "Dead hand" reads "Dead ha" and runs off the screen. `.tbl-who small` never wraps and the side column is narrower than the text, so any dead side player should be affected; the left side was not pictured.
   - Fix: Show "Dead" for side players (keep "Dead hand" in the aria-label), or let the note wrap to two lines.
   - Owner: table (Seats.tsx:54, table.css:38)

2. **MED: Home settings button touches the top of the screen**
   - Where: `app/home-360x640-light.jpg` (all home and update shots)
   - Problem: Top right: the round button starts at y=0, while the Back button on every other screen starts about 8px down. It looks cut off, and on a phone without a notch it sits against the browser bar.
   - Fix: Give the home header the same 8px top padding (plus safe area) as `.ui-screen-head`.
   - Owner: app screens (Home.css)

3. **MED: Messages cover the wall count**
   - Where: `net/08-guest-away.png`, `tutorial/390-dark-coach-why.png`, `tutorial/360-light-coach-call.png`
   - Problem: Top centre: "Ann called 5 Crak from Rose for a pung" and similar messages lie on top of "left in the wall", hiding it at each such event. In 08 an edge of the pill sticks out below, which looks like a glitch.
   - Fix: Place messages just below the top bar, or swap the wall pill for the message at the same size instead of stacking them.
   - Owner: table (table.css:23)

4. **MED: Important hosting warning is below the fold**
   - Where: `net/04-host-lobby.png`, `app/online-host-360x640-light.jpg`
   - Problem: "Friends can only join while this screen is showing" comes after all the game settings, half under the Start bar in 04. At 360x640 the first view ends at chair 4, so the host sees Share and no warning, then switches to a messaging app and closes the door on friends.
   - Fix: Put one short line directly under Share / Copy link: "Come back here after sending: friends can join only while this screen is open." Leave the rest at the bottom.
   - Owner: online (Lobby.tsx:429)

5. **MED: Main button adds to a section you are not looking at**
   - Where: `app/card-editor-360x640-light.jpg`, `app/card-editor-390x844-light.jpg`
   - Problem: The page opens at section 2468, but the big gold button says "Add hand to Singles & Pairs", the last section with hands. A second "+ Add hand" sits in the 2468 list just above it. Easy to add a hand to the wrong place.
   - Fix: Make the button follow the section in view, or show it only after a hand has been opened and rely on the "+ Add hand" rows until then.
   - Owner: cards (EditorScreen.tsx:250-272)

6. **MED: Greyed-out main buttons look muddy, and do not match each other**
   - Where: `app/online-360x640-dark.jpg`, `app/card-import-360x640-dark.jpg`, `turn-theme-dark-390x844.png`, `charleston-390x844.png`
   - Problem: "Create a room", "Check card", "Discard" and "Pass 3 tiles" turn into dark text on olive or brown, hard to read, worst in dark mode. On the online screen the disabled "Join room" is flat grey while the disabled "Create a room" is tan with a raised lip, so one looks broken and the other pressable.
   - Fix: One disabled look for all variants: flat neutral face, no lip, readable muted text; use a light ink on the wood bar and in dark mode. Replace the filter + opacity rule.
   - Owner: table (shared button, src/ui/kit/kit.css:14)

7. **MED: Coach detail is sliced through a line of text**
   - Where: `tutorial/390-dark-coach-why.png`
   - Problem: Bottom of the open "Why?" panel: "Needs two 8 Bams and two 8 Craks" is cut in half against the rack, with nothing to show that the panel scrolls. The panel also squeezes the board until June's wall touches "You are East".
   - Fix: Add a bottom fade as a scroll cue and shorten the content: put the note, distance and call type on one line per hand, or show one hand with "More".
   - Owner: tutorial (Coach.tsx) with table (`.tbl-coach`, table.css:127)

8. **MED: Coach shows card hands without their suit colours**
   - Where: `tutorial/390-dark-coach-why.png`
   - Problem: "8888 888 888 NEWS" is all white with only underlines, while the card shows the same notation in green, red and blue. A beginner cannot match it to the card. The colour variables come from `.cv-suits`, which the coach panel does not have.
   - Fix: Add the `cv-suits` class to the coach panel.
   - Owner: tutorial (Coach.tsx; variables in src/ui/cardview/CardView.css:5)

9. **MED: "Set each bot separately" sits under the controls it opens**
   - Where: `app/new-bots-each-390x844-light.jpg`
   - Problem: With the switch on, the per-bot Skill rows appear above it, so the switch jumps down the page away from the finger and the rows seem unrelated to it.
   - Fix: Put the switch above the skill choices.
   - Owner: app screens (NewGame.tsx:204-218)

10. **MED: Two Back arrows on one lesson screen**
   - Where: `tutorial/360-light-card.png`
   - Problem: The top-left arrow leaves the lesson and the identical arrow in the bubble goes back one step. The top-left one is also cream on cream here, almost invisible. (A later commit, 816cd18, changed that button's styling; I cannot confirm the colour from a picture.)
   - Fix: Use an X or "Lessons" for leaving, keep the arrow for the previous step, and retake the picture.
   - Owner: tutorial (LessonScreen.tsx) and app screens (.app-shellbar)

11. **MED: "Your turn" looks like a button but is not one**
   - Where: `tutorial/360-light-calling.png`, `tutorial/360-light-charleston-blind.png`, `tutorial/640x360-light-calling.png`
   - Problem: Bottom right of the bubble, bold green text stands exactly where "Next" is on other steps. A beginner will tap it and nothing will happen.
   - Fix: Make it a plain instruction such as "Tap the highlighted choice" in the normal text colour, with a small pointer icon.
   - Owner: tutorial (LessonScreen.tsx)

12. **MED: Blind-pass control is hard to understand**
   - Where: `charleston-blind-390x844.png`, `tutorial/360-light-charleston-blind.png`
   - Problem: Tray: "Pass on tiles from Ruth unseen  0 1 2 3" is hard to parse, and on small phones it shrinks to "Pass on unseen" at 12px. The house rule calls it "Blind pass" and the lesson "go blind"; the control uses neither.
   - Fix: Label it "Blind pass" with "Send on tiles from Ruth without looking" below; on short phones keep just "Blind pass".
   - Owner: table (Charleston.tsx:198, charleston.css:42)

13. **MED: Card editor in landscape shows only half the keys**
   - Where: `cards/05-hand-740x360-legible.png`
   - Problem: The N E W S row is cut through by the footer and the dragon and Erase keys are out of sight, while the left half below the hand is empty. The picture is older than the new footer, so check it again.
   - Fix: Make the keys shorter in landscape and move the X and points controls into the empty left column.
   - Owner: cards (cards.css:205-212)

14. **MED: Card name cut off to leave room for an unavailable Undo**
   - Where: `app/card-editor-360x640-light.jpg`, `cards/10-hand-built-360x640.png`
   - Problem: Header: "Practice Car…" and "Hand 1 · Conse…". In the first, a greyed-out "Undo" takes the space.
   - Fix: Make Undo an icon button, or hide it when there is nothing to undo.
   - Owner: cards (EditorScreen.tsx, HandEditor.tsx)

15. **LOW: "Self-picked ×2" is written on the losers**
   - Where: `net/10-results-guest.png`
   - Problem: Hana, You and Rose each show "Self-picked ×2" although Walt drew the tile. It reads as if they did.
   - Fix: "Walt drew it: pays ×2", or move the note to Walt's row.
   - Owner: table (outcome.ts:56)

16. **LOW: Printed winning hand does not match the tiles above it**
   - Where: `net/10-results-guest.png`
   - Problem: The tiles are North, West and South, but the line says "NNN EEE WWW FFF DD". The "any 3 winds" note explains it, yet at first sight the score looks wrong.
   - Fix: Print the hand as actually made (NNN WWW SSS FFF DD), or label the line "Card line".
   - Owner: table (Results.tsx)

17. **LOW: Stray dashes in side players' groups**
   - Where: `turn-360x640.png`, `turn-390x844.png`
   - Problem: Ruth's covered 3 Bams show as "3 –" because the top of the bamboo drawing peeks out beside the number. It looks like a misprint.
   - Fix: Hide the art on covered tiles, or show slightly less of each.
   - Owner: table (table.css:57)

18. **LOW: Folded groups use a cryptic badge**
   - Where: `endgame-360x640.png`
   - Problem: Badges such as "3 J" and "4 J" cover the lower part of each tile at both edges. New players will not know they mean three or four tiles with a joker.
   - Fix: Use "×3" and a small joker mark; explain in the enlarged view.
   - Owner: table (table.css:143)

19. **LOW: Lesson "Skip" is unclear and very prominent**
   - Where: `app/lessons-360x640-light.jpg`, `tutorial/390-dark-list.png`
   - Problem: Every row ends in a bold "Skip", which is the only visible action on the row. Tapping it marks the lesson done with a tick; nothing says so, or that the row itself opens the lesson.
   - Fix: Put a chevron there and offer "Mark as done" inside the lesson, or rename it "Mark done".
   - Owner: tutorial (LessonList.tsx:43-47)

20. **LOW: Sideways lesson bubble hides what was discarded**
   - Where: `tutorial/640x360-light-calling.png`
   - Problem: The bubble covers the right of the call prompt's heading, where the tile name and who discarded it are.
   - Fix: Put the bubble in the free space at the top, or make it narrower so the heading stays visible.
   - Owner: tutorial (Spotlight.tsx)

21. **LOW: Text editor counts one bad line but lists two**
   - Where: `cards/17-text-360x640.png`
   - Problem: "1 line not read" and "Save without 1 line", yet Line 5 and Line 80 are both listed. Line 80 is read but incomplete, which is not explained. There are no line numbers, and the entries do not look tappable though they jump to the line.
   - Fix: Group them: "Will be left out: line 5" and "Unfinished: line 80", styled as links.
   - Owner: cards (TextSheet.tsx)

22. **LOW: Suit keys do not say they are suits**
   - Where: `app/card-hand-360x640-light.jpg`
   - Problem: "1st 2nd 3rd" sit beside Bam, Crak and Dot with no heading. The chosen suit is an outlined green key, while the chosen size in the next row is solid white, so the two rows show "selected" differently.
   - Fix: Add a small "Suit" label (or "Suit 1") and use the same selected style in both rows.
   - Owner: cards (HandEditor.tsx, cards.css:152-156)

23. **LOW: The app has two names**
   - Where: `app/new-bots-each-360x640-light.jpg`, `cards/03-card-sheet-390x844-dark.png`
   - Problem: The card is credited to "American Mahjong app", but the app is called Fourth Seat. The long credit also wraps awkwardly beside "Manage cards".
   - Fix: Change the author to "Fourth Seat".
   - Owner: cards (data in src/card/practiceCard.ts:130)

24. **LOW: Different words for the same action**
   - Where: `app/online-ended-360x640-light.jpg`, `net/10-results-guest.png`
   - Problem: "Look at the table" and "See the table" do the same kind of thing; leaving a game is "Leave the table" in one place and "Leave" in the other.
   - Fix: Use "See the table" and "Leave the table" everywhere.
   - Owner: online (GuestOverlay.tsx:60-63) and table (Results.tsx:155)

25. **LOW: "Intermediate" fills its segment edge to edge**
   - Where: `app/new-bots-360x640-light.jpg`
   - Problem: At 360px the selected label almost touches both sides of the gold segment. A larger phone font would overflow it.
   - Fix: Let the segments size to their text, or use 13px at this width.
   - Owner: table (shared control, kit.css `.ui-seg`)

26. **LOW: Handoff tiles look half drawn**
   - Where: `handoff-390x844.png`
   - Problem: Top: the wood starts abruptly halfway down the five tiles, with a faint empty shadow box above it. It does not look like the rack elsewhere.
   - Fix: Use a proper rack strip with the brass lip and no shadow on the transparent half.
   - Owner: table (handoff.css:2)

27. **LOW: Error-page tiles are blank**
   - Where: `app/error-360x640-light.jpg`
   - Problem: The three tile backs are plain orange, while the empty Stats page shows patterned backs. It looks like the pictures failed to load.
   - Fix: Draw the back pattern here in plain CSS so it does not depend on loaded art.
   - Owner: app screens (ErrorBoundary.tsx)

28. **LOW: British spelling in an American game**
   - Where: `app/lessons-360x640-light.jpg`, `cards/18-help-390x844-dark.png`
   - Problem: "Recognise every tile", "the second colour".
   - Fix: Use "Recognize" and "color" in displayed text.
   - Owner: tutorial (lessons/basics.ts), cards (SyntaxHelp.tsx:34), app screens (Rules.tsx:94)

## Fix these 5 before friends see the app

1. Hosting warning next to Share (item 4): otherwise friends may be unable to join the first online game.
2. "Dead hand" cut off at the screen edge (item 1).
3. Messages covering the wall count during play (item 3).
4. Greyed-out main buttons, which are on nearly every screen (item 6).
5. Home settings button against the top edge (item 2): it is on the first screen everyone sees.
