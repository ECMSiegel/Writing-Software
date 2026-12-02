# MY11d (T438) notes -- Undo restores comments exactly; toolbar Undo reaches the stack

## Cause and fix
1. Comments detached on app-level Undo. undoLast ran its restore through App's mutate, which calls withCommentRevisions. That bumps contentRevision and detaches comments in changed sections. Fix: undoLast passes `{ restore: true }` (src/undo/stack.ts); App's mutate takes the change as-is when `undo.restore` is set (src/App.tsx mutate region only).
2. Toolbar Undo disabled after a delete with no typing. history.tsx disabled on `!editor.can().undo()` alone. Fix: also enabled when `canUndo(project.id, revision)` (src/toolbar/groups/history.tsx).
3. Hardening: appCtx().project is a getter over current.current (src/App.tsx appCtx).

## Fail-first (slot 1, T438-failfirst.sh, reverted only the fixes in stack.ts and history.tsx)
- unit: src/undo/stack.test.ts "comments on a changed section come back attached to the same words after an undo": failed (contentRevision 1 and detached annotation after undo). Passes with the fix.
- browser: tests/my-undo.spec.ts "MY11d: the toolbar Undo is enabled ..." failed: `expect(locator).toBeEnabled()` Received: disabled. Passes with the fix.
- browser: tests/my-undo.spec.ts "MY11d: a comment keeps its words ..." failed on reverted code (footnote count 0, expected 1 after undo).

## Rework after the coordinator's message (2026-12-02, agent-2e65)
- The comment case no longer uses Backspace plus editor Cmd+Z. It is now: comment on "Evidence", Research > Notes > Insert footnote, Delete footnote, notice Undo. The comment must be attached to the same words after Undo.
- The comparison ignores anchor.entryRevision: that counter moves with every paragraph edit (the footnote insert and delete both count), so it is not part of "same anchor". Text position (from/to/prefix/suffix), status and text are compared exactly.
- New section case: delete a section that holds a comment, notice Undo, open the section, comment unchanged.

## Fail-first (T438-old.sh, slot run 2026-12-02 05:04): old behaviour = `restore` argument removed from ctx.mutate in src/undo/stack.ts (copy saved as T438-stack.final.ts; put back, diff clean)
- Footnote-from-Notes case: FAILED on old behaviour: `status` "attached" expected, "detached" received (log: node_modules/.cache/personal-word-beta/T438-old-run.log). PASSES with the fix (T438-new-run.log).
- Section case: PASSES on old behaviour too (T438-old-run.log). A section that is deleted and restored is absent from `changed`, so withCommentRevisions takes its `if (!prior) return candidate` branch and never detaches. The bug only shows on a section that is still present with changed text. So this case is a regression guard, not a fail-first reproduction.

## Final run (fixed build, six specs: my-undo, housekeeping, comments, my-split-merge, revisions, split-view)
- 57 passed, 0 failed (T438-final2.log).

## Checks
- npx tsc -b: exit 0.
- Unit (src/undo/stack.test.ts): fail-first shown earlier; the MY11d unit test passes with the fix.
