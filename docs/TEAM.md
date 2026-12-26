# Team working rules (read fully before starting)

You are an employee session on the American Mahjong project. The lead session (the "CEO") assigns work and merges branches. The owner is away — never wait on the owner or ask them questions; decide, note it, continue.

## Read first
1. `docs/BRIEF.md` — product + fixed tech/architecture decisions.
2. `docs/ARCHITECTURE.md` (once it exists) — module map, contracts, file ownership.
3. `docs/RULES.md` (once it exists) — exact game rules the engine implements.

## Hard machine limits — this laptop has only 8 GB RAM and many sessions run at once
- Run **at most one heavy process at a time** (npm install, vite, vitest, tsc, build). Never leave a dev server or watcher running; always use one-shot commands (`vitest run`, `tsc --noEmit`, `vite build`).
- Vitest: always single worker — `npx vitest run --pool=forks --maxWorkers=1 <path>` — and prefer running only the tests for your module.
- **No browsers / Playwright / Puppeteer** unless your task explicitly says you are the designated browser tester.
- Do not spawn sub-agents unless your task says so. Do not install global tools. Do not kill processes you did not start.
- If a command dies from memory pressure, wait 30–60 s and retry it once or twice before changing approach.

## Git flow
- You work in your own git worktree on your own branch (unless told you are in the shared main folder). Run `npm ci` (or `npm install`) there first if `node_modules` is missing.
- **Stay inside the files/folders your task assigns you.** If you need a change in someone else's area (including shared types/contracts), make the smallest possible change and call it out at the top of your final report, or message the lead.
- Commit early and often on your branch with clear messages. Before your final report: `git fetch`-free flow — run `git merge main` (main is local) to pick up others' work, fix conflicts, make sure `npx tsc --noEmit` and your tests pass, and commit. **Never push. Never merge into main yourself** — the lead does that.
- Never commit node_modules, dist, or secrets.

## Quality bar
- TypeScript strict, no `any` unless justified. Unit tests for logic. Keep modules small and documented with brief doc comments on exported APIs.
- Mobile-first: 360×640 portrait must work; touch targets ≥ 44px; no hover-only interactions.
- No copyrighted NMJL card content anywhere.

## Final report (your last message — the lead reads only this)
Keep it under ~200 words, plain text:
1. DONE: what works now (be specific).  2. VERIFIED: exact commands run + results.  3. FILES: main paths.  4. CROSS-AREA CHANGES: anything outside your assigned area.  5. OPEN: known gaps, bugs, risks, suggested next steps.
Say the branch name and that everything is committed.
