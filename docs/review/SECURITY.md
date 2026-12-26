# Security review

Code reading only, on main at 93a0f50: nothing was built, run or timed, so every cost below is worked out from the code. PeerJS findings refer to the installed version, 1.5.5 (node_modules/peerjs/dist/bundler.mjs).

Counts: 0 HIGH, 6 MED, 11 LOW.

## 1. Links, files and stored data

### 1.1 MED: a short card link can hang the page (heading regex)
src/features/cards/cardText.ts:167, reached from src/features/cards/share.ts:115 and src/features/cards/ImportScreen.tsx:39.

Opening #/import/... decodes at once, with no tap. Text without an amj1z./amj1j. marker goes to parseCardText, which runs heading(line, false) on every line **before** the 700-character limit in parseHandLine (line 92). In /^==+\s*(.*?)\s*=*$/ several parts can match the same characters:
- A long line of "==", text and a long run of spaces takes quadratic time (lines may be 200,000 characters).
- With the line separator U+2028 inside the line the match also fails: the splitter on line 184 does not split there, and "." does not match it. The regex then retries every split of the leading "=" and spaces, which is at least cubic. A few thousand characters should be enough to hang a phone.

Fix, both parts:
- In parseCardText, right after trimming, report and skip any line over MAX_LINE_CHARS. Also split lines at U+2028 and U+2029.
- Replace the "==" alternative with code: if the line starts with "==", strip leading and trailing "=" with two index loops, then trim. The length limit alone still leaves up to 285 slow lines in 200,000 characters.

### 1.2 MED: a card link with a long run of spaces hangs the page
src/features/cards/share.ts:77.

code.replace(/\s+(?=[\w-])/g, '') is quadratic when a run of spaces is followed by something else. Example: "amj1z.A", many %20, then "!". The first decode fails, the text contains a space, so line 117 tries again with wrapped = true and reaches this regex. Up to 400,000 characters are allowed, which is about 10^11 steps.

Fix: split on /\s+/ (linear) and join the parts, putting a space back only before a part that does not start with [\w-]. Also refuse links and codes with more than, say, 2,000 whitespace characters.

### 1.3 LOW: the two limits on card complexity disagree, and the lower one is still generous
src/features/cards/validation.ts:31 (500,000) and src/card/validate.ts:191 (100,000).

- A card between the limits can be saved but never played, and listCards checks it again at every app start.
- A card just under 100,000 versions is accepted, and "Use in new games" is on by default for anyone still using a bundled card (ImportScreen.tsx:27). The comment in validate.ts reports seconds per bot move at 380,000 on a laptop, so moves at 100,000 may still be slow on a phone.

Fix: export one limit from src/card and use it in both places. Time bot moves on a phone before choosing it; the practice card needs about 2,000.

## 2. Online play

### 2.1 MED: a guest can stall the game for ever, and the host cannot remove them
src/net/hostRoom.ts:404-409, 456, 646 and 193.

The three-minute idle takeover restarts on *any* action or holdTimer message, before checking that it did anything. A modified client that sends holdTimer or a refused action every two minutes, or reconnects, never has to move. remove() does nothing once a session exists, so the host can only end the game for everyone.

Fix:
- Call stirred() only when the guest's action was accepted (attempt.published in remoteController.ts:73), or when holdTimer really held the window. Do not restart the wait on rejoin.
- Let the host remove a guest during a game: add the token to removed, cut the connection, and call cover(guest) so that a bot plays the chair.

### 2.2 MED: a guest can fill the host's memory below the app's limits
src/net/peer.ts:139-153; PeerJS bundler.mjs:1313-1350.

The 8,000-character limit, the message budget and the strike count all run on PeerJS's data event. In PeerJS's default binary mode, chunked messages are first collected in _chunkedData, and data fires only when the last chunk arrives. A guest can send chunks of messages that never finish: nothing is counted and nothing is freed. A stranger is cut after about 10 seconds, but a guest in a chair who also sends pings can continue indefinitely.

Fix: in the host's link.on('open'), add a message listener to link.dataChannel that counts bytes per connection. Close the link above about 64 KB in one second. Guests only send messages of a few hundred bytes. Also close links whose link.serialization is not 'binary', so that there is one path to protect.

### 2.3 MED: a modified host can crash a guest's app and fill its storage
src/net/protocol.ts:215-235; src/app/game.ts:73-88; src/ui/table/Seats.tsx:28.

parseUpdate checks only the outer shape, although its comment says a garbled update cannot crash the table:
- table.seats[n].rackCount goes straight into Array.from({ length }). A value such as 100,000,000 can exhaust the tab's memory, which the error boundary cannot catch.
- A missing phase, seat or exposure makes rendering throw. The error boundary catches that, but the guest loses the table.
- players[].name skips cleanName (only lobby names get it), so it can be an object, very long, or contain text-direction characters.
- history has no length limit. Each entry makes trackStats read, parse and write all stats synchronously. Long host-chosen names are kept in the guest's stats, so they can use up localStorage and make later saves of cards and games fail.

Fix: build the snapshot field by field, as parseLobby does. Reuse the checks in src/session/gameCheck.ts for phases, exposures and events; limit rackCount to 0-14, tiles to 0-159 and history to a few hundred checked records; pass names through cleanName. In src/shared/stats.ts, also cut names and labels to a fixed length before storing.

### 2.4 MED: a modified host can freeze a guest with a card of impossible hands
src/card/validate.ts:115, 134-137, 255-265; called from src/net/protocol.ts:234.

The 100,000-version limit is applied after each hand is checked, and only to hands that pass. whyInfeasible tries every version of a hand that cannot be built. One hand with every placeholder has 62,208 versions, and three pairs of Soap make it impossible within the 14-group limit. 200 such hands are about 12.4 million versions, none counted, on the guest's main thread. Imported cards are protected by isTooComplex; cards from a host are not.

