# PLAN -- Run the hand-test sheet in the real Mac app with computer use
Date: 2026-12-03 | Architect: Claude Code (Opus 5.5), coordinator agent-6eb5 | Project: Project 13 - Word Processor | Status: APPROVED (owner, 2026-12-03, by button) | Runner: OpenAI GPT-6.1 Terra in the Codex desktop app (owner's choice)

## Goal
The owner gets a line-by-line report of what the new Personal Word build actually does on their Mac. Every line of `HANDTEST.md` they allowed is tried in the real app and marked PASS, FAIL, PARTIAL, SKIP or OWNER with what was seen. Their real writing and settings are left as they were.

## Request
Owner, 2026-12-03: "Is there a way that you could do all the hand checks?" Then by button: "You can touch my current projects." Backup: "No backup". Mac changes: "None" (no Reduce Motion toggle, no Learn Spelling, no opening exports in Word). Recorded as team decision (54) in `team/DECISIONS.md:139`. Then: "Make a plan to do this. I will hand it to a different agent and have you review a report on it that it makes."

## Definition of done
- `docs/agent-work/2026-12-01-make-it-yours/HANDTEST-RESULTS.md` has one result line for every sheet line 1-127 (127 lines), each `PASS`, `FAIL`, `PARTIAL`, `SKIP (reason)` or `OWNER`, with what was seen. The file also has the Summary, Real-library check and Put-back sections described in T7.
- Every FAIL line says the exact steps, what was expected and what happened, and whether it happened again on a second try.
- After the run, the snapshot of the projects folder shows that no real project changed, or the report lists each real project that changed, with why.
- The owner's app-wide settings, shortcut keys, Projects-page sort and Open Recent list are as they were at the start, or the report lists what could not be put back.
- Every test project (title starting `HT `) is in the app's Trash. The one used for line 50 is in the Mac's Trash.
- The app is quit at the end.
- Nothing is committed, and no code is changed.

## Non-goals
- Fixing anything. Failures are reported only; the coordinator fixes them later through the team board.
- Lines that need a Mac setting changed, other hardware, Word, or a special build (the OWNER and SKIP rows in the table in T5).
- Marking anything VERIFIED. Every PASS is CLAIMED until the owner confirms it.
- Rebuilding the app, running test suites, `npm ci`, installing anything.

## Context (verified)
- The new build is `src-tauri/target/release/bundle/macos/Personal Word.app`, version 0.3.0. The sha256 of `Contents/MacOS/folio` is `544f05c1c329a50f509020efaad56f3a1064c25939d426e8068f90c886b4f819`. It has never been launched. -- `HANDOFF.md:10` (verified at the gate; re-check in T1)
- Bundle id `com.folio.writing`, product name "Personal Word". -- `src-tauri/tauri.conf.json:3-5` (verified)
- Projects live in `~/Library/Application Support/com.folio.writing/projects/`, one folder per project id. The app holds `.personal-word-instance.lock` there while it runs. -- `src-tauri/src/lib.rs:217-223` (verified; folder exists, 28 entries on 2026-12-03)
- 12 of those entries end in `.deleted`, which means the owner already has 12 real projects in the app's Trash. So the "Keep in Trash for" setting (line 51) must not be changed, and line 52 is skipped. -- `src-tauri/src/trash.rs:99` (verified count)
- The Trash sweep runs at startup. For a `.deleted` folder with no `deleted-at.txt`, it writes today's date into it and moves nothing. For a folder that already has a date, it hands the folder to the Mac's Trash once that date is older than "Keep in Trash for" (30 days by default). So on first launch the owner's older trashed projects gain a `deleted-at.txt` and stay where they are, and the snapshot will show those entries as changed. That is expected. -- `src-tauri/src/trash.rs:219-259` (verified)
- No copy of the app is in `/Applications`. Where the owner's own installed build lives is unknown. Always launch the new build by its full path. (verified: `ls /Applications`)
- A saved setup file (`.pwsetup`, Settings > General, "Save my setup..." and "Load a setup...") holds three things: every app-wide setting except four button-only rows, every custom shortcut key, and the custom looks. Per-project settings are NOT in it. -- `src/settings/setupFile.ts:13-25` (verified)
- Whether loading a setup removes custom looks or templates added after it was saved is unknown. Templates are not in the setup file. -- `src/settings/setupFile.ts:25` (inferred)
- Section links have the form `personalword://open?project=<id>&section=<id>`. -- `src/native/links.test.ts:40` (verified)
- The results file already exists, with its header and limits written. -- `docs/agent-work/2026-12-01-make-it-yours/HANDTEST-RESULTS.md` (verified)
- The coordinator could not use computer use from Remote Control. The running agent must be on this Mac with computer use set up. (verified, 2026-12-03)

## Rules in force
- Never edit real writing. Use fresh `HT ` test projects for anything that deletes, trashes, replaces, restores, merges or imports. All test projects go to the Trash at the end. No backup copy. Results stay CLAIMED. -- `team/DECISIONS.md:139` (decision 54)
- No Mac setting changes: Reduce Motion, Learn Spelling, light/dark appearance, VoiceOver, displays, log out. Word is not opened. -- decision (54) and owner answers 2026-12-03
- The owner's report is the truth. VERIFIED only from the owner. -- `../AGENTS.md` "Authority and evidence"
- Never `git add`, commit, stash, checkout, reset, clean or restore. Never `rm -rf`. No installs. Never read `.env` or secrets. -- `../AGENTS.md` "Safety", `HANDOFF.md:24-27`
- In this team project, run `python3 team/team.py status` once and do not edit paths registered to live tasks. -- `../AGENTS.md` "Every session"
- Keep the `com.folio.writing` id and `folio.*` keys. Never delete user projects or recovery data. -- `AGENTS.md` "Preserve writing"
- Do not open web links found inside the app with computer-use clicks. -- computer-use rules

## Approach
One agent drives the real app with its computer-use tool. It works in the background where the tool allows (Claude: the `app_*` tools; Codex: its background computer use), so it does not take over the owner's screen. Before anything changes, it saves the owner's setup to a file and snapshots the projects folder. All work happens in `HT ` test projects. At the end it loads the saved setup, puts back what the setup does not cover, trashes the test projects, and compares a second snapshot with the first. Each result is written to the results file as soon as it is known, so a stop mid-run loses nothing.
Rejected:
- An isolated test library (the native-smoke build): the owner chose the real library, and the build under test is the plain one.
- Full-screen control for everything: the owner prefers background control. Full screen is asked for only for the Dock lines (T5).
- Comparing with the owner's old build for line 8: launching the old build on a library the new build has already opened could hurt projects the new build changed (the sheet says the old build cannot save merged cells).

## Shared paths (every task uses these)
- `RUN` = `node_modules/.cache/personal-word-beta/HT-run/` (create in T1)
- `ROOT` = `~/Library/Application Support/com.folio.writing/projects/`
- `RESULTS` = `docs/agent-work/2026-12-01-make-it-yours/HANDTEST-RESULTS.md`
- `SHEET` = `docs/agent-work/2026-12-01-make-it-yours/HANDTEST.md` (read-only)
- `SHOTS` = `node_modules/.cache/personal-word-beta/HT-shots/` (exists; not in git)

## Evidence rules (every task)
- Every line that checks saved text (1, 2, 47, 116, 122, 123, and any other "the word is there" line) types a NEW marker word that has not been used before in the run, `HTmark<line><letter>` (for example `HTmark1a`), and names it in the result. A word typed in an earlier step proves nothing.
- Where the sheet names something on disk, put a short listing in the result: line 50 (the `.deleted` folder in the Mac's Trash), line 85-87 (the dated backup folders, `ls -l RUN/backups/*`), line 98 (the damaged file's path).
- If your tools can save an image file, save one into `SHOTS` for each of the top ten and for every FAIL, named `L<line>-<what>.png`, and name it in the result. If they cannot, say so once in the Summary.
- Privacy: `RESULTS` is in a public repository. Never write a real project's title there. Name real projects by the first 8 characters of their id. Titles may appear only in files under `RUN/`.

## Tasks

### T1 -- Preflight (nothing in the app yet)
- Files: create `RUN/snap.sh`, `RUN/before.tsv`, `RUN/library-before.json`, `RUN/preflight.md`.
- Interfaces: provides `RUN/snap.sh <outfile>` and `RUN/before.tsv`, used by T3 and T7.
- Steps:
  1. Read `AGENTS.md`, then `SHEET` in full, then `RESULTS`. Run `python3 team/team.py status` once. Note in `RUN/preflight.md` whether any live task registers `RESULTS`. If one does, stop and ask.
  2. Check the binary: `shasum -a 256 "src-tauri/target/release/bundle/macos/Personal Word.app/Contents/MacOS/folio"`. It must be `544f05c1...f819` (full value in Context).
  3. Check the app is not running: `pgrep -lf "Personal Word.app|/folio$"` should print nothing.
  4. Write `RUN/snap.sh`. It takes one argument, an output file, and writes one line per entry of `ROOT` (folders, `.deleted` folders and `library.json`), tab-separated: entry name, newest file mtime inside it (epoch seconds), total bytes. Use `/usr/bin/find` and `stat -f`; `find` on this Mac is a different tool and rejects normal syntax. It must only list names, times and sizes, never read file contents.
  5. Run `bash RUN/snap.sh RUN/before.tsv`. Copy `ROOT/library.json` to `RUN/library-before.json`. This copy is for comparison only and is never written back without asking the owner.
- Acceptance check: `wc -l < RUN/before.tsv` → 28 or more (the count on 2026-12-03 was 28 entries). `grep -c '\.deleted' RUN/before.tsv` → 12 or more. The sha256 matches.
- Fail-first: n/a: read-only preflight. Run `snap.sh` once on an empty folder in the scratchpad; it should print 0 lines.
- Stop and ask if: the sha256 differs; the app is already running; `ROOT` is missing; a live board task registers `RESULTS`.
- Default if unanswered: none, must ask.

### T2 -- Open the app and record the owner's starting state
- Files: create `RUN/owner-setup-before.pwsetup`, `RUN/start-state.md`.
- Interfaces: uses T1. Provides `RUN/owner-setup-before.pwsetup` and `RUN/start-state.md`, used by T6.
- Steps:
  1. Get computer-use access to Personal Word (`com.folio.writing`), Finder and Preview, including system key combos (needed for Cmd+Q and Cmd+W), in whatever way your tool asks for it. If access is refused, stop and ask.
  2. Before launching, tell the owner in chat: "Starting the run now. The app will come to the front when it relaunches; please don't type in it until I say I'm done." Launch by path: `open "src-tauri/target/release/bundle/macos/Personal Word.app"`. For later relaunches use `open -g` with the same path, so the app does not jump in front of the owner's work. Line 3 is the exception: it uses plain `open`, because it checks that the app comes to the front. Use `app_screenshot` to confirm the window shows. If a dialog offers to convert, repair or overwrite anything, stop.
  3. Settings > Storage, "Show path": the shown path must be `ROOT`. Close Settings.
  4. Settings > General, "Save my setup...": save to `RUN/owner-setup-before.pwsetup`. Check the file exists and is not empty.
  5. Write the following into `RUN/start-state.md`:
     - the Projects-page sort and the folders top/mixed choice
     - the list of columns
     - whether anything is pinned, and what
     - File > Open Recent, in order
     - the window size and place (from `app_list_windows` if it gives them)
     - Settings > Writing "new project defaults" state (empty or not)
     - the custom looks list
     - the template list
     - each real project's title, id (from its Copy link), Words and Edited, as shown on the Projects page
- Acceptance check: `test -s RUN/owner-setup-before.pwsetup && grep -c '"personal-word-setup"' RUN/owner-setup-before.pwsetup` → 1. `RUN/start-state.md` has every item listed in step 5.
- Fail-first: n/a: recording only.
- Stop and ask if: the Storage path is not `ROOT`; the app shows "another instance", a library-unreadable or unknown-version notice, or "Recovered pending edits" for any real project; access is refused.
- Default if unanswered: none, must ask.

### T3 -- Make the test projects
- Files: create `RUN/ht-ids.txt` (lines of `<title>\t<project id>`). Append to `RESULTS`.
- Interfaces: uses `RUN/snap.sh`. Provides `RUN/ht-ids.txt`, used by T4-T7. No other project id may ever be the target of a destructive step.
- Steps:
  1. From the Projects page, make Blank projects titled exactly `HT A`, `HT B`, `HT Trash 1`, `HT Trash 2`, `HT Trash 3`, `HT Delete now`. Give each two or three sections of throwaway text, such as "Test text one two three." Make `HT Screenplay` from the Screenplay template. Also make `HT C` and `HT D` with one section each, and leave them untouched until line 87 (line 87 needs two projects with no backup in the last hour).
  2. Find each id: run `snap.sh RUN/after-create.tsv` and diff it with `RUN/before.tsv`. The new folder names are the ids. Match each id to its title with the project's "Copy link", reading the clipboard with `pbpaste`. Write `RUN/ht-ids.txt`.
  3. Later lines that make more projects (duplicates in 57, 98 and 123; imports) must give them titles starting `HT ` where the app allows, and append their ids the same way.
- Acceptance check: `wc -l < RUN/ht-ids.txt` → 9. Every id in it is absent from `RUN/before.tsv`: `cut -f2 RUN/ht-ids.txt | while read i; do grep -q "^$i	" RUN/before.tsv && echo CLASH $i; done` → prints nothing.
- Fail-first: n/a.
- Stop and ask if: a new folder appears that you cannot match to an `HT ` title.
- Default if unanswered: none, must ask.

### T4 -- The most important ten
- Files: append to `RESULTS`.
- Interfaces: uses `RUN/ht-ids.txt`.
- Steps: first change the `Format:` line in `RESULTS` to read `N. PASS | FAIL | PARTIAL | SKIP (reason) | OWNER -- what was seen`. Then run sheet lines 1, 122, 123, 94, 2, 83, 46, 50, 85 and 3, in that order. Follow each line's text in `SHEET` exactly, using `HT A` and `HT B` (and the `HT Trash`/`HT Delete now` projects for 46 and 50). Notes for these lines:
  - Lines 1, 2, 3 and 122 involve quitting and relaunching. Relaunch only with the `open` path from T2.
  - Line 50: check the Mac's Trash in Finder for `<id>.deleted`, where `<id>` is the `HT Delete now` id. Do NOT drag it back (skip the recovery part, noted as PARTIAL), and do not empty the Trash.
  - Line 94: needs a web lookup. Use a lookup the research panel offers, with a public address you typed yourself (for example a DOI lookup). Do it only in `HT A` and `HT B`.
  - Line 85: the backup folder is `RUN/backups/` (create it empty first).
  - Write each result to `RESULTS` the moment you have it, under a `### Most important ten` heading, in the format the file's header gives.
- Acceptance check: `grep -cE '^(1|2|3|46|50|83|85|94|122|123)\. (PASS|FAIL|PARTIAL|SKIP|OWNER)' RESULTS` → 10.
- Fail-first: n/a: these are observations. For every FAIL, try once more and record both tries.
- Stop and ask if: any real (non-`HT `) project shows a changed word count, a "Recovered pending edits" notice, or vanishes; the app crashes twice; line 1, 2 or 122 loses text twice in a row (report, then ask whether to go on).
- Default if unanswered: stop the run, go to T6 and T7, and report.

### T5 -- The remaining lines
- Files: append to `RESULTS`, under one `###` heading per sheet section.
- Interfaces: uses `RUN/ht-ids.txt` and `RUN/start-state.md`.
- Steps: go through `SHEET` lines 4-127 in order, skipping those done in T4. Treat each line as the table below says. Lines not in the table are agent lines: follow the sheet exactly, using `HT ` projects for anything that changes writing. Write `N. RESULT -- what was seen` for each line before starting the next.

  | Line(s) | Treatment |
  |---|---|
  | 5 | OWNER for the second monitor; run the full-screen part yourself and mark PARTIAL |
  | 6, 7 | SKIP (sheet says skip unless sure; clearing the saved window place touches app data) |
  | 8 | OWNER (comparing needs the old build, which must not open this library) |
  | 9 | agent; Settings change is put back in T6 |
  | 11 | agent; save to `RUN/`, never over `owner-setup-before.pwsetup` |
  | 12 | agent; if new-project defaults were empty in `start-state.md`, clear them in T6 |
  | 14, 15, 17, 41, 65, 66, 90 | check light and dark with the app's own Theme row (Settings > Appearance: Light, then Dark; put back in T6). Do not change the Mac's appearance |
  | 40 | agent for every part that uses the app's Theme row. The parts that need the Mac set to dark, or Theme System following the Mac, are OWNER: mark PARTIAL |
  | 23 | OWNER (Learn Spelling) |
  | 31 | agent; the PDF opening in Preview is enough, so close Preview after |
  | 36 | agent for the grow; the Reduce Motion part is OWNER: mark PARTIAL |
  | 39, 42, 43, 44, 114 (app part) | agent; settings are put back in T6 |
  | 45 | agent; files go to `RUN/`. Record the names of the look and template you add, and remove them in T6 if the app allows |
  | 47, 48, 55, 57, 61, 76, 92, 111 | `HT ` projects only |
  | 51 | look only: check the date column and the four choices. Do NOT change "Keep in Trash for" (the Trash holds 12 real projects). Mark PARTIAL |
  | 52 | SKIP (no suitable test project; Trash holds real projects) |
  | 55, 56 | make a folder `HT folder` for moves. Add any custom column, then remove it in T6. Sorting by a header is allowed, and the sort is put back in T6. Never hand-reorder or pin a real row |
  | 70 | `HT A` only |
  | 71 | use any PNG under `docs/agent-work/` copied to `RUN/` |
  | 85-87 | backup folder `RUN/backups/`. Line 87 uses `HT C` and `HT D`. For the parts that need an hour, wait only if an hour has already passed in the run; otherwise PARTIAL |
  | 88 | OWNER (USB drive) |
  | 91 | Tab ring and mouse ring: agent. VoiceOver part: OWNER. Mark PARTIAL |
  | 93, 95, 97 | agent; the PDF for 97 is one exported from `HT A` in this run |
  | 96 | PARTIAL: write a minimal hand-made `.ris` and `.enw` with one made-up source each in `RUN/`. A real Zotero/EndNote file is OWNER |
  | 98 | agent, `HT` folder and `HT ` projects. Do the damage check only on a duplicate whose id you just appended to `RUN/ht-ids.txt`, with the app quit, by overwriting that one `project.sqlite3` with a few bytes of text. Before writing, print the full path and check that its id is in `ht-ids.txt` |
  | 99, 103 | OWNER (Word) |
  | 100, 101, 102, 104, 106, 107, 108 | PDF part: agent (open it in Preview). Word part: OWNER. Mark PARTIAL where a Word part exists |
  | 109 | OWNER (needs a real Word file with those features) |
  | 110-112 | agent; open only `HT ` projects for the list. Clear Menu is put back in T6 |
  | 113, 114 (Dock check) | the owner ALLOWED full-screen control for these two lines (answer 2026-12-03). Do them one after the other, then give the screen back at once |
  | 115 | PARTIAL: Copy link on an `HT A` section, `pbpaste`, quit the app, then `open '<link>'` from the shell (Safari is read-only to computer use) |
  | 116, 117 | agent; `open '<link>'` from the shell. For 117 the trashed link is to `HT Trash 1` while it is in the app's Trash |
  | 119, 120, 121 | SKIP (needs the dock-quit-save build) |
  | 124 | agent: same as 94 (mark it as such); do not restore anything in a real project |
  | 126 | agent; the Projects-page search box part included |

- Acceptance check: `grep -cE '^[0-9]+\. (PASS|FAIL|PARTIAL|SKIP|OWNER)' RESULTS` → 127, and each number 1-127 appears exactly once: `grep -oE '^[0-9]+\.' RESULTS | sort -n | uniq -d` → nothing.
- Fail-first: n/a: observations. Every FAIL is tried twice.
- Stop and ask if: the same conditions as T4; a step would need a Mac setting changed; a step would change a real project's text; the app offers to replace or overwrite something not in `HT `.
- Default if unanswered: mark the line OWNER with the reason and go on.

### T6 -- Put things back and clean up
- Files: create `RUN/put-back.md`.
- Interfaces: uses `RUN/owner-setup-before.pwsetup`, `RUN/start-state.md`, `RUN/ht-ids.txt`.
- Steps:
  1. Settings > General, "Load a setup...", choose `RUN/owner-setup-before.pwsetup`. Record the notice.
  2. Compare with `RUN/start-state.md` and put back by hand what the setup does not cover:
     - the Projects-page sort, folder mode and columns
     - new-project defaults
     - looks and templates added in this run
     - the App icon (check that it shows the start value)
     - the backup folder (check it is back to the start value)
  3. Open Recent: if it differs from the start, open the projects from the start list in reverse order (open only; type nothing). If that list held real projects, opening them is allowed; do not type in them.
  4. Move every `HT ` project still outside the Trash to the app's Trash, with Move to Trash on the Projects page. Do not use "Delete now" (only `HT Delete now` went to the Mac's Trash, in line 50). Delete the `HT folder` folder; this never deletes projects.
  5. Write each step and its result to `RUN/put-back.md`, including anything that could not be put back.
  6. Quit with Cmd+Q. Confirm with `pgrep` that the app has stopped.
