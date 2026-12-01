# Make it yours -- coordinator checkpoint
Coordinator: agent-4914 (Claude Code, Fable), joined 2026-12-01 about 05:00 EST. Earlier coordinator agent-2c8c has left; never reuse an old ID. Plan: PLAN.md (APPROVED 2026-12-01). Map: BOARD-MAP.md. Base commit: 90a0955. Board tasks T347-T414 (64 plan tasks + 4 wave gates).

State on 2026-12-01 05:00 EST: the owner said go ("join as coordinator", with agent limits below). Wave 0 started with T347 alone. Other agents the owner starts will join the board; see the last section.

Owner's limits:
- Fable orchestrates and writes no feature code. No Fable sub-agents.
- Workers are Sonnet or Haiku as each task says. No task starts on Opus.
- Opus reviews every task: diff and test output for pure logic, light and dark screenshots for anything visible.
- After a second rejection an Opus worker takes the task with both review notes.
- If the code is not what the plan says, the worker does not stop cold: it writes the difference down and carries on; an Opus reviewer reads the real code and rules on how to go forward (PLAN.md Decision 18). Only four kinds of stop go to the owner: risk to saved writing, a user-visible choice the plan did not decide, a new package or crate, a new exception to the interface rules.
- This coordinator's own sub-agents (owner, 2026-12-01): at most 4 Haiku, 3 Sonnet and 2 Opus reviewers at a time. Workers hand off after about 40 tool calls.
- No native or screen-taking runs without the owner's go. One hand test at the very end.
- A local commit at each wave gate: only the paths named in that wave's tasks, staged one by one after `git status`; no credit line; never pushed.

Order for Wave 0: T347 (MY01) alone, then T348 (MY02), then T349-T352 (MY03-MY06) together, then T353 (MY07) and T354 (MY08), then T355 (MY09) and T356 (MY10), then the gate T357. Waves 1 to 4: see BOARD-MAP.md; the board's dependencies and file reservations enforce the order.

Board slips to correct when the task is claimed (paths were written in short form in the plan; the plan text is now fixed):
- T349 (MY03): run `files add` for `src/settings/defs/appearance.ts`, `sidebar.ts`, `writing.ts`, `reader.ts`, `page.ts`, `goals.ts` (the board holds them as `defs/...`).
- The MY44c task holds a bare `App.tsx`: ignore it; that task does not edit `src/App.tsx`.
- The MY61 task holds `HANDTEST.md`: the real file is `docs/agent-work/2026-12-01-make-it-yours/HANDTEST.md`.
- Tasks whose Files line says "their tests": the worker registers each test file with `files add` on claim.

If this session dies: `python3 team/team.py status`; per-task notes are under `notes/`; rulings under Decision 18 are in the task's notes file.

Node (found 2026-12-01): `node_modules/.cache/` was removed some time after 2026-11-23, so the pinned Node v22.23.3 is gone. Checks run on the system Node v25.5.0 (`/usr/local/bin`); do not export the old pinned PATH. `tsc -b` and the layout budget test pass on it. The lock folder `node_modules/.cache/personal-word-beta/` was recreated.

## For agents who join the board
Read this section, then PLAN.md Decisions 1-18 and "Notes for the implementer", then only your own task.
- Claim only tasks titled "MIY MYxx" that `python3 team/team.py next` offers. Never claim T250, T253, T278 (held for the owner) or any "MIY GATE" task (the coordinator's). Do not review tasks: the coordinator's Opus reviewers review every one.
- On claim: fix the board slips listed above if the task is yours, and `files add` your notes file `docs/agent-work/2026-12-01-make-it-yours/notes/<MYxx>.md` and every test file you write. Edit only registered paths.
- Shared files (src/styles.css, src/App.tsx, src/Writer.tsx, src/editor/editor.css, src/components/ProjectSidebar.tsx, src/layoutBudget.json, tests/layout-invariants.spec.ts, docs/design-system.md): small region edits only, never rewrite, revert or restore the whole file.
- Never `git stash`, `checkout`, `reset`, `clean` or `rm -rf`. Do not commit. No package or crate installs. No native app runs or anything that takes over the screen. Never open the owner's real projects; isolated test storage only.
- One build or browser run at a time for the whole team. Before `npm run build` or any Playwright run: `mkdir -p node_modules/.cache/personal-word-beta; until mkdir node_modules/.cache/personal-word-beta/serial-check.lock 2>/dev/null; do sleep 20; done`, write your agent ID and task into `owner.txt` inside it, and remove the lock folder afterwards even on failure. Run only your own spec files (about three runs), with `--output` set to a folder of your own, never the full suite.
- If the code is not what the plan says: write the difference in your notes file, `msg --to coordinator`, and carry on (Decision 18). Stop and `block` only for: risk to saved writing, a visible choice the plan did not decide, a new package or crate, a new exception to the interface rules.
- Finish with `done <T> --note` saying what changed and the exact check output. Near any limit, `handoff` first. After a task, run `inbox` and `next` and take the next one.
