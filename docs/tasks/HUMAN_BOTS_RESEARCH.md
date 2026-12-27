# Research: human-like bots (owner request, 2026-12-27)

Owner's words: "the main complaint with mahjong apps in general is that the bots play unrealistically. They make dumb blunders and then
do a galaxy brain move that no human would see, and it averages out to a sensible ELO but it doesn't feel like playing against a human.
I've noticed the same thing with chess apps. Do a deep dive on this, use web search so you don't reinvent any wheels, and upgrade our
bots to have more human-like play."

You are the researcher. You write NO production code. Your product is one document, `docs/research/HUMAN_BOTS.md`, that the
implementer (a separate session) will build from, and that the owner (who does not play mahjong) can read. Aim for about 5 to 7 pages:
dense, concrete, with links. Commit it on your branch.

Work efficiently: the budget is limited. Use web search for sections 1 and 2 (you may use up to 3 sub-agents for separate search strands
to keep your own context small). Never invent a source: if you could not find or open something, say so. Mark each important claim as
"sourced" (with link), "common teaching advice" (with link), or "our inference".

## Section 1: what is known about making game AI feel human (do not reinvent wheels)
Find and summarise what actually worked, and what is known not to work. Starting keywords, not a limit: Maia and Maia-2 (chess, predict
human moves at a rating level), Allie (human-like chess incl. thinking time), piKL / KL-regularised search (Hanabi, Diplomacy / Cicero),
KataGo "Human SL", Stockfish/Lichess/Chess.com skill-level bots and the complaints about them, quantal response and softmax noise,
cognitive hierarchy / level-k, bounded or resource-rational models, attention and memory limits, anchoring/commitment, tilt and persona
bots, human-like timing. Riichi mahjong AI (Suphx, NAGA, Mortal) only where it says something about style or human-likeness.
For each: the idea in two sentences, the evidence that it feels more human, and whether it needs a corpus of human games (we have none).

## Section 2: how people really play American Mahjong (National Mah Jongg League style)
From teaching material and player discussion (for example Tom Sloper's strategy columns, Elaine Sandberg's books, Mahjong Central /
Michele Frizzell, Modern Mahjong, I Love Mahj blog, mahjong teachers' sites, r/Mahjong and Facebook-group style discussions, app store
reviews of American mahjong apps such as Real Mah Jongg, I Love Mahj, Mahjong 4 Friends, MyJongg, and the League's own online game):
- What players at three levels (new, regular club player, strong player) actually do and think in: sorting the deal, the Charleston
  (what they keep and pass, blind pass, stopping), choosing candidate hands, when they commit and when they switch, calling/exposing,
  jokers and joker exchange, tracking discards, reading exposures, defence ("dogging"), the endgame and wall games.
- Typical, recognisable mistakes at each level, and things a human at that level essentially never does.
- What people say feels fake about bots in these apps, as specifically as you can find it.
- Tempo: where people play fast and where they stop and think.
Do not copy any League card content. Hand categories may be named in general terms only.

## Section 3: audit of our bots (read-only)
Read `src/bots` (profiles.ts, mind.ts, know.ts, evaluate.ts, plans.ts, turn.ts, charleston.ts, claim.ts, defence.ts, challenge.ts,
soak.test.ts), docs/ARCHITECTURE.md (bots section) and how src/session paces bots. Note `src/bots/judge.ts` belongs to the post-game
review and must keep an idealised evaluation; it is not a bot. Explain in plain words how each difficulty is produced today, and list every
mechanism likely to produce "dumb blunder, then galaxy-brain move": random noise on evaluations, exact tile counting, perfect memory of
discards, perfect knowledge of every hand on the card, instant costless switching between hands, defence from exact inference, uniform
think time, and so on. Where it is cheap (existing soak helpers, `npx vitest run src/bots` only, one heavy command at a time on this
8 GB laptop), back it with numbers from simulated games, for example how often each level throws a joker, breaks a pair it needs,
switches target hand, calls, wins, and how its judged mistakes are distributed.

## Section 4: recommendation
A behaviour specification the implementer can build without a human game corpus:
- Principles (for example: mistakes must come from limited attention, memory, knowledge and commitment, not from dice; one bot is one
  consistent person across a game; nothing a human could not see or compute at the table).
- Concrete mechanisms, each mapped to the three levels, ordered by expected effect on "feels human" per unit of work. Say what to remove.
- How to measure human-likeness here: scenario tests of "a person would / would never", the shape of the error profile against decision
  difficulty, a detector for superhuman moves, consistency measures, blind comparison of game transcripts (old bots vs new), strength
  ladder preserved (Expert > Intermediate > Beginner, and the review's calibration unaffected), time per decision on a phone.
- Risks, open questions, and what would need real human game records (and how the app could collect them later, as an option to flag only).

## Report
Message the CEO "research done" with: the commit, a summary of at most 15 lines (top findings and the top 5 recommended mechanisms),
and anything you could not verify. Only touch docs/research/. The owner is away: decide, note it, keep going.
