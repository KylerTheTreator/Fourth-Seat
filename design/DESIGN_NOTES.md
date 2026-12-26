# Fourth Seat: design notes

**Name.** "We need a fourth" is what every mahjong group says. Here bots or friends take the seat. The mark is four tiles round a table with the fourth in red.

**Look.** Felt table, lacquered wooden rack with a brass lip, ivory tiles on a butterscotch base like vintage Bakelite sets. Buttons and menu slabs are cut like the tiles: a face, a lip, a press. Yeseva One (OFL, 17 KB, bundled for offline) is only for names and big moments. Everything read at speed is the system font.

## Fitting 14 tiles on a 360px phone

**Decision: a two-tier rack, 7 slots per tier, always 14 slots.**

| Option | Tile at 360px | Verdict |
|---|---|---|
| One row | 24px | Below the 44px touch minimum, art unreadable |
| One row, overlapped | 24px exposed | Same target, and hides the art |
| Scrolling row | any | You can never see your whole hand, which is the game |
| **Two tiers** | **45 x 60px** (49 x 66 at 390px) | Real touch targets, whole hand visible |

- Slots may stay empty, so players can leave gaps between groups as on a real rack. Sort closes the gaps.
- At 7 concealed tiles or fewer the rack drops to one tier and the felt gets the space.
- Landscape shows the same slots as one row of 14.

## Table

- **Everything faces you.** Side players' exposures are upright and cascaded, not rotated 90 degrees. Buried tiles still show their index strip.
- **Latest discard** sits alone, large, with the player's name. It joins the grid when the next tile lands.
- **Discard grid** steps down 28, 25, 21px (`is-busy` above 45 tiles, `is-full` above 70). Short phones also overlap the rows.
- **Crowded players** (`is-crowded`, 3+ exposures) shrink. On short screens each side exposure folds to one tile with its size, plus J if it holds a joker. Tapping any player's exposures should open them enlarged; that view is also the joker-swap target, because table tiles are under 44px.
- `table-endgame.html` is the stress test: 70 discards and 3 or 4 exposures each.
- **My exposures** sit beside the status line; from the second one they take their own row (`is-stacked`).

## Interaction

- Tap lifts a tile, tap another to change. Discard, a second tap on the lifted tile, or dragging it onto the felt all discard. Dragging along the rack rearranges.
- A brass dot marks the tile just drawn. A brass outline always means "you can act on this".
- **Call prompt** sits above the rack and never covers it. Pass, Call and Mahjong replace the action bar, so they are under the thumb. Hide Mahjong when it is not legal. Tiles the call would use are outlined.
- **Charleston.** Chosen tiles move into a tray and leave a dashed gap; the arrow shows who receives them. Jokers are dimmed because they cannot be passed. The step strip is the seven passes.
- **Card.** The open hand lays out all 14 tiles with missing ones faded. Impossible hands are struck through, not hidden, so the card keeps its shape.

## Accessibility

- Every face has a corner index. Suits differ by letter (B, C, D) and by shape, so colour is never needed.
- `data-legible="on"` nearly doubles the index, shrinks the art and uses white faces with darker ink.
- Themes: `data-theme="light"` or `"dark"` on `<html>`. For "auto", resolve the system setting in JS and set one of the two.
- Reduced motion collapses all durations through the tokens. Text is 12px or larger.

## Reuse in React

- `tokens.css` and `tile.css` are final. `mockups/css/*.css` is split by screen and written to move into `src/ui`; skip `device.css` (fake status bar).
- Inline `sprite.svg` once and draw tiles with `<use>`.
- Mockups: open the HTML files directly. Add `?dark` or `?legible`. Rebuild with `node design/mockups/build.mjs`.
- Card hands shown are placeholders, not the bundled card.
