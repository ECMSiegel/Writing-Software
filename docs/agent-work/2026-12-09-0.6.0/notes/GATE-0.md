# GATE-0 -- the Wave 0 gate (PLAN.md Decision 11)
Run by the Wave 0 coordinator (board id agent-e6e8) on 2026-12-10, 11:23 to 11:50 EST, on the tree as it stood after the last Wave 0 card (W0-9b) was approved, with no agent working. Everything here is CLAIMED: Chromium, unit and Rust tests only. Nothing was run in the Mac app, and no app was built.

## What the gate covers
- All 23 Wave 0 cards, each approved by an Opus reviewer: W0-B, W0-P, W0-R, W0-1, W0-2, W0-3, W0-4, W0-5a, W0-5b, W0-6a, W0-12, W0-7a, W0-7b, W0-8, W0-10a, W0-10b, W0-11, W0-6b, W0-9a, W0-9b, AP-G, CH-0, AP-0.
- 30 Early cards of Wave 1, each approved by Opus before the gate ran: RP-1 to RP-8; WD-12 to WD-19 and WD-21; ED-1, ED-2, ED-3, ED-8, ED-11; CB-5, CB-6, CB-8, CB-15, CB-22; CH-F1, CH-F2, CH-Z1. And two small follow-ups made during the wave, also approved by Opus: ED-3b (T647) and ED-11b (T648).
- Early cards NOT in this gate, untouched (no file of theirs was edited): CB-3, CB-7, CB-17, CB-20, CB-21, ED-4, ED-7, ED-12, ED-13, ED-14, ED-16, RP-9 to RP-14, RP-17, RP-18, WD-1, WD-22. (CB-20 stopped to ask the owner; ED-7 is ruled not needed; both have a notes file that is not committed.)

## Points that are the owner's and are NOT settled by this gate
The code for each is in the tree as built and as tested; the answer may bring a small follow-up commit.
1. **W0-P, the 40 bytes.** The web bundle's `.js` grew 40 bytes when the two packages were installed (their names inside the `package.json` object the app already bundles). The card says a change there is "stop and ask". **The 40-byte growth is still the owner's to accept; W0-P's files are committed as tested; taking the packages out is a follow-up commit.**
2. **ED-3, Escape.** With the sidebar unpinned and nothing picked, one Escape hides the sidebar and also closes the Find bar. Stays as built until the owner says.
3. **CB-5.** The row buttons in "Recently deleted" are 12 px (were 13), and the question has no project name for screen readers. Stays as built until the owner says.
4. **WD-17.** Links imported from Word come in underlined. Stays as built until the owner says.
5. Not in the tree at all: CB-20 (`1/` is not moved; macOS refused the Finder command), CB-22 (both old worktrees kept), an old Import defect found by CB-15.

## Before the checks
- `git log --oneline -1`: `ee7ff8a` (the same as at the start of the run). `git diff --cached --name-only`: nothing staged. Tracked files changed by other sessions and left alone: `AGENTS.md`, `team/*`.
- **Decision 21, the later cards re-pointed.** The Files lines of CB-1, CB-2, CB-11, CB-14, CH-Z4, ED-5, ED-9, PV-15, AP-9, AP-10, AP-12, RP-15, RP-19 now say where the code really is after the split; the record, card by card, is `notes/REPOINT-0.md`. Also added, as "After Wave 0" lines: what RP-9, RP-11, RP-12, RP-14, RP-15, ED-9, ED-15, CB-17, PV-15 and AP-12 must know from the cards that landed. RP-9 now comes After RP-17 and holds `src/editor/pageKeys.ts`. `python3 docs/agent-work/2026-12-09-0.6.0/tools/plancheck.py --index`: 195 cards, `problems: 0`; same-part clashes 5 (were 6: `src/App.tsx: CB-1 / CB-14` is gone, no new one). None of those 13 cards is on the board yet; the Wave 1 coordinator registers the corrected paths when it adds them.
- **Decision 10, the size numbers set once.** `wc -l`: `src/App.tsx` 2599 (3717 at the start), `src/Writer.tsx` 1657 (1678). `src/fileSizeBudget.json` is now `"src/App.tsx": 2699` (measured plus 100) and `"src/Writer.tsx": 1678` (measured plus 100 would be 1757, above the start value, so the start value: the real limit, as Decision 10 says). From here a number only goes down.

