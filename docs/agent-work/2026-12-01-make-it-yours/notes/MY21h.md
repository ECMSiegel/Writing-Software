# MY21h (T484): project-id guard on Keep as fragment

## What changed
- src/App.tsx, Writer prop `onExtract` (around line 2283; the old note said about 1430, the function `const extract` now sits at line 1487):
  `onExtract={(editor) => { if (current.current?.id !== project.id) return; extract(editor); }}`
  This is the same guard the other editor callbacks use (onEdit, onFootnoteTextChange, onFootnoteDelete in the same block compare `current.current?.id !== project.id`).

## Why there is no fail-first browser test
- `extract` runs in one synchronous turn: it reads `current.current`, checks `editorFor(active) === editor`, and calls `mutate` with no await in between. No browser step can switch project inside that window.
- The Writer calls `callbacksRef.current.onExtract(editor)`, and the ref is refreshed on each render, so a stale closure cannot run it either.
- The existing check `editorFor(active) !== editor` already rejects an editor from a project that is no longer the active one. The new guard is a second check at the prop boundary, matching the T478 pattern. It cannot be made to fail from a browser test, so there is no failing output to save.

## Checks
- `npx tsc -b`: exit 0, 0 "error TS" lines (run once).
- Browser specs: see the slot run below.
- Slot run (log: node_modules/.cache/personal-word-beta/MY21h-slot.log): `tests/fragments-panel.spec.ts` (6 tests) and `tests/my-duplicate-editor.spec.ts` (3 tests): 9 passed (46.1s), slot released status=0.

## Opus review, 2026-12-03
APPROVE. (1) Guard correct and in the right place: src/App.tsx:2283 compares the live ref current.current?.id with project.id captured by renderWriter for this Writer (not the same value twice), same shape as onFootnoteTextChange :2172 and the other T478 guards. Only T484 hunk in App.tsx is that one line; extract() body (:1487) unchanged since d73ceb9. (2) No-test argument accepted: extract has no await, setState callback or microtask before mutate (editor chain + mutate run in one synchronous turn); Writer calls callbacksRef.current.onExtract synchronously (Writer.tsx:1087, keepAsFragment action included); Writers are keyed by project.id so an old project editor unmounts on switch. A guard-removal test would need rendering App with a stale closure: not cheap, not required. Plan difference (line ~1487 not ~1430): accepted. Checks: tsc -b 0 errors; slot run tests/fragments-panel.spec.ts 6 passed, slot released status=0.
