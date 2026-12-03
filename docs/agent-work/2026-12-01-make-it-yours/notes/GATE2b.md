# GATE2b (T481): make the language-views footnote test's setup reliable

## What changed (tests/my-language-views.spec.ts only)
- Setup no longer uses Home plus 17 ArrowRight presses. It calls the existing `select(editor, 18)` helper from
  `tests/pages-helpers.ts` (the same helper pages.spec.ts uses). Position 18 is the end of "Alpha beta gamma."
  (the paragraph opens at 0 and its text starts at 1).
- New assertion before Views is opened: the text in front of the footnote marker must be exactly "Alpha beta gamma."
  (measured with a DOM Range from the editor start to the marker). Message: "the footnote marker must sit right after
  'gamma.' before Views is opened".
- All existing assertions are unchanged ("Zeta eta theta.", "Delta epsilon.", "Alpha beta gamma." selection, and the
  editor innerHTML equality).

## Fail-first
Temporarily set the position to 17 (caret before the period). Run on a slot build:
```
Error: the footnote marker must sit right after 'gamma.' before Views is opened
Expected: "Alpha beta gamma."
Received: "Alpha beta gamma"
1 failed  (my-language-views.spec.ts:86 ...)
```
Position restored to 18 by hand afterwards. Log: node_modules/.cache/personal-word-beta/T481-failfirst.log

## Proof runs (slot 2, log: node_modules/.cache/personal-word-beta/T481-final.log)
- Runs 1-4: `tests/my-language-views.spec.ts` alone: 11 passed (47.3s), 11 passed (49.9s), 11 passed (37.4s), 11 passed (32.8s).
- Run 5 (with --workers 3, alongside layout-invariants and writing-aids): 65 passed (2.7m).
- `slot . released` status=0, RUN_EXIT=0.
- `npx tsc -b`: exit 0 (log: node_modules/.cache/personal-word-beta/T481-tsc.log).

## Plan differences
- The brief's "Decision"/plan text suggested setTextSelection; the existing `select` helper does that and also waits for
  DOM focus and selection, so it was used instead of a raw command.
- Test title is unchanged; no other file in tests/ or src/ mentions it.

## Screenshots
None (no visible change).

## Opus review, 2026-12-02
APPROVED. Only tests/my-language-views.spec.ts changed for this task (the file is new this wave, so it is untracked; no file under src/ was touched for it). The test at line 86 now places the caret with `select(editor, 18)` from tests/pages-helpers.ts. That helper uses the editor's own `el.editor` handle on the built app's DOM element, with no import from /src, and it waits for focus. Every earlier assertion is still there: "Zeta eta theta.", "Delta epsilon.", the first sentence (toContain "Alpha beta gamma."), and the check that the editor's innerHTML is unchanged. The new assertion (the text before the marker is "Alpha beta gamma.", with a message) runs before Views opens. The worker's fail-first log shows it failing clearly at position 17 (Received "Alpha beta gamma"). Reviewer runs: the spec file alone twice through scripts/test-slot.sh gave 11 passed (29.0s) and 11 passed (57.7s), slot released status=0 (log node_modules/.cache/personal-word-beta/T481-review.log). Plan difference (using the select helper instead of a raw setTextSelection): accepted. No required changes.
