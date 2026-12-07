# FP gate-1 repairs (T563, agent-0b94)

Two causes behind the five browser failures the Wave 1 gate found (T528).

## 1. Shortcuts header gap (tests/my-settings-rows.spec.ts:255)

Cause: FP15 moved `<p role="status">{message}</p>` in `src/settings/ShortcutsSettings.tsx` (now :171) to just under the Save/Load buttons. It was always rendered, so while empty it still took a line plus the stack gap above the first shortcut group (buttonsToGroup 65 instead of 16).

Fix: render it only when there is a message (`message ? <p role="status" ...> : null`), the same pattern as `src/settings/SetupBlock.tsx:64`. No test asserts on the empty status; every status assertion (shortcuts, my-keys, fp-small-defects) reads it after a message is set.

## 2. Middle pane keeps "Writing editor, right pane" (my-third-pane :53 and :130, split-view :388, w9-open-beside :38)

Cause: FP16 changed the `useEditor` deps in `src/Writer.tsx` (now :731) from `[smartTyping]` to `[]`. In @tiptap/react 3.32 (`node_modules/@tiptap/react/dist/index.js:439-443`), empty deps take a different path: after every render it compares the options and calls `editor.setOptions(options.current)`. `editorProps` (`src/Writer.tsx:603-706`) is memoised with `[]`, so it holds the aria-label from mount time. When a third pane opens, the label effect at `src/Writer.tsx:860-866` renames the old right pane to "middle pane", and the next render's `setOptions` puts "right pane" back. The effect does not run again because `editorLabel` has not changed again. App.tsx (FP11-FP14) was not involved: the Writer fix alone makes all four tests pass.

Fix: `useEditor(..., [editorExtensions])`, with a one-line comment. `editorExtensions` is memoised with `[]`, so it never changes and the editor is never recreated. That restores the Wave 0 code path, and it also stops the per-render `setOptions` (and its `view.updateState`) that `[]` introduced. `smart: true` and the SelectionBar removal (FP16) are untouched.

## Before (node_modules/.cache/personal-word-beta/fp/GATE1-rerun.log; sources were older than the log, so no extra before-run)

```
5 failed
  tests/my-settings-rows.spec.ts:255:1 › the Shortcuts header is spaced by the layout primitives
  tests/my-third-pane.spec.ts:53:1 › a third pane opens beside two, the toolbar follows focus, each pane closes on its own
  tests/my-third-pane.spec.ts:130:1 › open beside with three panes open replaces the focused pane; with two it adds a third
  tests/split-view.spec.ts:388:1 › open beside: the row button shows on hover and keyboard focus and opens the right pane
  tests/w9-open-beside.spec.ts:38:1 › open beside adds a third pane, then replaces the pane last used (W9 B4, MY59)
Error: strict mode violation: getByRole('textbox', { name: 'Writing editor, right pane' }) resolved to 2 elements:
  1) ... aka getByRole('region', { name: 'Middle pane' }).getByRole('textbox', { name: 'Writing editor, right pane' })
  2) ... aka getByRole('region', { name: 'Right pane' }).getByRole('textbox', { name: 'Writing editor, right pane' })
```

## After (node_modules/.cache/personal-word-beta/fp/FP-gate1-repairs.log)

Specs: my-settings-rows, my-third-pane, split-view, w9-open-beside, fp-small-defects, shortcuts, my-keys, my-typing, my-toolbar, fp-set-aside, fp-undo-sidebar, my-find, my-shell.

```
✓ tests/my-third-pane.spec.ts:53:1
✓ tests/my-third-pane.spec.ts:130:1
✓ tests/my-settings-rows.spec.ts:255:1
✓ tests/w9-open-beside.spec.ts:38:1
✓ tests/split-view.spec.ts:388:1
7 skipped
92 passed (2.1m)
test-slot: 03:11:31 slot 2 released (T563 FP-gate1) status=0
```

The 7 skipped are the screenshot/probe tests that skip by default. TSC (`npx tsc -b`): exit 0.

## For the owner

- In Settings > Shortcuts, there is no blank line between the Save/Load buttons and the first group until a message appears.
- Open three panes with "open beside". The middle pane is now read out as the middle pane.

## Plan differences

None. Neither test file was edited.

## Opus review, 2026-12-07 (agent-06c4): APPROVED
- Tiptap reasoning checked against the source (`node_modules/@tiptap/react` 3.32.0, dist/index.js:432-445). In `onRender`, `deps.length === 0` sends the editor down the `setOptions(this.options.current)` path whenever `compareOptions` sees a difference. Any other deps go to `refreshEditorInstance(deps)`, which returns early while every dep is `===` the previous one (:452-456). The worker's account is correct.
- No recreation risk: `editorExtensions` is `useMemo(..., [])` (src/Writer.tsx:572-601), so it is the same array for the whole life of the Writer. `refreshEditorInstance` therefore never destroys or rebuilds the editor, and writing and undo history are safe. This is the same path Wave 0 used with `[smartTyping]`, minus the setting. A new section still gets a new editor through the Writer key (App.tsx), as before.
- Shortcuts status: drawn only with a message, the same as `SetupBlock.tsx:64`. A visible message keeps `role="status"`, and a second message is announced from the existing region. Note, not blocking: a region inserted with its text already in it is announced less reliably by some screen readers than one that was there before; the app already accepts that pattern in the settings blocks. FP44 can listen with VoiceOver once.
- Evidence: the saved log FP-gate1-repairs.log has 92 passed, 0 failed, 7 skipped by design, and the slot was released with status 0. It covers all five gate failures. App.tsx is untouched despite being registered. Final proof is the full gate re-run the coordinator is doing.
