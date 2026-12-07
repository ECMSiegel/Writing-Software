# REVIEW-FABLE -- independent review of the final polish round

Date: 2026-12-07 | Reviewer: Claude Code / Fable 5.2 (independent, not on the board) | Read-only on source.
Reviewed: commits c952999 (W0), c5501c0 (W1), a59c73b (W2), b280302 (W3) and the uncommitted Wave 4 tree (T553 FP40, T554 FP41, T555 FP42, T556 FP4A) as it stood at about 18:10 UTC. FP43 (T557) was already editing `src/productName.test.ts`, `tests/readme-gallery.spec.ts` and `docs/evidence/readme` while I read; those in-flight edits are not judged here.

## Verdict

**READY FOR FP43.** Status of the round stays CLAIMED.

Nothing I found changes saved data, hides a failing test, or leaves a committed wave unable to stand alone. Two document lines are wrong about the app (finding 1) and should be fixed before the build, because one of them is on the owner's hand-test sheet. The rest are small FP43 to-dos.

What I ran myself (2026-12-07):
- `npx tsc -b`: no errors.
- `npm test`: 194 files, 2703 passed, 1 skipped (the env-gated fixture writer in `src/beforeRename.test.ts`).
- `npm test -- src/layoutPrimitives.test.ts`: 3 passed.
- Browser, through the slot (log `node_modules/.cache/personal-word-beta/fp/FABLE/run1.log`): `fp-settings-popover`, `fp-export-popover`, `fp-version-pages`, `fp-note-peek`, `fp-modal-frame`, `my-projects-extras`, `my-trash-open`, `my-trash-sweep`, `my-updates`, `appearance`: 76 passed, 1 skipped (the env-gated FP42 pictures), 0 failed.
- Not run by me: cargo, the full browser suite, PARITY, the native app. GATE4 owns those.

## The two rulings asked for

**A. `docs/changelog.md:1` "# Personal Word changelog": rename it** to `# Writing Software changelog`.
- Nothing reads line 1. `src/updates/changelog.ts` only cuts `## <version>` sections out of the file; no test, script or workflow matches the title (searched `src`, `scripts`, `tests`, `.github`).
- It is a live title, not history. The plan's Definition of done says the app's documents say "Writing Software"; FP41's grep let the whole file through only because the file holds real history below the title.
- Keep `docs/changelog.md:9` ("Personal Word is now Writing Software ...") and every older section as they are. `src/updates/changelog.test.ts:55` and `tests/my-updates.spec.ts:37` depend on line 9, not line 1.

**B. Extending `src/productName.test.ts` to scan `.github`: agreed, and it is already in the tree** (`src/productName.test.ts:24-29`, `TEXT_FILE` includes `yml`).
- Coverage is complete today: `.github` holds four files, all `.yml` (`ISSUE_TEMPLATE/bug_report.yml`, `feature_request.yml`, `workflows/ci.yml`, `release.yml`).
- It can fail: `git show b280302:.github/workflows/release.yml` has one line matching the test's pattern, so the scan would have caught the miss the FP40 review found by hand. FP43 should still record one doctored-copy failure in its notes (workspace rule: a new check is shown to fail).
- One gap to close in the same edit: see finding 3.

## Findings, by severity

### 1. Medium -- two documents say Restore "asks"; it does not
- `docs/user-guide.md:11`: "**Restore this version** asks first."
- `docs/agent-work/2026-12-05-final-polish/HANDTEST.md:87` (line 2.21): "Restore asks as before."
- Evidence: `restoreVersion` (`src/App.tsx:1683`) takes the safety snapshot and restores with no question; `tests/fp-version-pages.spec.ts:58-59` clicks the button and expects the old text at once (passes). It never asked before either: at a59c73b the old dialog's button called `onRestoreVersion`, which `src/App.tsx:2563` set to `() => restoreVersion()`. The user guide at b280302 did not have the sentence; FP41 added it. The plan card (FP3C step 1, "Restore asks as today") carried the mistake in.
- Why it matters: the owner would mark hand-test 2.21 as failed for behaviour that did not change.
- Smallest fix: user-guide: "... **Restore this version** restores at once and keeps a safety snapshot of your current writing first." HANDTEST 2.21: "Restore restores at once; a 'Before restoring ...' snapshot appears in History."

