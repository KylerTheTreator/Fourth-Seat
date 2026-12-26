# Open items

Status of the review findings, checked by reading the code on `main` at 6db35cb (26 Dec 2026). Nothing was built, run or opened in a browser.
"Fixed" means the fix is in the code, not that it was seen working.

**Total: 108 items checked. 103 fixed, 4 still open, 1 cannot tell. No HIGH item is open in the code.**
The one HIGH that still needs you is the email address in the Git history (first item in the next list).

## Summary

"Items" = HIGH and MED. The last column counts LOW items seen to be open in a quick check, out of all LOW items in that file.

| Source | Items | Fixed | Open | Cannot tell | Where the fixes are | LOW open |
|---|---|---|---|---|---|---|
| REVIEW_FINDINGS (1 High, 1 unrated) | 2 | 2 | 0 | 0 | src/ui/TableScreen.tsx, src/net/hostRoom.ts | 0 of 4 |
| RULES_AUDIT (unrated) | 6 | 6 | 0 | 0 | src/engine, src/session/gameCheck.ts, src/features/cards/validation.ts, src/ui/table/useCall.ts | none listed |
| COPY | 12 | 12 | 0 | 0 | src/ui/table, src/features, src/engine, src/net/peer.ts | 0 of 19 |
| MOBILE | 9 | 9 | 0 | 0 | src/app/pwa, src/ui/feedback.ts, src/ui/table/Rack.tsx, src/features/cards | 0 of 10 |
| CONTENT | 10 | 10 | 0 | 0 | src/features/tutorial, src/app/screens/Rules.tsx, src/ui/table/Sheets.tsx | 1 of 21 |
| README_DEPLOY | 7 | 7 | 0 | 0 | README.md, public/licenses.txt, public/display-OFL.txt | 0 of 3 |
| BOTS | 10 | 10 | 0 | 0 | src/bots (3803c52), temper from src/session (27b0f18) | 0 of 6 |
| UI_TABLE | 8 | 7 | 0 | 1 | src/ui (mostly 626c55c and 1b4d91c) | 0 of 11 |
| TUTORIAL_UX | 12 | 12 | 0 | 0 | src/features/tutorial, src/shared/settings.ts, src/app/screens/TableRoute.tsx | 1 of 10 |
| PERF | 12 | 11 | 1 | 0 | src/ui, src/session, src/card/compile.ts, src/app/components/lazy.tsx | 0 of 4 |
| VISUAL | 14 | 14 | 0 | 0 | aab9692, 9940789, 1ee2c10 | 2 of 14 |
| SECURITY | 6 | 3 | 3 | 0 | 4b955ff | 9 of 11 |
| **Total** | **108** | **103** | **4** | **1** | | |

- **Partly fixed, counted as open:** SECURITY 2.1 and 2.3, PERF 2. SECURITY 2.2 is untouched.
- **Cannot tell:** UI_TABLE 8, long discard piles on small phones. The pile now scrolls when it is too tall (src/ui/table/poolFit.ts:32), but only a browser shows whether it is readable.
- Security items repeated in REVIEW_FINDINGS batch 5 are counted once, under SECURITY.

## In progress on other branches (not checked)

- **CARDS_CONTENT:** 0 HIGH, 14 MED: 1, 2, 3, 5 (originality), 6, 7, 8 (values), 11 to 15 (clarity), 18, 19 (balance).
- **FRESH_EYES:** 0 HIGH, 5 MED: 1 (discard pile), 2, 3, 4 (sideways table, call prompt, Charleston), 5 (pass-and-play call time). For 5, a 15-second minimum is already on main (e5e5f1e).
- FRESH_EYES tested 397eb4f, which is older than the last table update (bc8af78). Findings 1 to 4 need a retest on current main.

## Still open, worth doing next

