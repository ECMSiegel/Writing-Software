# KB-7 notes (w1d-sonnet-r) -- CLAIMED

## What changed
- `src/components/ProjectSidebar.tsx`: the "Search project" input records `event.relatedTarget` on focus (`searchReturnTo`). Escape on an EMPTY field, with the sidebar pinned (`docked`) and no rows picked: stops the event and `focusByKey`s the recorded element if it is still in the document and outside the sidebar, else the first `.ProseMirror`. Non-empty Escape, unpinned sidebar and picked rows keep today's path.
- `tests/sidebar-search.spec.ts`: the test "Escape clears a non-empty query..." rewritten (title now "...the second Escape gives focus back to the writing"): click the editor, Cmd+K, type, Escape (empty, still focused), Escape again: editor focused, sidebar still shown. Overlay test untouched.

## Stop condition
"Another spec asserts the field keeps focus on an empty Escape": searched; the other Escape-on-empty-search specs (fp-small-defects 60) are the Projects page search, not this field. Not met.

## Fail-first (`KB-7-logs/failfirst.log`)
Untouched tree: `expect(editor).toBeFocused()` Expected: focused, Received: inactive; 1 failed, 8 skipped, 6 passed.

## Checks
- `npx tsc -b`: no output.
- GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files  3 passed (3)` / `Tests  33 passed (33)`.
- Test tsc (Decision 35) on tests/sidebar-search.spec.ts: no output.
- E2E (`KB-7-logs/after.log`), last lines:
```
  8 skipped
  26 passed (30.5s)
test-slot: 22:54:02 slot 2 released (KB-7) status=0
```
The 8 skipped are the same count the file showed on the untouched tree (fail-first run). No new case added (one rewritten); BASELINE count not compared by me.

## Document lines
design-system "Search": "Escape on an empty field gives focus back to where it was before (the writing, by default); with an unpinned sidebar it hides the sidebar as before."

## Mac-only check
Not run on the app. Steps: click in the text, Cmd+K, type a word, Escape twice: caret back in the writing, sidebar still shown.
