# SC-1 -- Trial: a section's typing history across a remount (T921, w1b-gemini-c)
State: REVIEW (headless unit trial only; SC-21 must validate the same instance in real mounted/unmounted bodies before work proceeds).

## Step 1: FX-5 undo route inside an editor
- From `docs/agent-work/2026-12-13-0.7.0/notes/FX-5.md`: **the route inside an editor is unchanged.** `handleUndoRedoKey` (`src/undo/undoKeys.ts`) routes Cmd+Z in the editor to the project stack if it can undo, otherwise the editor's own history.

## What changed
- `src/editor/sectionHistory.ts`:
  - Exports `SectionKey` (`{ projectId, entryId, epoch }`), `SectionHistoryKeeper`, and `createSectionHistoryKeeper()`.
  - `park(key, editor)`: stores the retained `Editor` under `projectId:entryId:epoch` (destroying any replaced editor once).
  - `resume(key, content)`: exclusive checkout (`delete` on lookup); parses `content` with `editor.state.schema.nodeFromJSON(content)` inside `try/catch` (on parse failure or doc mismatch, destroys the parked editor once and returns `null`).
  - `forget(filter)`: destroys and removes all entries matching any defined field of `Partial<SectionKey>`.
  - `forgetAll()`: destroys all parked editors once and clears the map.
  - `size`: returns the number of parked editors; no cap.
  - Note: Tiptap's `editor.isDestroyed` getter returns `true` whenever `editor.editorView` is `null` (including after `unmount()`), so `sectionHistory.ts` tracks destruction via a `WeakSet<Editor>` (`destroyedEditors`) rather than `editor.isDestroyed`.
- `src/editor/sectionHistory.test.ts` (6 tests covering steps 2, 3, 4, 5, 5b, 6):
  - Public APIs (`editorA.view.dispatch`) were enough for step 4 undo/redo; no private `editorState` field or cast is used.
  - `afterEach` destroys every test editor unconditionally (`editor.destroy()`, which is idempotent), because `editor.isDestroyed` is `true` for headless editors.
- Verified no app importer in `src/` (excluding `*.test.*`).

## Fail-first
`npm test -- src/editor/sectionHistory.test.ts` before creating `src/editor/sectionHistory.ts`:
```
 FAIL  src/editor/sectionHistory.test.ts [ src/editor/sectionHistory.test.ts ]
Error: Cannot find module './sectionHistory' imported from /Users/ethansiegel/Local Projects/VC Projects/Project 13 - Word Processor/src/editor/sectionHistory.test.ts
```
And step 2 ("today's loss"): constructing a fresh `Editor` from copied JSON returns `undo(B.state, ...) === false` (history lost).

## Recorded trial results (steps 3, 4, 6)
- **Negative control (step 3):** Two fresh editors have distinct schemas (`editorA.schema !== editorB.schema`). Calling `editorA.state.reconfigure({ plugins: editorB.extensionManager.plugins })` retains `editorA.schema` (`reconfigured.schema === editorA.schema`).
- **Viewless unmount + undo/redo (step 4):** Tested the viewless path only (`element: null`, `injectCSS: false`; no DOM or jsdom here -- installing jsdom is not allowed, and real DOM mount/reattach is left to `SC-21`). Because `element: null` has no `editorView`, `editorA.unmount()` skips its `if (this.editorView)` body; `editorA.state === stateBefore` and `editorA.state.schema === schemaBefore` are retained, and `undo`/`redo` via public `editorA.view.dispatch` step `"onetwo"` -> `"one"` -> `""` -> `"one"` -> `"onetwo"`.
- **Measurements (step 6):** 200 parked sections of 1,500 words each with 20 typing steps (median of 3 runs, `gc=false`):
  `SC1-MEASURE medianHeapMb=64.68 parkPlusResumeUs=24.9 gc=false`
  Note: timing and heap delta vary with system load (earlier run gave `medianHeapMb=66.34 parkPlusResumeUs=27.5 gc=false`; reviewer's re-run under load average ~600 gave `medianHeapMb=72.39 parkPlusResumeUs=41`).

## Inspect public mount and React cleanup (for SC-9 / SC-21)
Read from `node_modules/@tiptap/core/dist/index.js` and `node_modules/@tiptap/react/dist/index.js`:
- `Editor.mount(el)` calls `this.createView(el)`, which constructs `new EditorView(element, { ..., state: this.editorState, ... })`, reusing the retained `this.editorState` (and therefore its document, selection, and ProseMirror history plugin state) and reconfiguring `this.state.reconfigure({ plugins: this.extensionManager.plugins })`.
- `@tiptap/react` `useEditor` delegates lifecycle to `EditorInstanceManager`: `useEffect(instanceManager.onRender(deps))` returns a cleanup function that calls `scheduleDestroy()`, which sets a 1 ms `setTimeout` calling `currentEditor.destroy()` unless `this.isComponentMounted && this.instanceId === currentInstanceId`.
- Because `editor.isDestroyed` returns `true` for any viewless editor (`!this.editorView`), `scheduleDestroy()` skips `currentEditor.destroy()` for an editor that is already unmounted, while `refreshEditorInstance`/`onRender` check `this.editor && !this.editor.isDestroyed` and therefore build a NEW editor (`this.createEditor()`) instead of reusing the parked one.
- **Implication for SC-9 / SC-21:** The keeper's caller must `unmount()` the editor before React cleanup's 1 ms `scheduleDestroy` timer runs, and hand the parked `Editor` instance back directly (via ref/mount) rather than through `useEditor` (kept as an explicit design requirement / open question for `SC-21`).

## Checks (post-repair)
- `TSC` (`npx tsc -b`): exit 0, no output.
- `UNIT` (`npm test -- src/editor/sectionHistory.test.ts`):
  Case titles:
  1. `step 2 (today's loss): constructing a fresh editor from copied JSON loses typing history`
  2. `step 3 (negative control): two editors have distinct schemas and reconfiguring A's state with B's plugins retains A's schema`
  3. `step 4: unmounting a retained editor preserves state, schema identity, and both undo/redo groups`
  4. `step 5: keeper park/resume preserves undo for that section, leaves others untouched, refuses changed content, and cleans up on mismatch/forget`
  5. `step 5b: invalid JSON content in resume() destroys once, forgets, and returns null`
  6. `step 6: measures park+resume timing and heap after parking 200 sections of 1,500 words with 20 typing steps`
  Output:
  ```
  SC1-MEASURE medianHeapMb=64.68 parkPlusResumeUs=24.9 gc=false
   ✓ src/editor/sectionHistory.test.ts (6 tests) 26627ms
  Test Files  1 passed (1)
       Tests  6 passed (6)
  ```
- `GUARDS` (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`):
  ```
  Test Files  3 passed (3)
       Tests  33 passed (33)
  ```
- `RATCHET` (`npm test -- src/fileSize.test.ts`):
  ```
  Test Files  1 passed (1)
       Tests  2 passed (2)
  ```
- Importer check (`grep -rn "sectionHistory" src/`):
  `src/editor/sectionHistory.test.ts:6:import { createSectionHistoryKeeper, type SectionKey } from "./sectionHistory";` (0 app importers).

## Pictures
None.

## Mac-only check
None (headless trial; SC-21 validates real DOM reattach).

## Document lines
none.