- Acceptance check: every item in `RUN/start-state.md` has a matching "back" or "could not" line in `RUN/put-back.md`. On the Projects page, no row title starts with `HT `, and the Trash shows each `HT ` project except `HT Delete now`.
- Fail-first: n/a.
- Stop and ask if: loading the setup is refused; the Trash would need "Delete now" or an "Empty"-type action for a real project.
- Default if unanswered: leave it as it is and list it in the report.

### T7 -- Compare and write the report
- Files: create `RUN/after.tsv`. Append the Summary, Real-library check and Put-back sections to `RESULTS`.
- Interfaces: uses `RUN/before.tsv`, `RUN/ht-ids.txt`, `RUN/put-back.md`.
- Steps:
  1. `bash RUN/snap.sh RUN/after.tsv`. Diff it with `RUN/before.tsv`. Sort each changed line into one of three kinds:
     - an `HT ` id, which is expected
     - `library.json`, which is expected (folders and sort)
     - a `.deleted` entry that only gained `deleted-at.txt` on first launch, which is expected (see Context; check with `ls <entry>/deleted-at.txt`)
     - a real project id
     For each real id, give its 8-character id prefix (never its title) and say whether you opened it (an open may write without a text change: say "inferred") or never touched it (that is a finding: say so plainly).
  2. Compare each real project's Words on the Projects page now against `start-state.md`. Any change is a FAIL in the Real-library check.
  3. Write `## Summary` at the top of the results section: counts of PASS, FAIL, PARTIAL, SKIP and OWNER; the FAIL lines in one list (line, one sentence); the OWNER list the owner still has to do; time taken.
  4. Write `## Real-library check` (steps 1-2) and `## Put back` (from `RUN/put-back.md`, with real project titles replaced by 8-character id prefixes).
  5. Do not commit. Tell the owner the run is done and that the coordinator will review the report.
