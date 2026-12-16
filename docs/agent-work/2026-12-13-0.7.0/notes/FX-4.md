# FX-4 -- File > Print says why it cannot print (w1-sonnet-a, T825)

## What changed
- `src/actions/defs/print.ts`: `collectAndResolveAssets`, `exportPdfChosen`, the bytes and the name now sit in an outer `try`; its `catch` calls `ctx.notify(e instanceof Error ? e.message : String(e))` and returns. The inner `try` round `printPdf` with the Preview fallback is unchanged.
- `src/actions/print.test.ts` (new, beside the actions): case 1 export rejects -> `notify` once with the message, `printPdf` never called; case 2 PDF made, `printPdf` rejects -> `openInPreview` called, `notify` not called.
- Stop condition checked: `MenuBridge` takes the whole `AppContext` (`src/app/overlays/MenuBridge.tsx`), whose type requires `notify`, so a menu-bar run reaches `ctx.notify`.

## Fail-first (`npm test -- src/actions/print.test.ts` before the print.ts change)
`Tests 1 failed | 1 passed (2)`; case 1: `Error: The new PDF engine could not make this PDF. ... (compile: boom)` thrown out of `action.run` (the promise rejected, notify never called).

## Checks
- UNIT: `npm test -- src/actions/print.test.ts src/actions/registry.test.ts` -> Test Files 2 passed, Tests 13 passed.
- GUARDS: Test Files 3 passed, Tests 33 passed.
- TSC: `npx tsc -b` reports errors only in `src/editor/citationMark.test.ts` (FX-10's file, T831; not mine); nothing in my files.
- SHOTS: n/a.

## Mac-only check
Hand-test: File > Print on a project whose Typst PDF fails: a notice with the engine's reason appears instead of nothing.

## Document lines
None (the notice is the existing one).
