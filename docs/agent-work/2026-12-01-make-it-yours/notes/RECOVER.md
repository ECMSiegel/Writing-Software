# RECOVER (T434) -- restore work wiped at about 19:36 EST, 2026-12-01

Agent: agent-5f41 (Claude Code, Opus worker). Coordinator: agent-9ea2.

Method: for each file, three-way compare of `git show HEAD:<file>`, `revert-recovery/snapshot-1534/<file>` and the live file. The HEAD->snapshot patch was applied with `patch` onto a scratchpad copy of the live file (so T373's changes stay). Each merged file was copied next to its target as `<file>.recover-tmp` and moved into place in one step, only after `cmp` showed the live file still matched `revert-recovery/current/` (no edits by agent-b0eb since the copy). All four matched at about 23:20 EST.

## Per file

### 1. src/Writer.tsx -- restored
- Lost: 59 of the 66 lines the 15:34 snapshot added over HEAD.
- Restored from snapshot-1534 (patch applied cleanly, no overlap with T373's hunks):
  - T359 MY12: `configuredToolbarOrder/OverflowOrder/AlwaysVisible` per render from `toolbar.order`/`toolbar.hidden`; `toolbar.mode` (full bar vs `SelectionBar`); re-measure deps; More menu closes after a row action (`if (inMore) setPanel(null)` and the `onClickCapture` wrapper). CustomiseToolbar is used from Settings, not from Writer.tsx (never in Writer at 15:34 either).
  - T366 MY19: `documentExtensions({ smart: smartTyping })`, deps `[smartTyping]` on the extensions memo and on `useEditor`, `initialContentRef.current = content` in onUpdate.
  - T375 MY28: `CellSelection` import; right-click keeps an existing CellSelection.
  - T362 MY15 (edit A): handleKeyDown swallows the default key of a rebound editor action (`parseChord`/`sameChord`/`allActions`).
  - T386 MY39 (edit C): `hidesBar` requires `focus.hideToolbar`.
  - T419 (edit B): `"--paper-zoom": layout.zoom / 100` in pageVars.
- Restored after 15:34 (not in the snapshot): T362's Strikethrough hint, both lines now exactly `hintForLabel(label)` (no hard-coded "⇧⌘S" fallback). Source: MY15.md review item 2 and T362 board log 22:44 UTC "removed Writer Strikethrough fallback".
- Kept: T373's whole change (35+/25-): `exportMarginsFromScreen` sync in setLayout (owner ruling, edited after 22:40), `shownMargins` per edge, 48 px minimum, per-edge drag/keys, `--page-margin-{top,right,bottom,left}`, slider labels "Adjust left page margin" / "Adjust right page margin", no `margin` prop to PageLabels/side ruler. Check: merged vs snapshot = exactly T373's 35+/25-; merged vs pre-restore = exactly the snapshot's 67+/25- (+ hint fix).
- Focus counts unchanged: `e.detail > 0` 10 (Writer 1 + toolbar 9), `editor.view.focus()` 14 (Writer 1 + toolbar 13).
- Searched for other post-15:34 Writer edits: notes files that mention Writer.tsx and board logs of T359, T362, T366, T375, T386, T419, T429, T387, T374, T425. Found none that landed: T425 (`togglePageView`) and T374 (`noteAreaLabel`, `footnoteNumbersForSection`) never reached Writer.tsx (blocked on reservations; grep finds nothing). T387's follow-up (remove Writer-local prose rules state) was never made. No newer Writer.tsx copy was found in the cache. NOT certain: if any agent edited Writer.tsx between 15:34 and 19:36 without writing it in notes or the board, it is lost. Owners of T359/T362/T366/T375/T386/T419 should re-check their lines.

### 2. src/editor/editor.css -- restored
- Lost: T419's three lines. Restored from the snapshot: `.is-paged` padding `16px calc(16px * max(1, var(--paper-zoom, 1)))`; `.is-paged .ruler-strip` margin `0 calc(-16px * ...)`, padding `0 calc(16px * ...)`. T373's four-side padding lines kept. Not touched by anyone after the wipe (mtime 19:37).

### 3. src/editor/formatting.test.ts -- restored
- Lost: the MY24 block (imports `TextFormat` and `./colours`, describe "text colour and highlight (MY24)", 5 tests). Restored from the snapshot. T373's "uses all four page margins for content geometry" kept.

### 4. tests/ruler.spec.ts -- 2 lines restored, 1 superseded
- The three snapshot lines: (a, b) in `setRuler`, open "More formatting" when Ruler and Page setup are folded into More: LOST, restored. (c) after Cmd+Z the margin is expected back at 120 px (undo task MY11/T358 change): SUPERSEDED, not restored: T373's rewrite already expects `--page-margin-left` "120px" after the undo, the same meaning on its per-edge variable.
- T373's later edits (savedProject `documentSettings.margins`, tied export margin assertion, Prettier over the file) kept.
- Not certain who wrote (a, b): no notes file names them. They only act when More is visible.

### 5. src/shortcuts/shortcuts.test.ts -- unchanged (legitimate later version)
- mtime 17:25, before the wipe: the wipe never touched it. The "missing" snapshot lines were reformatted by Prettier in the later T362 rework. Present: both MY15 repair tests, the renamed snapshot test (Option+Cmd+S snapshot, Shift+Cmd+S strikethrough), the property test "keeps a deterministic sequence of changes valid". Both T353 guard tests equal HEAD under `git diff -w` apart from line wrapping.

## Wider check
For every tracked file T373 lists, and then for every tracked file under src, tests, docs, src-tauri/src: lines in (MY11-ff 15:34 copy minus HEAD) that are absent now. Only the four files above lost most of them. `src/editor/formatting.ts` and `src/export/pdf/index.ts` each show 1 "lost" line, but both are T373's own rewrite of that line (four margins) or Prettier wrapping, not a wipe. `docs/limitations.md` and `src-tauri/src/printing.rs` have no 15:34 copy, so they could not be checked.

## Checks
- `npx tsc -b`: exit 0.
- `npx vitest run src/editor src/toolbar src/shortcuts src/actions src/layoutPrimitives.test.ts`: 27 files, 358 passed, 4 failed. 3 failures are src/actions/pageView.test.ts (T425's blocked fail-first test, not this task). 1 is layoutPrimitives: "src/styles.css: 108 spacing declarations, budget 106" -- styles.css is not one of the five files (mtime 19:41, another task); not this recovery.
- Browser runs: see below.

## State at handoff
- All four restorations are in the tree; shortcuts.test.ts left unchanged on purpose.
- Browser runs were queued in the background but had not finished when this agent had to stop: logs node_modules/.cache/personal-word-beta/RECOVER-1.log (my-toolbar, my-typing, my-keys-writer, my-focus, my-tables, my-defects-ruler) and RECOVER-2.log (my-defaults, writing-aids, ruler, my-format, features, my-page-setup). Next agent: read both logs end to end and record the results here. Classify each failure as lost work not restored, T373's unfinished margins work, or something else, then `done T434`.

## Browser results (arrived after the handoff; recorded by agent-5f41)
- Run 1 (my-toolbar, my-typing, my-keys-writer, my-focus, my-tables, my-defects-ruler): 35 passed, 6 skipped, 0 failed (RECOVER-1.log). This covers the restored Writer.tsx work: toolbar registry and selection bar, smart typing, old key swallowed, focus toolbar, table right-click, side-ruler zoom padding.
- Run 2 (my-defaults, writing-aids, ruler, my-format, features, my-page-setup): 43 passed, 31 failed (RECOVER-2.log). NOT a clean result, and NOT judged to be lost work:
  - 19 failures are `.editor-viewport` staying `is-paged` after the Page view button is clicked (ruler.spec continuous cases, features :123, and others). Cause (inferred, strong): `src/toolbar/groups/view.tsx` was rewritten at 23:27:16, the moment this run's build began (slot taken 23:27:11). The button now calls `runAction("view.pageView", ctx)`, `src/actions/defs/view.ts` and `src/App.tsx` are also newer, and Writer.tsx has no `togglePageView` writer command. So the button does nothing. That is T425 (MY63) work in progress by an unregistered editor (`team.py owner src/toolbar/groups/view.tsx` = unowned), not this recovery. T425 will also need a Writer.tsx line (MY63.md items 2-4).
  - 6 writing-aids failures: the Formatting toolbar opacity is "1" where "0" is expected (focus toolbar hidden), plus one focus-dim toggle case. my-focus.spec passed in run 1 on the same restored hidesBar line. Unclassified: re-run writing-aids alone once view.tsx/App.tsx settle.
  - The ruler undo case expected 120px and got 126px; the my-page-setup "Link margins" case was unchecked where checked was expected. Probably T373's unfinished margins work, or the same Page view breakage. Unclassified.
- Next: when T425's view.tsx/App.tsx edit is finished, rebuild and re-run run 2 (alone for any parallel-only failure) before `done T434`.

## Run 2 repeated, 2026-12-02 (agent-4dc0)

- Spec list (same six as run 2 in the handoff): tests/my-defaults.spec.ts, tests/writing-aids.spec.ts, tests/ruler.spec.ts, tests/my-format.spec.ts, tests/features.spec.ts, tests/my-page-setup.spec.ts. Run in test slot 1 after `npx vite build --outDir dist` (PLAYWRIGHT_PREVIEW=1, PLAYWRIGHT_PORT=1420), output in node_modules/.cache/personal-word-beta/RECOVER-run2-out, log node_modules/.cache/personal-word-beta/RECOVER-run2-repeat.log.
- Result: 76 passed, 0 failed, 0 skipped (3.4 min). The 31 failures of the earlier run 2 did not recur. The earlier cause (Page view button broken while view.tsx was mid-edit) is no longer present.
- Failure table: none. Nothing to assign to other owners and no failure needed a single-test re-run.
- `npx tsc -b`: exit 0.
- `npx vitest run src/editor src/toolbar src/actions`: 26 files, 348 passed, 0 failed.
- Marker counts in src/Writer.tsx: SelectionBar 2, smartTyping 5, CellSelection 2, focusHidesToolbar 2, paper-zoom 1, sameChord 2, exportMarginsFromScreen 3, togglePageView 2.
- Lost work from the four restored files: no. No failure points at lost work. All six specs pass, and the restored Writer.tsx, editor.css, formatting.test.ts and ruler.spec.ts lines are exercised by the passing tests.
- Unexplained: none. T434 marked done for review.