Fix: in checkHand, after the groups are known to be well formed and before whyInfeasible, add rawVariants(shape) to a total for the whole card and stop with the existing "too many hands" message when it passes the limit.

### 2.5 LOW: unopened connections to the host are not limited
src/net/peer.ts:139-149; src/net/hostRoom.ts:310.

MAX_CONNECTIONS counts only links that reached open. PeerJS sets up a WebRTC connection for every data offer sent to the room's ID, so someone with the room code can pile them up. Repeated connections can also push out a real player who has not said hello yet.

Fix: in peer.on('connection'), keep a set of links that are not open yet. Close new ones above 10, and close any that has not opened within 15 seconds. Close media calls at once (peer.on('call', call => call.close())).

### 2.6 LOW: a removed guest can come straight back
src/net/hostRoom.ts:195 and 428.

Removal bans only the token, which the guest's own device chooses. A new token (or cleared site data) gets a chair again.

Fix: add a "Lock room" switch in the lobby that refuses tokens not already seated. Turning it on when someone is removed would be a sensible default.

### 2.7 LOW: the rejoin token goes to whoever holds the room's ID
src/net/guestRoom.ts:156, 191-204; src/net/identity.ts:44.

If the host loses the matchmaking service, its PeerJS ID can become free. Someone who knows the room code could claim it, and a reconnecting guest would send them its token. If the real host later gets the ID back, that token takes over the guest's chair and shows their rack. This needs the code and good timing.

Fix: never send the token on rejoin. The host sends a random challenge, and the guest answers with HMAC-SHA-256(token, challenge) through crypto.subtle, plus a public seat ID. Bump PROTOCOL_VERSION.

### 2.8 LOW: tile numbers tell identical tiles apart
src/engine/view.ts:26, 57-63.

Guests receive physical tile IDs (0-159). A modified client can note the IDs it passed in the Charleston and recognise those exact tiles when they are discarded or exposed. It then knows which copy was passed, which nobody can see with real tiles. No hidden rack or wall tile is sent.

Fix, if it matters for friendly games: give each guest its own shuffled numbering among tiles of the same kind, and translate at the host in both directions. Otherwise, record it as accepted.

## 3. Service worker and updates

### 3.1 LOW: a failed update is silent, and one build change would block updates for good
src/app/pwa/sw.template.js:21-24; src/app/pwa/register.ts:79.

Install fails unless the page contains src or href values starting with "./assets/". If base in vite.config.ts or the asset folder changes, nothing matches, every install fails, and existing players stay on the old version with no message.

Fix: in scripts/sw-plugin.mjs, run the same regex on the built index.html and fail the build if it finds nothing or a file that is not in the list. In Settings, show the version and a "Check for updates" button that reports failure.

### 3.2 LOW: icons and the manifest can stay old until the next release
src/app/pwa/sw.template.js:26-27.

Files from public/ have no hash in their names. cache: 'reload' skips the browser's cache but not the CDN's. An old copy fetched just after a deploy is then kept under the new version.

Fix: fetch these files with ?v=VERSION and store each under its plain URL with cache.put.

### 3.3 LOW: renaming the repository or moving to another address strands installed players
src/app/pwa/register.ts:64.

Browsers refuse a redirected service worker script, and a missing one only makes the update fail. Installed apps would keep running the old cached version. A new domain also starts with empty storage, so cards and stats do not follow.

Fix: choose the final address before sharing the app, and say so in README's deploy section. If it must move later, first publish a release at the old address that tells players to export their cards, then keep that address online.

### 3.4 LOW: other GitHub Pages sites of the same account share this app's storage
src/shared/storage.ts:3-17.

All of an account's project sites under one github.io address share one origin. Scripts on any of them can read and change this app's cards, saved game and online tokens. Cache names already carry the scope; storage keys do not, so two copies of the app also overwrite each other.

Fix: do not host untrusted code on the same account, or use a separate domain. Adding the path to the keys prevents accidents between copies (migrate the existing keys), but not deliberate access.

## 4. Network endpoints

Taken from the source and PeerJS 1.5.5. The app itself has no analytics, remote fonts or remote images.

| Endpoint | When | Why |
|---|---|---|
| The app's own address (GitHub Pages) | Loading, installing and updating | Page, scripts, art, sw.js |
| https://0.peerjs.com (443) | Joining a room, including each reconnect | Gets a random ID for the guest |
| wss://0.peerjs.com (443) | Hosting or joining | Matchmaking: exchanges connection details |
| stun:stun.l.google.com:19302 | Hosting or joining | Finds the device's public address |
| turn:eu-0.turn.peerjs.com:3478, turn:us-0.turn.peerjs.com:3478 | Hosting or joining | Relays traffic when no direct link works |
| The other players' devices | Online play | Encrypted game messages between host and guest |

All of these except the first are used only for online play.

### 4.1 LOW: no Content-Security-Policy
index.html:3-19.

No script injection was found, but nothing would limit one, or a compromised dependency.

Fix: have the build add this meta tag at the start of the head, right after the charset (build only, because the dev server needs more), then test online play and every screen:

    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://0.peerjs.com wss://0.peerjs.com; object-src 'none'; base-uri 'none'; form-action 'self'">

It does not cover STUN, TURN or WebRTC.

### 4.2 LOW: the app does not tell players that others may see their network address
src/net/ui/Lobby.tsx:283-286.

README.md:122 explains this, but players are unlikely to read it. The lobby text says only that phones connect directly, "introduced by a free public service".

Fix: add to that list: "The matchmaking service, Google and the other players' devices may see your network (IP) address."