## The checks, with their output
| Check | Command | Result |
|---|---|---|
| TSC | `npx tsc -b` | exit 0 |
| UNIT | `npm test` | exit 0: `Test Files 224 passed (224)`, `Tests 2954 passed, 1 skipped (2955)` |
| BUDGET | `npm test -- src/layoutPrimitives.test.ts` | exit 0: 1 file, 3 passed; no number raised (`src/layoutBudget.json` not changed in this wave) |
| GUARDS | `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` | exit 0: 3 files, 33 passed |
| RATCHET | `npm test -- src/fileSize.test.ts` | exit 0: 1 file, 2 passed (with the gate numbers above) |
| PINNED | `npm test -- src/export/chicagoUnchanged.test.ts` | exit 0: 12 passed; snapshot SHA-256 `472b5ff512a9398544e1d2733b0faac0c7a72cb09eeec61558c62d3e63011bf5`, the value recorded when AP-G was approved |
| CARGO | `scripts/test-slot.sh --slot1 "GATE-0 cargo" -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1` | exit 0: `test result: ok. 158 passed; 0 failed; 2 ignored` |
| E2E, whole suite, three workers | `scripts/test-slot.sh "GATE-0 e2e" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- --trace off --output node_modules/.cache/personal-word-beta/v6/GATE-0-out'` | exit 0: 1577 tests, **1377 passed, 0 failed, 0 flaky, 200 skipped** (23.4 min) |
| docs | `git status --short docs/` before and after the run | the same; the only tracked file changed under `docs/` is `docs/dependency-licenses.json` (W0-P); no picture, PDF or Word file under `docs/` has changed since the wave began (checked by file date) |

Logs: `node_modules/.cache/personal-word-beta/v6/GATE-0-logs/` (`tsc.log`, `unit.log`, `budget.log`, `guards.log`, `ratchet.log`, `pinned.log`, `cargo.log`, `e2e.log`).

## Against the baseline (`BASELINE.md`, commit ee7ff8a)
| | Baseline | Gate | Reading |
|---|---|---|---|
| TSC | exit 0 | exit 0 | same |
| Unit | 195 files, 2710 passed, 1 skipped | 224 files, 2954 passed, 1 skipped | 29 new files, 244 new tests; none failing, the same 1 skipped |
| Rust | 152 passed, 0 failed, 2 ignored | 158 passed, 0 failed, 2 ignored | 6 new tests (CH-Z1 4, CB-15 2) |
| Browser | 1510 tests: 1309 passed, 1 failed in the full run (passed alone), 200 skipped | 1577 tests: 1377 passed, 0 failed, 200 skipped | 67 new tests; no failure at all in this run, so nothing to re-run alone; the 200 skipped are the same count in the same 27 spec files as the baseline's list (all gated by an environment variable) |
| `src/App.tsx` / `src/Writer.tsx` lines | 3717 / 1678 | 2599 / 1657 | |
| Bundle `.js` raw / gzip | 5,884,444 / 2,985,132 | 5,903,404 / 2,992,207 | +18,960 raw: the Early cards' new code, and W0-P's 40 bytes |
| Bundle `.css` raw / gzip | 113,428 / 20,377 | 113,491 / 20,513 | +63 raw (small CSS changes from the Early cards) |

An earlier full run on the tree three cards before the end (09:42 EST, logs in `v6/pregate-logs/`) had one failure, `tests/ed-doc-ends.spec.ts:49`, which passed 10 of 10 alone; follow-up ED-11b made that spec wait properly (180 passes at three workers) and it passed in the gate run.

## Tests known to fail only when the Mac is busy (none failed in the gate run)
`tests/my-toolbar-more.spec.ts:49` (baseline), `tests/performance.spec.ts`, case (h) of `tests/rp-lists.spec.ts` (keystroke timing), `tests/my-images.spec.ts:192`, and case (f) of `tests/rp-lists.spec.ts` (failed 5 of 35 runs in one worker's loop; cause not found). Unit files that failed once under load during the wave: `src/export/myFormat.test.ts`, `src/export/tables.test.ts`, `src/editor/languageViews.test.ts`. Re-run alone before calling any of them a regression.

## Not checked by this gate
- The Mac app: no native run, no `npm run tauri build`. Every card's notes carry "Mac-only check" lines for the hand-test sheet (FIN-4).
- The size of the app with the Typst engine: not measured (only a debug build of the Rust side was made, 59 minutes the first time; TY-1 measures the app).
- WebKit: the browser suite is Chromium.

## The commit
One local commit, "0.6.0, wave 0: ...", never pushed, no credit line; its hash is in `COORDINATOR-LOG.md`. It stages exactly the 209 paths below, one by one: the file lists of the 56 approved board tasks (as far as a file was really changed), two files no task registered (`src/import/docxTestKit.test.ts` from WD-12 and `tests/rp-units.spec.ts-snapshots/rp-units-boundaries-darwin.json` from RP-1), and the gate's two records (this file and `notes/REPOINT-0.md`). Kept out: `team/`, `HANDOFF.md`, `AGENTS.md` (another session's change), `1/`, `graphify-out/`, the plan's own files (`PLAN*.md`, `CARDS.md`, `MODELS.md`, `IDEAS.md`, `COORDINATOR*.md`, the two briefs, `research/`, `tools/`), and the notes of the two cards still open (`notes/CB-20.md`, `notes/ED-7.md`).

