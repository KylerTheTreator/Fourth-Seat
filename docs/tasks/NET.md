# Multiplayer team (owner of src/net)

Fourth Seat is an American Mahjong browser app (docs/BRIEF.md), hosted on GitHub Pages (static only). You build online play with friends:
peer-to-peer, room codes, no accounts, no server of ours. It is a stretch feature: it must never break solo play, and all of it loads lazily.
Read first: docs/TEAM.md, docs/ARCHITECTURE.md (Multiplayer section), src/net/* stubs and types, src/session/types.ts (remote SeatController,
TableClient, redacted events), src/engine/types.ts (redactEvent, viewFor), src/app (how the shell mounts you).

State of main: card, engine, app shell are real. `src/session` is still stubs (Session team is working; the CEO tells you when to `git merge main`).

## Deliverables
- **Transport** interface implementation over PeerJS (public PeerJS cloud for signalling; you may add the `peerjs` dependency to package.json,
  nothing else). Plus an in-memory loopback Transport for tests.
- **Host-authoritative protocol**: the host's browser runs the GameSession; guests send intents and receive only their own redacted view/events
  (a guest must never receive another player's rack: test this). Versioned messages, validation of everything a guest sends, sequence numbers, resync on gap.
- **Lobby**: create room (short human code, e.g. 5 letters, shareable link `#/join/CODE`, Web Share / copy), join by code or link, names, seat picking,
  empty seats filled by bots at a chosen difficulty, host starts. Export `LobbyScreen({ room?, onPlay(client) })` (the App shell expects exactly this)
  where `client` is a TableClient for the real TableScreen.
- **Resilience**: guest drop -> seat shows "reconnecting", a bot covers after a timeout, the guest can rejoin the same seat (token in amj.net.v1);
  host drop -> guests get a clear "host left" screen. Phone screen lock / tab backgrounding handled as a drop + rejoin. Clear errors when the
  signalling service or the network blocks the connection (some networks need TURN: say so honestly in the UI).
- **Tests** (vitest, loopback transport): 1 host + 3 guests play a full game to the end once the real session exists; privacy test; rejoin test;
  bad/malicious guest messages are rejected.

## Milestones (message the CEO)
- "net v1 committed": protocol + loopback tests + PeerJS transport + lobby against contracts.
- "net v2 committed": integrated with the real session; full-game loopback test green.

Browser rule (8 GB laptop): do NOT open a browser until the CEO says the browser slot is free (then one short two-tab check against
`npm run preview`). Run vitest only on your folder (`npx vitest run --pool=forks --maxWorkers=1 src/net`). Only touch src/net (+ the one
package.json dependency). If a contract is missing something, message the CEO with the exact change you propose. Report per docs/TEAM.md. Commit often.