1. **Email address in the Git history** (README_DEPLOY 1, README.md:15). The warning is written, but all commits still carry your personal address. No remote is set up in this folder yet. Fix: replace it with your GitHub noreply address before the first publish, once the other branches are merged.
2. **MED: host cannot remove a guest during a game** (SECURITY 2.1, src/net/hostRoom.ts:206). Fix: let `remove()` work after the start, hand the chair to a bot, and add a button at the table.
3. **MED: a modified host can still send a guest to the error screen** (SECURITY 2.3, src/net/protocol.ts:235). Fix: check events, legal moves and phase details field by field, as `parseLobby` does.
4. **MED: a guest can fill the host's memory with unfinished messages** (SECURITY 2.2, src/net/peer.ts:139). Fix: count bytes per connection and close the link above about 64 KB a second.
5. **MED: silent bot passes still redraw the table** (PERF 2, second half, src/session/localSession.ts:651). Tiles that did not change are now skipped, so the cost is smaller. Fix: do not publish a bot's pass that changes nothing on screen.
6. **LOW: a removed guest can come straight back** (SECURITY 2.6, src/net/hostRoom.ts:441). Fix: a "Lock room" switch, on by default after a removal. Goes well with item 2.
7. **LOW: no Content-Security-Policy** (SECURITY 4.1, index.html:4). Fix: add the meta tag from SECURITY.md at build time, then test every screen and online play.
8. **LOW: players are not told that others may see their network address** (SECURITY 4.2, src/net/ui/Lobby.tsx:284). Fix: add one sentence to that text.
9. **LOW: a change of asset folder would silently block updates** (SECURITY 3.1, scripts/sw-plugin.mjs:28). Not a risk in the current build. Fix: fail the build if the page has no matching asset links.
10. **LOW: connections that never open are not limited** (SECURITY 2.5, src/net/peer.ts:139). Fix: allow 10 at a time and close them after 15 seconds.
11. **LOW: the printed winning hand can differ from the tiles above it** (VISUAL 16, src/ui/table/Results.tsx:90). Fix: print the hand as made, or label it "Card line".
12. **LOW: "Look at the table" / "See the table"** (VISUAL 24, src/net/ui/GuestOverlay.tsx:63). Fix: use "See the table".

The other open LOW items can wait: SECURITY 2.7, 2.8, 3.2 and 3.4, TUTORIAL_UX 22 (only one lesson place is remembered), and CONTENT 31 (help examples that look like League lines, src/features/cards/SyntaxHelp.tsx:36 and 47).

**Before release:** run the full test suite, the build and both browser walkthroughs (`npm run e2e` and src/net/testing/e2e.mjs) once on the final `main`. The sessions reported only partial runs after their last merges, and the online walkthrough was not rerun after the last lobby text change.

## Needs a real phone to confirm

**iPhone (Safari and Home Screen app)**
- Sound starts after the first tap, and comes back after a call or screen lock (MOBILE 4, src/ui/feedback.ts).
- Installing from Safari, opening offline, and the shared-card notice in Safari (MOBILE 2).
- "Save as a file" really saves the card from the Home Screen app (MOBILE 9, src/features/cards/parts.tsx:124).
- Whether Safari keeps cards after a week without a visit (MOBILE 3). The app asks for permanent storage, but Safari may ignore that.
- Dragging the leftmost tile does not trigger the "back" swipe (MOBILE 14, src/ui/table/Rack.tsx:107).

**Android (Chrome and installed app)**
- Installing the app; pulling down on the table does not reload the page (MOBILE 1).
- The back gesture with a sheet open, and dragging tiles near the screen edge.
- The keyboard does not cover Save or Next in the card editor (MOBILE 15).

**Both**
- Dragging and double taps feel right; no tile stays stuck on screen (MOBILE 7, UI_TABLE 1 to 6).
- A late game on a small phone: discards readable, animation smooth (UI_TABLE 8, PERF; no speed was measured on a phone).
- The table held sideways, once the FRESH_EYES fixes are in.
- After a second deploy, "Update" loads the new version without a blank page (MOBILE 6).

**Online, with two phones on different networks**
- Joining by link and by code: one phone on Wi-Fi, one on mobile data.
- The host switches to a messaging app to send the link, then comes back.
- A guest locks the phone and returns: a bot covers the chair, then the guest gets it back.
- The host's screen stays on during a game (MOBILE 16).
- The error text when a network blocks the connection.