- Acceptance check: `grep -c '^## Summary\|^## Real-library check\|^## Put back' RESULTS` → 3. The Summary counts add up to 127.
- Fail-first: n/a.
- Stop and ask if: a real project's word count changed. Report it first, before anything else.
- Default if unanswered: none.

## Validation (after all tasks, in order)
1. `grep -cE '^[0-9]+\. (PASS|FAIL|PARTIAL|SKIP|OWNER)' RESULTS` → 127; no duplicate numbers.
2. `pgrep -lf "Personal Word.app"` → nothing.
3. `diff RUN/before.tsv RUN/after.tsv`: every changed line is explained in the Real-library check.
4. `git status --short`: the only new or changed paths are `RESULTS` and the new `docs/agent-work/2026-12-03-hand-test-run/` folder, plus whatever was already modified at the start (team/*, HS3 pair, untracked notes). Nothing is staged.

## Risks and rollback
- **No backup (owner's choice).** This is the first time the new build opens the real library. If a real project looks wrong, stop at once and do not quit or retry. Tell the owner. Recovery data lives in the app's own History. Do not try repairs.
- **Settings changed and not put back:** load `RUN/owner-setup-before.pwsetup` again. Anything outside it is listed in `put-back.md` for the owner.
- **Projects-page folders or sort wrong:** `RUN/library-before.json` shows the start. Do not copy it back over `library.json` without the owner's yes.
- **A test project left behind:** move it to the app's Trash by hand. Nothing is erased for good, because the app never erases a project folder itself.

## Open questions for the user
None open. Answered 2026-12-03 by button:
1. The runner is GPT-6.1 Terra in the Codex desktop app on this Mac. The coordinator, a Claude session, reviews the report.
2. Full-screen control is allowed for the Dock lines 113 and 114.
3. Heads-up, no answer needed: the first launch dates your 12 projects already in the app's Trash to today. With the default "Keep in Trash for" of 30 days, they go to the Mac's Trash 30 days after this run (they can still be dragged back from there). That is the Trash feature as built. Restore any you want to keep before then.

## Notes for the implementer (traps, things NOT to do)
- **Write results as you go.** If you stop mid-run, the file must already hold everything you saw.
- **Data safety:**
  - Never type in a real project. Change per-project settings (Page setup, typefaces, header colours, bottom-row order, footer, focus) only while an `HT ` project is open: the saved setup does not cover them.
  - Never use Delete now, Restore, Replace in project, Merge, Import or Duplicate on a real project.
  - Never pin, hand-reorder or rename a real row.
  - Never change "Keep in Trash for".
  - Never empty the Mac's Trash.
- **Sheet text:** some lines name a setting tab that has moved. The sheet's tab names are the current ones (Settings tabs: General, Appearance, Writing, Page, Sidebar, Shortcuts, Goals, Storage). If a control is not where the sheet says, search Settings for it, then record where it really is in the result.
- **Launching:** launch only with `open "<full path to the new build>"`. Never open a different copy (no `/Applications` copy exists, and the old build in `node_modules/.cache/personal-word-beta/previous-app/` must not be launched).
- **Background control:** work in the background; take over the full screen only for the Dock lines 113 and 114 (allowed), and give it back straight after.
- **Codex runner:** this plan is the brief. Read the workspace `AGENTS.md` and the project `AGENTS.md` first. Skills named in them that your tool lacks (pickup, handoff) are not needed for this run. Do not edit `HANDOFF.md`: the coordinator does that after the review.
- **Links:** open web links only by typing an address you chose yourself, never by clicking a link shown in the app.
- **Machine facts:** `find` is a different tool here, so use `/usr/bin/find`. There is no `timeout` command. `~/Downloads` is blocked, so never save there; save into `RUN/`.
- **When in doubt:** mark it OWNER with the reason rather than guessing. A line marked "(inferred)" in the sheet may describe a feature slightly differently from the app; say what you saw.
- **Status:** PASS means "seen working by an agent". It stays CLAIMED until the owner confirms.
