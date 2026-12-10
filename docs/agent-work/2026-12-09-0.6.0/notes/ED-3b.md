# ED-3b notes (T647, opus-repair-b2) -- CLAIMED, not VERIFIED

Follow-up to ED-3 (T611), "Left open" item 2. Item 1 (Escape in the sidebar) is untouched: it waits for the owner.

## What changed
- `src/editor/FindBar.tsx`, the document Escape listeners: two small helpers inside the effect, `isLost(target)` (target is `body` or `html`, the same test as before) and `dialogOwns(target)` (focus is lost AND an element matching `[role="dialog"][aria-modal="true"]` is in the page). Both the capture listener and the bubble listener now return without acting when `dialogOwns(target)` is true, so the Escape reaches the dialog's own document listener (`src/app/ProjectDialogs.tsx`, `ModalFrame`, which closes the newest dialog when focus is outside it and the event is not `defaultPrevented`). Nothing else changed: the target filters, the sidebar behaviour and the closing code are as before.
- `tests/my-find.spec.ts`: one new test, "Escape with a dialog open and focus on the page closes the dialog and leaves the bar". It opens the bar, opens the real "New section" dialog from the sidebar button, clicks the dialog backdrop (focus falls to `body`, checked with a poll), presses Escape, and expects the dialog gone and the Find bar still there.

## Difference from the card (Decision 9)
- Card says: fix "that listener" (the lost-focus branch of the capture listener). Code says: the bubble listener (`FindBar.tsx`, `onBubble`) also acts on a `body` target, and it runs before `ModalFrame`'s document listener because it was added first (the bar opened before the dialog). So a guard in the capture listener alone does not fix it: shown by a run with only the capture guard (log `node_modules/.cache/personal-word-beta/v6/ED-3b-logs/capture-only.log`): the new test still fails at the same line (`dialog` count expected 0, received 1). The same one-condition guard is therefore in both listeners. Told to the reviewer in the review message.

## Fail-first (untouched FindBar, log `node_modules/.cache/personal-word-beta/v6/ED-3b-logs/failfirst.log`)
```
  ✘  1 tests/my-find.spec.ts:320:1 › Escape with a dialog open and focus on the page closes the dialog and leaves the bar (8.6s)
    Error: expect(locator).toHaveCount(expected) failed
    Locator:  getByRole('dialog', { name: 'New section' })
    Expected: 0
    Received: 1
    > 331 |   await expect(dialog).toHaveCount(0);
  1 failed
test-slot: 05:58:55 slot 2 released (T647) status=1
```
It fails at the assertion after Escape, not in setup (the dialog opened and focus reached `body`).

## Checks
- E2E(`tests/my-find.spec.ts tests/my-find-project.spec.ts tests/my-undo.spec.ts`), log `node_modules/.cache/personal-word-beta/v6/ED-3b-logs/accept.log`: `Running 41 tests using 3 workers`, `41 passed (1.7m)`, none failed, none skipped; `slot 2 released (T647) status=0`.
- GUARDS: 3 files, 33 tests passed.
- TSC (`npx tsc -b`): no error in `src/editor/FindBar.tsx` or `tests/`. It does show errors in `src/app/useCitations.ts` (case clash `NotePeek` / `notePeek`, missing `PeekNote`, an implicit `any`), a file held by T580 (W0-3, in progress), not mine.

## Mac-only check
- In the Mac app (WebKit): open a section, Cmd+F, then click "New section" in the sidebar. Click the grey area outside the dialog, then press Escape. The dialog closes and the Find bar is still open. Then click in the text and press Escape: the Find bar closes.

## Document lines
None.
