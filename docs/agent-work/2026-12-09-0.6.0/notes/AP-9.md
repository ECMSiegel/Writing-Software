# AP-9 notes (T756, worker w2-ap9) -- CLAIMED, not verified

## What changed
- New `src/editor/citationMark.ts`: `drawCitationMark(el, parts, number)`. With parts: text nodes and `<i>` nodes in order, class `cite-inline`, `aria-label` "Edit citation: <text>", `role` button. With `[]`: empty element, `aria-label` "Citation, joined with the one before". With `undefined`: the number, no `cite-inline`, "Edit footnote <n>" exactly as before. It writes only what changed (a WeakMap holds the last drawn parts per element), keeping the RP-16 rule.
- `src/editor/useFootnoteNumbers.ts`: new 4th argument `inlineCitations`; ids in it are drawn with their parts, take no number and are not counted in the per-section fallback (`seen`); it is in the effect's dependencies (the effect re-runs, the editor is not re-created).
- `src/Writer.tsx` (1,655 -> 1,659 lines, ceiling 1,678): prop `inlineCitations?: Record<string, CitationPart[]>`, passed to the hook; `referencedIds` skips those ids (so the note list, per-section row numbers and the auto-open of a new empty note ignore them); `deleteEmptyNote` returns at once for such an id. No prop is passed yet (AP-10 passes it), so nothing changes today.
- `src/editor/editor.css`: one new rule `.footnote-reference.cite-inline` (baseline, inherit size and line height) plus its `::after` `content: none`. No existing rule edited; no margin, padding or gap.

## Card vs code
- Card says the test is jsdom; code says jsdom is not installed and `vitest.config.ts` only includes `src/**/*.test.ts` in the Node environment (nothing may be installed). `src/editor/citationMark.test.ts` uses a small fake element (the few DOM calls the function makes). Real-DOM drawing is checked by AP-10's browser spec.
- The effect is `useFootnoteNumbers` (not in `Writer.tsx`), as the task description said.

## Fail-first
`npm test -- src/editor/citationMark.test.ts` before `citationMark.ts` existed: "Failed to resolve import ./citationMark", Test Files 1 failed, no tests. After: 5 passed.

## Checks
- TSC: `npx tsc -b`: only errors are in `src/export/apaDocument.test.ts` (task T764, w2-ap17, in progress: missing `./apaExport`, `Inline.apaCite`). None in my files.
- UNIT: `npm test -- src/editor` plus the guards: all pass except one timing case (`wordFrequency` under 1000 ms, src/editor/writingAids) that failed once under load and passed alone (19/19).
- E2E (slot 2, log `node_modules/.cache/personal-word-beta/v6/AP-9-logs/e2e.log`): footnotes, fp-note-peek, my-notes specs: 22 passed, 1 skipped (`my-notes.spec.ts:164`, a screenshot case that skips itself unless `MY27_EDITOR_SHOTS=1`; unchanged).
- BUDGET, GUARDS, RATCHET, PINNED (`chicagoUnchanged`): 6 files / 50 tests pass; `git status --short src/export/__snapshots__` empty.

## Mac-only check
In the Mac app, with no APA project nothing may look different: footnote numbers stay superscript and clickable. (Inline drawing is first visible with AP-10.)

## Document lines
None.