### 2. Low -- `docs/changelog.md:1` still carries the old name
See ruling A. One line.

### 3. Low -- the product-name guard misses the hyphenated and joined forms
- Part (a) of `src/productName.test.ts` (line 32 when I read it; FP43 is editing the file) tests `/personal\s+word/i` only. It would not catch `ECMSiegel/Personal-Word` (the exact miss the plan recorded for `CHANGE_LOG_URL`, PLAN.md FP40 "Added" note) or `PersonalWord/0.1` (the old look-up user agent).
- Today's tree is clean: a search of `src`, `src-tauri`, `scripts`, `.github`, `index.html`, `package.json` and the four root documents for those forms finds only saved-data names and the fixture title.
- Smallest fix: in part (a) also fail on the case-sensitive pattern `/Personal-Word|PersonalWord/` (the saved-data names are all lower case, so they do not match).

### 4. Low -- `tests/fp40-shots.spec.ts` is stale after FP42
- `:30` and `:37` expect "Writing Software 0.4.0"; the version is 0.5.0. `:48` reads `node_modules/.cache/personal-word-beta/fp/FP40/menu-app.json`, which nothing writes (already on the coordinator's cleanup list).
- It is skipped unless `FP40_SHOTS=1`, so the gate is not affected.
- Smallest fix: read the version from `package.json` in the two lines, or drop the spec once its pictures are filed.

### 5. Low -- the Export popover's four controls have a keyboard path nobody tested
- `src/export/ExportMenu.tsx:68-72` puts first focus on the first export row; `:147` wraps ArrowUp from the first row to the last. The controls (Font size, Line spacing, First-line indent, Include bibliography) sit above the rows, so the keyboard reaches them only with Shift+Tab. That works by DOM order, but no spec presses it: `tests/fp-export-popover.spec.ts:88-133` uses the mouse for the controls, and `tests/w9-export-menu.spec.ts:51-68` covers only the rows and the focus return.
- Also worth knowing: the popover is `role="menu"` and holds a number box and two checkboxes, which a screen reader may announce oddly.
- Smallest fix: one case in `fp-export-popover.spec.ts` (open with Cmd+Shift+E, Shift+Tab lands on "Include bibliography", Space toggles it, Tab past the last row closes the popover) and one hand-test line. Not a blocker.

### 6. Low -- in the Read view the note peek is pointer-only
- `src/actions/defs/notePeek.ts` is `where: "editor"` and works from the caret; the Read view has no caret. AGENTS.md says every hover interaction has keyboard access.
- The note itself is still reachable (Read lists the notes at the end), and the plan card asked only for the caret action.
- Smallest fix: one sentence in `docs/limitations.md` under the note-peek entry. No code.

### 7. Low -- small wording slips in the Wave 4 documents
- `docs/changelog.md:27`: "Projects set aside for the Trash" -> "Projects moved to Recently deleted".
- `docs/changelog.md:24`: "The bottom rows float with one heading style and one panel surface" does not say what FP38 did. Suggested: "In floating mode the bottom rows sit at the bottom of the window; the project title and panel headings share one style; docked panels use the sidebar's surface."
- `docs/user-guide.md:90`: "untick **Show** to hide it": the visible word "Show" went in FP21 (`src/toolbar/CustomiseToolbar.tsx:60` keeps it only as the checkbox's accessible name). Suggested: "untick its box to hide it".
- `docs/user-guide.md:181`: "Writing Software 0.1.1 is **beta**": an old sentence renamed mechanically; the version is 0.5.0. Suggested: drop the number or say "The 0.1.1 beta gate (under the app's earlier name) ...".
- `HANDTEST.md` [old 9] names the two Launch choices "Projects page, Open tabs"; the labels are "Show the Projects page" and "Reopen the last project and its tabs" (`src/settings/defs/launch.ts:20-21`).
- Comments only: `src/app/setAside.ts:1-4` and `src/app/overlays/BackupTimer.tsx:62, :108` still say "Trash" for the app's own list.

### 8. Note for the Wave 4 commit
Untracked files the commit must name, or the tree will not build or test from a clean checkout: `src/components/LogoMark.tsx` (imported by `ProjectLibrary.tsx`), `src/productName.test.ts`, `src/beforeRename.test.ts`, `tests/fixtures/before-rename/` (7 files), `tests/fp40-shots.spec.ts`, `docs/agent-work/2026-12-05-final-polish/HANDTEST.md`, `notes/FP40.md`, `FP41.md`, `FP42.md`, `FP42-highlights-draft.md`, `FP4A.md`, `old-icon/`. Modified outside the cards' lists: `src/components/scrollspy.css` and the three `.github` files. `scripts/__pycache__/` is untracked and not in `.gitignore`: leave it out.

## The six areas the brief named

**(a) Saved-data names: unchanged. PASS.**
- Method: every distinct `com.folio.*`, `folio.*`, `folio:*`, `personal-word.*`, `personal-word:*`, `personal-word-*`, `.personal-word*`, `personalword`, `.pw*`, `FOLIO_*` and `folio_lib` token in the non-test files of `src`, `src-tauri`, `scripts`, `index.html` and `package.json`, counted at c952999 and in the working tree: 95 distinct tokens on both sides. Differences, all intended:
  - gone: `personal-word.resume` (FP14; no longer read, never removed from storage), `personal-word.views.` (FP37; same), `personal-word:setup-notice` (a window event inside the page, not a native event; its one listener and one constant went in FP32);
  - new: `personal-word.migrated.systemFont` (FP24 marker), `personal-word.shortcuts.openGroups` (FP33), `personal-word:peek-note` (FP3D, a window event);
  - `folio.workspace.interfaceFont` 2 -> 3 uses (the migration reads the same key).
- No new `removeItem` on a retired key: the round added no `removeItem` call to any non-test file under `src`.
- `src-tauri` across the whole round: only the FP40 strings, the icons, the notices file and the version. `Info.plist` (scheme `personalword`, `com.folio.writing.link`), `tauri.conf.json` identifier, `Cargo.toml` names `folio` / `folio_lib`, `smoke.rs`: untouched.
- The renamed strings are messages only (`src/model.ts:168`, `src-tauri/src/store.rs:192`, `lib.rs:235`, the setup, look, template and key-set refusals). Nothing compares them on read except their own tests and `scripts/native-reliability.py:1076`, changed together. The `format` markers are untouched.
- `src/save-queue.ts`, `src/storage.ts`, `src/projectArchive.ts`, `src/undo/` did not change in the round; `src/model.ts` changed one message.
- Lock files: version lines only (`package-lock.json` two, `Cargo.lock` one).
- The export fixture title "Personal Word export fixture" and its snapshot are intact.
- Limit of this evidence: that WebKit keeps the owner's preferences by identifier and not by app name is still inferred; hand-test line 0 is the only check.

**(b) Keyboard and light/dark on the five surfaces: real, with two gaps (findings 5 and 6).**
- Settings popover: Escape closes and focus returns to the Settings button (`fp-settings-popover.spec.ts:57-62`); `ModalFrame` traps Tab and puts the X last (`src/app/ProjectDialogs.tsx:37-49`).
- Export popover: arrows, Home/End, Escape and focus return are in `w9-export-menu.spec.ts:51-68`; the controls: finding 5.
- Recently deleted: a `ModalFrame`; Restore and Delete now are plain buttons inside the trap. No spec drives them from the keyboard, but there is nothing custom to break.
- Version pages: Back and Restore are plain buttons; the specs prove they are clickable at 900, 1280 and 1600 and that a look changes no revision (`fp-version-pages.spec.ts:26-63, :105-123`).
- Note peek: palette action then Escape (`fp-note-peek.spec.ts:107-117`), typing closes it and the letter lands (`:95-105`).
- Dark: every dark case is a picture, none asserts a computed colour. I looked at five dark pictures from my own run (Export, note peek, version page, Recently deleted, Settings at 900): all use the dark surfaces and readable text. A search of the CSS and TSX lines added in the round finds no hard-coded colour (one `defaultValue="#000000"` on a hidden colour input). I accept pictures as the evidence here.

**(c) Spacing budget: went down. PASS, with one thing for the owner.**
- Totals: 289 before the round, 288 after W1, 272 after W3, 272 now. No existing file rose: `styles.css` 106 -> 105 -> 90, `research.css` 55 -> 53, `library.css` 12 -> 11, `fragments.css` 4 -> 3.
- New files at 0: `modal-frame.css`, `checkbox-list-row.css`, `note-peek.css`.
- New file not at 0: `src/settings/settings-dialog.css` entered at 3 (the dialog's fixed height, plus a margin and padding pair that gives focus rings room). The checklist's rule 1 says a new file enters at 0. The FP30 reviewer accepted it because the total fell (`notes/FP30.md:52`). It is an exception to a written interface rule and the owner has not seen it.
- No dodge found: no inline spacing in new TSX (the Research rail's `style={{ height }}` is a measured size), and the one new transparent border (`src/components/floating.css:93`) hides an existing line rather than making room.

**(d) Tests weakened to pass: none hidden. Each change that loosens or removes a check:**
| Change | Justification | My view |
|---|---|---|
| `tests/w9-research-panel.spec.ts:15` bound 700 -> 720 | ruling "W9 Cite-here distance bound is 720 px": the rail gutter wraps one more line | accepted; the ruling forbids raising it again |
| `tests/fixtures/popover-baseline-rects.json` (Editor zoom +2, Paragraph style width and +2, Font family 232 -> 266, Page setup x and width) | FP24 font change, the new "System" row, FP25d's 2 px fix (`notes/FP24.md:46`, `notes/FP25d.md:6`) | accepted |
| `tests/my-menu-scroll.spec.ts` window 420 -> 340 px | FP25 lets a menu use the window; the spec gained a covered-row check and a bottom-inside-window check | stronger than before |
| `tests/layout-invariants.spec.ts` T2, T3, T6, T11 | card view gone (FP37), flat prose rows (FP3A), no bottom Close in Settings (FP22) | follows the product |
| `tests/my-page-setup.spec.ts` lost the export-margins half; `tests/w9-export-menu.spec.ts` lost "Export settings..." | FP34 removed those controls | follows the product |
| Deleted: `tests/w9-cards.spec.ts`, cases in `my-shell`, `my-toolbar`, `my-typing`, `scrollspy`; `src/app/resume.test.ts` | FP37, FP14, FP16 removed the features | follows the product |
| PARITY baseline re-recorded at gates 2 and 3 | ruling on FP24's font; old baselines kept in `fp/parity-before-wave2/` and `-wave3/` | accepted; PARITY therefore proves "no unplanned change inside a wave", not across the round |
| Skips added | five, all behind an environment switch: `fp-parity` (FP_PARITY), FP39 shots, FP42 shots, `tests/fp40-shots.spec.ts` (FP40_SHOTS), and the fixture writer in `src/beforeRename.test.ts` (WRITE_BEFORE_RENAME) | fine |
| `.dialog-close` added to the hover exclusion lists in `src/styles.css` (coordinator, after FP22) | the X is an icon-only button that grows through `icon-magnify.css`, so it must not also take the text rule (checklist rule 3) | follows the rule |
| Guard `src/testEvidence.test.ts` skips comment lines and reads only `tests/*.ts`, not `tests/helpers/` | ruling "FP01 guard skips comment lines"; I checked `tests/helpers/*.ts`: no `docs/` path | fine; widen to sub-folders if a helper ever saves pictures |
| Guard `src/nativeControls.test.ts` has no exemption list beyond `src/components/controls/` | Decision 5; `type="number"` (Export's Font size) is outside its list by design | fine |
- Gone as claimed: no `|| true`, `.fixme`, `.only`, `.soft` or `retries` anywhere in the round's test changes; the FP3D `|| true` and the two `test.fixme` lines in `fp-export-popover.spec.ts` are not in the tree.
- `playwright.config.ts` and the vitest config did not change. The older guard tests were not edited at all in the round: `src/layoutPrimitives.test.ts` (so the budget is counted the way it was), `designTokens`, `hoverEmphasis`, `palette`, `motion`, and `tests/hover-helpers.ts`.
- The deleted `src/app/resume.test.ts` held the checks that the launch choice still writes "true" or "false" to `personal-word.restoreTabs`; those live on in `src/settings/launch.test.ts:25-27` and `src/settings/store.test.ts:37-38`.

**(e) Documents against the code: match, apart from findings 1, 2 and 7.**
- Checked and correct: the six Settings tabs and the group names the user guide cites (My setup, Caret and selection, Sidebar, Bottom rows, This document > Type / Page numbers and notes / Contents); the Export popover's contents and order; the Recently deleted wording; the peek widths 1470 and 1200 (limitations, user guide, hand-test 2b.3); the 0.5.0 Highlights (seven lines, the card's order, read back by `changelog.test.ts`); the 0.4.0 pairing 9 / 18 / 77 / 85 against `HANDTEST-RESULTS.md:23, :35, :106, :120`; version 0.5.0 in all five files; README links and clone line; AGENTS.md's reversed rules.
- FP41's name grep ("personal word" in the root documents and `docs/*.md`) prints only lines in the four history files. The feature-word grep (card view, Selection bar, Resume where, Every project, Move to Trash, Page tab, Sidebar tab) still prints lines in `docs/user-guide.md:70`, `docs/limitations.md:62` and `docs/design-system.md:10, :12, :39, :217, :435, :443`; I read each, and every one says the thing is gone or names the old state as history.

**(f) What the OWNER LOOK list in HANDOFF misses**
1. Restore on a version page acts at once, with no question (finding 1). The owner may want a confirm now that the button sits on a full page.
2. The note peek never shows in a window under about 1470 px wide with the sidebar docked. A full-screen window on a 1440 px wide display is too narrow, so on a smaller MacBook it shows only with the sidebar hidden.
3. The Dock icon colour choices changed with the new icon: each variant is now two colours and the old accent colour is gone (ruling "Dock icon colours after the rename").
4. The version page carries two grey explanatory lines ("Read-only. Restoring keeps ..." and the comparison's "Added text is underlined ..."); the owner cut grey help text elsewhere this round.
5. Export popover from the keyboard (finding 5).
6. `settings-dialog.css` entered the spacing budget at 3 (area c).
7. HANDOFF records as a plain note, not as an owner item: clicking a Shortcuts group heading while searching changes which groups are remembered as open.

## Fine as is
- The rename touched only text a person reads; every name in Decision 16 is where it was, and `src/productName.test.ts` part (b) pins 30 of them.
- Files saved before the rename load after it (`src/beforeRename.test.ts`, six kinds and the link; passes).
- Retired ids: `launch.ts` reads a stored "resume" as "projects" without rewriting it; `setupFile.ts:40-66` drops `typing.smart` and `toolbar.mode` only when their value is valid and still refuses any other unknown id.
- `migrateInterfaceFont` runs once behind its marker and compares the raw stored stack, which is how `registry.ts` stores it.
- FP11's skip is scoped to an id that had a tab, and a re-opened project clears a stale mark (`BackupTimer.tsx:63-66, :108-109`).
- Restore keeps its safety snapshot and its three-try check (`src/App.tsx:1683-1720`), unchanged by FP3C.
- The committed waves stand alone: nothing committed imports an untracked file.
- The `.github` scan and the update-check address (`src/updates/check.ts`, `CHANGE_LOG_URL`) point at `ECMSiegel/Writing-Software`; `origin` does too; nothing pushed; `owner-shots` is not in any unpushed commit.
- Release scripts expect `Writing Software.app` with the program `folio` inside, which is what `release.yml:139` passes.
- No user-visible "Trash" string is left for the app's own list in `src` or `src-tauri/src`.

## For the owner
1. Approve or change the 0.5.0 Highlights (`docs/changelog.md:7-15`); they ship as drafted otherwise.
2. Hand-test line 0 is the only proof that settings, looks, fonts and shortcuts carry over to the renamed app. Do it first, and keep the old app until it passes.
3. Decide: should "Restore this version" ask before restoring? Today it restores at once and keeps a safety snapshot.
4. Decide: is a note peek that needs a window about 1470 px wide (sidebar docked) acceptable, or should it be allowed in a narrower margin?
5. Say yes or no to the one new spacing exception (`settings-dialog.css` at 3).
6. Look at the Dock icon colour choices with the new icon.
7. The items in HANDOFF's OWNER LOOK notes (ten mentions in the state line) still stand; this review adds the seven under (f).
8. Before any push: the rename of line 1 of the change log (ruling A), and the two "asks" lines (finding 1).
