# Session team (owner of src/session)

Fourth Seat is an American Mahjong browser app (docs/BRIEF.md). You build the layer between the pure rules engine and the screens.
Read first: docs/TEAM.md, docs/ARCHITECTURE.md (the Session section and the TableClient contract), docs/RULES.md (timing and call-window rules),
src/session/types.ts, src/engine/types.ts, src/bots/types.ts, src/shared.

State of main: src/card is real. src/engine and src/bots are still stubs on main (their teams are working; "engine v1" lands soon).
Code against the contracts now, with a small scripted fake engine for unit tests where needed. When the CEO tells you engine and bots are
merged: `git merge main`, switch to the real ones, and add the integration tests below.

## Deliverables
- GameSession: owns the engine state, applies actions from SeatControllers, drives call-window timers (the engine has no clock; the session
  applies closeCallWindow on timeout), bot pacing by speed setting (instant / fast / normal / relaxed, plus a little jitter so bots feel human), pause/resume.
- SeatControllers: human (local), bot (wraps src/bots, never blocks the UI thread for long; yield between bot decisions), remote (interface only, the Multiplayer team implements the transport side).
- TableClient implementations for: solo vs bots; pass-and-play (private / handoff / public screens exactly as the contract says, so no player sees another's rack); and a client fed by redacted events for remote guests (per the contract).
- Save and resume an unfinished game (storage key amj.game.v1 through src/shared storage), safe against corrupt or outdated saves (versioned; discard on mismatch).
- Match flow: next game with dealer rotation, running money totals per player, stats written to amj.stats.v1 in the shape src/shared defines.
- Tests (vitest, fake timers): timers, pacing, handoff privacy (a snapshot for the handoff/public screens never contains a rack), save/resume round trip.
  After the engine + bots merge: full games of 4 bots through GameSession at instant speed with no hangs; a pass-and-play game with scripted humans.

## Milestones (message the CEO)
- "session v1 committed": the above against contracts, tests green.
- "session v2 committed": integrated with the real engine and bots, integration tests green.

If a contract is wrong or missing something, do not edit another team's files: message the CEO with the exact change you propose and work around it locally.
Report in the format in docs/TEAM.md. Only touch src/session. Commit often. 8 GB laptop: run vitest only on your folder (`npx vitest run src/session`), one heavy command at a time.