```
docs/agent-work/2026-12-09-0.6.0/BASELINE.md
docs/agent-work/2026-12-09-0.6.0/notes/AP-0.md
docs/agent-work/2026-12-09-0.6.0/notes/AP-G.md
docs/agent-work/2026-12-09-0.6.0/notes/CB-15.md
docs/agent-work/2026-12-09-0.6.0/notes/CB-22.md
docs/agent-work/2026-12-09-0.6.0/notes/CB-5.md
docs/agent-work/2026-12-09-0.6.0/notes/CB-6.md
docs/agent-work/2026-12-09-0.6.0/notes/CB-8.md
docs/agent-work/2026-12-09-0.6.0/notes/CH-0.md
docs/agent-work/2026-12-09-0.6.0/notes/CH-F1.md
docs/agent-work/2026-12-09-0.6.0/notes/CH-F2.md
docs/agent-work/2026-12-09-0.6.0/notes/CH-Z1.md
docs/agent-work/2026-12-09-0.6.0/notes/ED-1.md
docs/agent-work/2026-12-09-0.6.0/notes/ED-11.md
docs/agent-work/2026-12-09-0.6.0/notes/ED-11b.md
docs/agent-work/2026-12-09-0.6.0/notes/ED-2.md
docs/agent-work/2026-12-09-0.6.0/notes/ED-3.md
docs/agent-work/2026-12-09-0.6.0/notes/ED-3b.md
docs/agent-work/2026-12-09-0.6.0/notes/ED-8.md
docs/agent-work/2026-12-09-0.6.0/notes/GATE-0.md
docs/agent-work/2026-12-09-0.6.0/notes/REPOINT-0.md
docs/agent-work/2026-12-09-0.6.0/notes/RP-1.md
docs/agent-work/2026-12-09-0.6.0/notes/RP-2.md
docs/agent-work/2026-12-09-0.6.0/notes/RP-3.md
docs/agent-work/2026-12-09-0.6.0/notes/RP-4.md
docs/agent-work/2026-12-09-0.6.0/notes/RP-5.md
docs/agent-work/2026-12-09-0.6.0/notes/RP-6.md
docs/agent-work/2026-12-09-0.6.0/notes/RP-7.md
docs/agent-work/2026-12-09-0.6.0/notes/RP-8.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-1.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-10a.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-10b.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-11.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-12.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-2.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-3.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-4.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-5a.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-5b.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-6a.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-6b.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-7a.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-7b.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-8.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-9a.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-9b.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-B.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-P.md
docs/agent-work/2026-12-09-0.6.0/notes/W0-R.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-12.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-13.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-14.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-15.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-16.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-17.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-18.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-19.md
docs/agent-work/2026-12-09-0.6.0/notes/WD-21.md
docs/dependency-licenses.json
package-lock.json
package.json
src-tauri/Cargo.lock
src-tauri/Cargo.toml
src-tauri/src/search.rs
src-tauri/src/store.rs
src-tauri/src/zotero.rs
src/App.tsx
src/Writer.tsx
src/app/EditorArea.tsx
src/app/FragmentAside.tsx
src/app/ReadSectionNav.tsx
src/app/ReadView.tsx
src/app/ResearchAside.tsx
src/app/Topbar.tsx
src/app/asideResizer.tsx
src/app/paletteCommands.ts
src/app/paletteRecents.test.ts
src/app/paletteRecents.ts
src/app/paneWriter.tsx
src/app/panes.test.ts
src/app/panes.ts
src/app/useCitations.test.ts
src/app/useCitations.ts
src/app/useGlobalKeys.ts
src/app/useGoals.ts
src/app/useProjectAssets.ts
src/app/writerBridge.test.ts
src/app/writerBridge.ts
src/components/WritingGoals.tsx
src/editor/FindBar.tsx
src/editor/documentEnds.test.ts
src/editor/documentEnds.ts
src/editor/extensions.ts
src/editor/find.test.ts
src/editor/find.ts
src/editor/pageMeasure.ts
src/editor/pagePlanner.ts
src/editor/pageSpacers.test.ts
src/editor/pageSpacers.ts
src/editor/pageUnits.test.ts
src/editor/pageUnits.ts
src/editor/pageUnitsCode.test.ts
src/editor/pageUnitsCode.ts
src/editor/pageUnitsList.test.ts
src/editor/pageUnitsList.ts
src/editor/pageUnitsQuote.test.ts
src/editor/pageUnitsQuote.ts
src/editor/pageUnitsTable.ts
src/editor/pagination.ts
src/editor/selectFootnoteMarker.ts
src/editor/useFootnoteNumbers.ts
src/export/__snapshots__/chicagoUnchanged.test.ts.snap
src/export/chicagoUnchanged.test.ts
src/export/document/index.ts
src/export/docx/index.ts
src/export/docx/page.ts
src/export/pageLabel.ts
src/export/pdf/index.ts
src/fileSize.test.ts
src/fileSizeBudget.json
src/goals.test.ts
src/goals.ts
src/import/docxBreaks.test.ts
src/import/docxChars.test.ts
src/import/docxEndnotes.test.ts
src/import/docxHeadings.test.ts
src/import/docxImport.ts
src/import/docxLists.test.ts
src/import/docxParagraphLook.test.ts
src/import/docxPicturePlace.test.ts
src/import/docxStyles.test.ts
src/import/docxStyles.ts
src/import/docxTestKit.test.ts
src/import/docxTestKit.ts
src/import/richImport.test.ts
src/layoutTraits.test.ts
src/layoutTraits.ts
src/library/Trash.tsx
src/library/trash.css
src/native/restore.test.ts
src/organization/findCore.test.ts
src/organization/findCore.ts
src/organization/replaceAll.test.ts
src/organization/replaceAll.ts
src/organization/sidebarCollections.test.ts
src/organization/sidebarCollections.ts
src/research/apa/data/SOURCE.md
src/research/apa/data/apa.csl
src/research/apa/data/locales-en-US.xml
src/research/chicago/book.ts
src/research/chicago/chapter.ts
src/research/chicago/conference.ts
src/research/chicago/csl.ts
src/research/chicago/finish.ts
src/research/chicago/fixtures/book.json
src/research/chicago/fixtures/chapter.json
src/research/chicago/fixtures/conference.json
src/research/chicago/fixtures/interview.json
src/research/chicago/fixtures/journal.json
src/research/chicago/fixtures/load.ts
src/research/chicago/fixtures/media.json
src/research/chicago/fixtures/names.json
src/research/chicago/fixtures/newspaper.json
src/research/chicago/fixtures/other.json
src/research/chicago/fixtures/report.json
src/research/chicago/fixtures/shape.test.ts
src/research/chicago/fixtures/thesis.json
src/research/chicago/fixtures/website.json
src/research/chicago/index.ts
src/research/chicago/interview.ts
src/research/chicago/journal.ts
src/research/chicago/lead.ts
src/research/chicago/manual.ts
src/research/chicago/media.ts
src/research/chicago/names.ts
src/research/chicago/newspaper.ts
src/research/chicago/other.ts
src/research/chicago/report.ts
src/research/chicago/text.ts
src/research/chicago/thesis.ts
src/research/chicago/types.ts
src/research/chicago/website.ts
src/research/citationStyle.test.ts
src/research/citationStyle.ts
src/research/citations.ts
src/research/pdfHolders.ts
src/research/showBibliography.test.ts
src/research/showBibliography.ts
src/settings/ShortcutsSettings.tsx
src/templateIdLiterals.test.ts
src/undo/stack.test.ts
src/undo/stack.ts
tests/cb-shortcuts-status.spec.ts
tests/cb-trash-look.spec.ts
tests/ed-doc-ends.spec.ts
tests/fp40-shots.spec.ts
tests/my-find.spec.ts
tests/my-multiselect-sidebar.spec.ts
tests/readme-shots.spec.ts
tests/rp-code.spec.ts
tests/rp-helpers.ts
tests/rp-lists.spec.ts
tests/rp-quotes.spec.ts
tests/rp-tables-probe.spec.ts
tests/rp-units.spec.ts
tests/rp-units.spec.ts-snapshots/rp-units-boundaries-darwin.json
tests/w0-assets.spec.ts
tests/w0-editor-area.spec.ts
tests/w0-palette-list.spec.ts
```
