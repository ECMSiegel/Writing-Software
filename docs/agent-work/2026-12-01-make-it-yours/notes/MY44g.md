# MY44g (T430, replaces T417 and T418) -- agent-0530, Claude Code (Sonnet)

## Part 1: PDF pane whose PDF is gone (defect 82)
- Change: src/split.ts new exported `pdfHolderIds(research)` (sources that still have a pdf, plus standalone pdfs). `prune()` is unchanged; App's `researchPdfHolderIds` now calls `pdfHolderIds`, so every prune call (open, delete entry, delete source) closes a pdf pane whose source lost its pdf. New useEffect in src/App.tsx (after the saveSplit effect) closes a right pdf pane whenever prune says it is gone (covers removing a PDF from a source while the pane is open). Plan difference: the rule sits in `pdfHolderIds` rather than inside `prune` itself, because prune only receives ids.
- Unit test (src/split.test.ts, "pdfHolderIds"): failed before (`pdfHolderIds` missing, 2 failed | 25 passed), after: `Tests 27 passed (27)`.
- No Playwright case for this part (no cheap existing split-view helper for a PDF source).

## Part 2: restore race (restoreVersion and restoreEntry)
- Failing first (tests/my-defects-app.spec.ts, typing is injected from inside the restore's own save via a patched localStorage.setItem):
  - whole version: `Expected substring: "Original words"  Received string: "Changed wordsZZ"` (the restore was lost and the old editor's text won).
  - passage (old code temporarily put back): `Received string: "OpeningNew passageClosiZZng"`.
- Fix (src/App.tsx):
  a. safety snapshot still first. restoreVersion now retakes it (up to 3 tries) if the project revision moved during the snapshot, else refuses with "Nothing was restored" (item e).
  b. `remountEditors()` (new, bumps `editorEpochRef` and the state in the same tick) runs right after the project is applied and BEFORE `await queue.flush()`, in both functions; all page/UI state is switched before the save too.
  c. renderWriter captures `mountEpoch`; onEdit returns early when `mountEpoch !== editorEpochRef.current`. The stale write happens in Writer.tsx onUpdate -> onEdit; the check is on the App side (Writer.tsx untouched).
  d. a failed save leaves the new editor mounted (restored text in memory, error banner via run(), the queue keeps the project for Retry); the old editor is never left.
- Undo stack: not edited. Restore moves the revision on, and `canUndo`/`undoLast` only act while the project revision equals the entry's `after`, so a restore invalidates it.
- Test limits: the second restore case only proves the typed edit cannot overwrite; the test types from inside the save, not via real keystrokes.

## Defect 74 (citation after block quote)
- tests/my-defects-app.spec.ts "a footnote inserted with the caret at the end of a block quotation stays inside the quote" PASSES against current code: insertFootnote lands inside the blockquote. NOT reproduced via the text-only footnote path (insertFootnote). insertResearchNote (quote notes with a source) not separately tested. No fix made.

## Checks
- `npx tsc -b`: clean (earlier a stray src/__scratch/s.test.ts from another agent errored, gone later).
- `npx vitest run src/split.test.ts src/undo`: 40 passed.
- Slot Playwright: see done note.
- Slot run (my-defects-app, my-undo, housekeeping, revisions, split-view): 22 passed, 30 failed. my-defects-app (3), housekeeping, revisions all pass. The 30 failures are in tests/split-view.spec.ts (waiting for `.is-continuous`, which is not in the DOM: the app now opens in Page view) and 3 ruler cases in tests/my-undo.spec.ts (margin 96 vs 120; ruler values). Not touched by this task: setup/selector mismatch from other tasks' changes. Not proven by a clean baseline run.
