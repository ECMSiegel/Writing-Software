# ED-11b -- the Cmd+Home / Cmd+End spec waits for the caret (T648, opus-repair-b4)
Status: CLAIMED (Chromium, test-only change; no product code touched).

## Cause (test timing, not a product defect)
- The failure (coordinator's three-worker run, `v6/pregate-logs/e2e.log`): `tests/ed-doc-ends.spec.ts` "Shift+Cmd+End selects ..." got anchor P0, expected P30, although the spec had already polled that the page's selection was in P30.
- `src/editor/documentEnds.ts` grows the Shift selection from the editor's own state (`state.selection.$anchor`), not from the page's selection. A click moves the page's selection first; the editor takes it over a moment later. The old wait looked only at the page's selection, so under load the key could arrive in between and grow from the editor's old place (the document start after the reload).
- Looked for a late reset instead (read only): no `autofocus`, `focus("start")` or `setContent` runs on a normal mount or a page-view toggle (`focus("start")` in `src/App.tsx` only runs for a pending comment jump). So: lag, not reset.

## What changed (tests/ed-doc-ends.spec.ts only)
- New helper `caretSettledIn(page, label)`: one `expect.poll` over the page's focus paragraph AND the editor's state (anchor paragraph, head paragraph, selection empty, editor focused), `toEqual` all five. It replaces the two page-only polls (after the first click in `openLongDocument`, and after the second click before Shift+Cmd+Home). No assertion was changed or loosened; no fixed sleep; no retry around the click.
- Cmd+Home in test 1 and Cmd+End in test 1 do not depend on where the caret was; the line after Cmd+End already asserts the state Cmd+Home follows.

## Fail-first (lag shown directly)
A temporary third test (removed again by hand) clicked P40 after the caret had settled in P30 and read both selections at once, with no wait. Run in a slot, `--repeat-each 10 --workers 3` with `tests/my-undo.spec.ts` (log `node_modules/.cache/personal-word-beta/v6/ED-11b-logs/e2e-probe.log`):
```
  ✘   57 tests/ed-doc-ends.spec.ts:87:1 › PROBE: right after a click the page and the editor agree on the caret (2.4s)
      Object {
    -   "anchor": "P40",
    +   "anchor": "P30",
        "dom": "P40",
      }
  1 failed
  189 passed (3.8m)
```
The page said P40 while the editor still held P30: exactly the state the old page-only poll let through. In the same run both real tests (with the new wait) passed 10 of 10 each.

## Acceptance
- E2E(`tests/ed-doc-ends.spec.ts tests/my-undo.spec.ts`) with `--repeat-each 10 --workers 3`: `180 passed (4.8m)`, none failed, none skipped (`test-slot: 11:01:55 slot 2 released (T648) status=0`); both ed-doc-ends tests 10 of 10 each (lines :60 and :72), so 20 in a row with three workers busy. Log `node_modules/.cache/personal-word-beta/v6/ED-11b-logs/e2e-accept.log`.
- TSC: `npx tsc -b` exit 0.
- GUARDS: `Test Files 3 passed (3)`, `Tests 33 passed (33)`.

## Mac-only check
- None new: test-only change. ED-11's own Mac-only lines still stand.

## Document lines
- None.
