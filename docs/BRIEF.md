# American Mahjong — Product Brief (source of truth for product decisions)

Owner: Kyle. Lead ("CEO"): the lead Claude session. Everyone else is an employee session.
The owner is AWAY. Never wait for the owner. If something is ambiguous, pick the sensible option, note it in your final report, and keep going.

## What we are building
A mobile-first **American Mahjong** (NMJL-style) browser game, deployed as a static site on **GitHub Pages**, shared with friends by link. Must feel like a polished native app on a phone.

### Features (all required unless marked stretch)
1. **Play vs bots** — 1 human + 3 bots. Bot **difficulty** (Beginner / Intermediate / Expert) and **speed** (Slow / Normal / Fast / Instant) selectable per game.
2. **Pass-and-play** — 2–4 humans sharing one phone, bots fill empty seats. Privacy hand-off screen between humans; racks never visible to the wrong player.
3. **Tutorial mode** — interactive lessons (tiles, reading the card, Charleston, drawing/discarding, calling, jokers & joker exchange, winning/scoring) plus an optional in-game **Coach** (hints: which hands you are closest to, suggested passes/discards, why).
4. **Add your own card** — a tap-to-build hand editor; cards stored locally; **share a card via link/code** (compressed in URL hash) and import; multiple cards in a library; pick the card per game.
5. **Bundled original practice card** — the official NMJL card is copyrighted and MUST NOT be reproduced. We ship an ORIGINAL card in the familiar style/categories (2468, Any Like Numbers, Quints, Consecutive Run, 13579, Winds–Dragons, 369, Singles & Pairs, an "addition"/year-style category is fine if original). ~45–55 hands, each with value and X (exposed) / C (concealed).
6. **Installable + offline** (PWA). Bots/pass-and-play/tutorial work offline.
7. **Online multiplayer (stretch, attempted last)** — peer-to-peer with room codes via the free public PeerJS signalling service; host-authoritative; no accounts. The architecture MUST make this pluggable from day one (see Architecture principles). Cut if it threatens the core game.

### Rules scope — full standard American Mahjong
- 152 tiles: 3 suits (Bams, Craks, Dots) 1–9 ×4; Winds N/E/W/S ×4; Dragons Red/Green/White(Soap) ×4; 8 Flowers; 8 Jokers.
- Deal: East 14, others 13. **Charleston**: first (Right, Across, Left) mandatory; second (Left, Across, Right) optional — any one player may stop it; **blind pass** allowed on the last pass of each Charleston (first Left, last Right); **courtesy pass** 0–3 across after. Jokers may never be passed.
- Play: East discards first. Draw, optional joker exchange(s), discard. Any player may **call** the most recent discard for an exposure (pung/kong/quint/sextet — never for a single or pair unless it completes Mahjong) or for **Mahjong**. Mahjong beats exposure; ties go to the player next in turn order from the discarder. Discarded jokers are dead (cannot be called). Play continues from the caller.
- **Jokers**: only in groups of 3+ identical tiles; never in singles/pairs. **Joker exchange**: on your turn (after drawing/calling), swap the real tile for a joker in ANY exposure (yours or an opponent's).
- **Concealed (C)** hands: no calls except the final tile for Mahjong. **Dead hands** (impossible exposures / wrong tile count / false Mahjong). **Wall game** when the wall runs out.
- **Scoring**: hand's card value; discarder pays double, others single; self-drawn: all pay double; jokerless hand doubles again (except Singles & Pairs). Running tally across games in a session.
- House-rule toggles (nice to have, default off): hot wall, no second Charleston, blanks. Keep the engine options-driven.

### Look & feel
- **Portrait-first** phone layout (one-handed, rack along the bottom); also works in landscape and on desktop.
- **Classic & tactile**: ivory tiles with traditional suit artwork (original SVG art), green felt table, tasteful motion and sound/haptics (toggleable). **Dark mode**. Large-tile / high-legibility option; suits distinguishable without colour.
- 60fps-feeling interactions: tap to select, tap/drag to reorder rack, auto-sort, clear call prompts with a timer.

## Tech decisions (fixed)
- **Vite + React + TypeScript (strict)**, Vitest for tests. Plain CSS with CSS variables (no Tailwind, no UI kit). Minimal dependencies — justify every dependency.
- Static output in `dist/`, **relative base** (`base: './'`) and **hash-based routing** so it works under any GitHub Pages sub-path. PWA via vite-plugin-pwa (or hand-rolled SW).
- Persistence: localStorage (settings, card library, stats, resumable game).
- Node 26 / npm 11 on Windows 11. Shell tools run through Git Bash.

## Architecture principles (fixed)
- `src/engine` is a **pure, deterministic, UI-free** rules engine: seeded RNG, serialisable `GameState`, `applyAction(state, action) -> state` (or result with error), `legalActions(state, seat)`, and `viewFor(state, seat)` that returns a **redacted per-seat view** (no hidden info leaks).
- **Bots, pass-and-play humans, and remote humans are all "seat controllers"** that receive a seat view and return actions. Bots only ever see `viewFor` output — no cheating. This is what makes online multiplayer pluggable: the host runs the engine and ships views; clients ship actions.
- `src/card` owns the **card schema** (plain JSON, same schema for bundled and user-made cards), the **hand matcher** (does this 14-tile hand + exposures win? which hand?), and the **analyzer** (for each card hand: tiles away, which tiles needed, joker usage, still possible given exposures/dead tiles) used by bots, coach, and dead-hand detection.
- UI talks to the engine only through a small game-session/controller layer. No rules logic in React components.
- Every module has unit tests; the engine has a headless **bot-vs-bot soak test** (thousands of seeded games must finish with no illegal states).
