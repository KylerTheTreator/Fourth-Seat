# UI kit, tiles and table

Import from `../ui` (or `../../ui`). The look: green felt, a lacquered wooden rack, ivory tiles on a butterscotch base. Buttons are cut from the same stock as the tiles. **A brass outline always means "you can act on this"**, so do not use it as decoration. Why it looks this way: `design/DESIGN_NOTES.md`.

## Tokens (`theme/tokens.css`)

Import `src/ui/theme.css` once (main.tsx does). Never write a raw colour, radius or duration.

| Group | Variables |
|---|---|
| Paper surfaces | `--surface` `--surface-2` `--surface-3` `--line` `--text` `--text-2`, the card: `--paper` `--paper-red` `--paper-green` `--paper-blue` |
| Felt | class `ui-felt` paints it; text on it: `--on-felt` `--on-felt-2`; sunken areas: `--felt-well` `--felt-line` |
| Actions, states | `--brass` / `--on-brass` (main action), `--mahjong` / `--on-mahjong`, `--ok` `--warn` `--danger` `--focus` |
| Type | `--font-ui` for reading, `--font-display` for names and big moments only (never bold); `--text-xs` (12 px, the floor) to `--text-3xl` |
| Space, shape | `--s-1` to `--s-10` (4 px steps), `--r-sm` to `--r-xl`, `--touch` (44 px, minimum target), `--safe-t/r/b/l` |
| Motion | `--t-tap` `--t-quick` `--t-move` `--t-sheet`, `--ease-out` `--ease-drop`; they collapse to 1 ms when motion is off |
| Layers | `--z-felt` to `--z-privacy` |

Older names still work: `--bg` `--accent` `--tap` `--font`. Attributes on `<html>`: `data-theme="light|dark"`, `data-legible="on"`, `data-anim="off"`; `data-labels="off"` on any container hides the corner marks.

## Tile

```tsx
<Tile kind="3B" />                              // span, spoken as "3 Bam"
<Tile kind={kindOf(id)} id={id} onClick={…} />  // button; id picks the flower drawing and sets data-tile-id
<Tile kind={null} />                            // face down
```

`size`: xs 22, sm 30, md 45 (default), lg 60 px. A container that sets `--tw` decides the width instead; use that for rows that must fit. States: `selected` (lifted), `highlighted` (brass outline), `dimmed`, `fresh` (dot: just drawn), `flat` (thin edge, for small tiles). `hint` adds words for screen readers. The art goes into the page by itself.

## Kit

| Component | Notes |
|---|---|
| `Button` | `variant`: `primary` (one per screen), `plain`, `mahjong` (Mahjong and irreversible confirms), `quiet` (on felt); `icon`, `block` |
| `IconButton` | round, 44 px; `label` is required; `badge` for a count |
| `Sheet` | `open`, `onClose`, `title`, `subtitle`, `footer`, `tall`; `variant="dialog"` for a small centred one. Native `<dialog>`: focus and Escape are handled |
| `ConfirmDialog` | a question with two answers; label the buttons with verbs ("Delete", "Keep it") |
| `toast(message, { tone })` + `<Toaster />` | one Toaster per screen; the table has its own |
| `SegmentedControl` | 2 to 5 short choices; `Toggle`: a settings row with a switch |
| `ListRow` | menu or list line, with `icon`, `hint`, `trailing`, `onClick`, `danger` |
| `ScreenHeader` | title bar with back button and `actions`; includes the top safe area |
| `Avatar` | `name`, `chair` (player index, picks the colour), `wind` |
| `Icon` | names in `kit/Icon.tsx`; decorative, so always add text or a label |
| `playSound(name)`, `vibrate(ms)` | sound files rendered by `design/sounds`; both obey the settings |

## TableScreen

`<TableScreen client onExit renderCoach? onSelectionChange? />` covers every mode. While the player sees their rack, the card hangs over the table and ends above their own tiles (`table/CardSheet.tsx`, `cardpanel.css`); elsewhere it is a sheet. In the main phase the handle at its edge resizes it (`cardSlide.ts`; sizes and what is remembered: `cardSize.ts`), and the discards fill the room it leaves: under it, or beside it on a phone held sideways. It keeps each player's pinned hands (`cardview/pins.ts`) and reads the hint switches from `hintsContract.ts`; without a provider it offers no hints. It draws from the snapshot, offers only what `view.legal` allows, and knows no rules. Pass and Call are always in the action bar and look and work the same for every waiting discard: what can be made with it shows only after Call. Elements carry `data-tile-id` and `data-anchor` (`rack`, `discard`, `call`, `seat-0`, …) for the tutorial and browser tests. Code: `table/`; the pure parts (`rackOrder`, `poolFit`, `legal`, `describe`, `outcome`) have tests.

## Gallery

`npm run dev`, then `/design/gallery.html`: every table state from fixtures, the kit, and live games. Options are listed in `dev/gallery.tsx`; screenshots: `design/shots.mjs`.
