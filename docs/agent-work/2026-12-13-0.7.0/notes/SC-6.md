# SC-6 (T1010) -- One shell holds a body per section
Agent `w2-opus-b` (Opus 5.5). State: sent to review. CLAIMED, not VERIFIED: Chromium preview only. With `scroll` absent nothing changes (fingerprint below); the mode's branch has no runtime coverage in this card (see "What this card cannot show").

## Progress
- 2026-12-16 05:04 claimed and started after SC-5 (T1009) was approved. Registered one extra path: `src/editor/SectionSlots.tsx` (the per-section slot adapter; keeps WriterShell inside its budget).
- Step 1 first, on the untouched tree: `tests/sc-off.spec.ts` recorded the writer fingerprint (log `node_modules/.cache/personal-word-beta/v7/SC-6-logs/record.log`, every line printed there): `167:32a4011b` for all four cases (absent, `false`, `"true"`, `1`); `4 passed (7.2s)`.
- Step 2: `bodyRegistry.test.ts` first (fails at import), then `bodyRegistry.ts`; doctored `dropBody` (by id alone) fails its case; put back.
- Steps 3-7: `SectionSlots.tsx`, `WriterShell.tsx`, `usePaneScale.ts` edited. `SectionBody.tsx` not changed (every prop a slot needs already exists), so SC-21's harness (`sectionTrial.tsx`) compiles unchanged: no message to w2-opus-a needed.
- Pre-check (advisor): no per-entry prop from App beyond `scroll` is needed: `footnotes`, `footnoteNumbers`, `inlineCitations`, `peekNote` are project-wide (`src/app/useCitations.ts`); the origin `header` is per entry but SC-7 step 7 draws it only outside the mode. No CSS assumes `.editor-paper` is a direct child of `.editor-viewport` (grep of `src/**/*.css` and `querySelector`/`closest` on `.editor-paper`).

## What changed
- `src/editor/bodyRegistry.ts` (new): `BodyState`, `BodyMap`, `addBody(map, id, mount)` (registers a new generation explicitly, empty), `setBody(map, id, patch & { mount })` (merges only into the same generation; same map when nothing changes), `dropBody(map, id, mount)` (removes only when the slot holds that mount). Interfaces named `setBody`/`dropBody`; `addBody` is the "register a new generation explicitly" of step 2 (an addition, recorded here).
- `src/editor/SectionSlots.tsx` (new): types `ScrollProps`, `SectionBinding` (with `isLive` and `onFocus`), `SectionWrite`, `SlotBase`; `SectionSlots` renders one `.section-scroll.stack.gap-6` holding one `.section-slot[data-entry]` per `scroll.entries` entry, keyed by entry id. Each slot:
  - binds in a layout effect (committed setup) with `scroll.bindSection(entry)`, registers `addBody(id, mount)`, and only then renders its `SectionBody` (so the editor and its events exist only after the binding); the body is keyed by the binding's mount, so a new binding is a new attachment;
  - the cleanup of each run touches only its own binding: `revoke()`, `dropBody(id, mount)`; an effect replay (StrictMode) or a late cleanup cannot reach a successor;
  - hands up through callbacks fixed to that binding (`setBody` with its mount); the section writes and `onEditorReady` are the binding's own functions; nothing looks up a successor through a shared ref;
  - its own `paperRef` (thing 1); label `Writing editor, <title>` or `Writing editor, Untitled section` (SD5, thing 7);
  - prose: `proseCheck` only when active, and setters that pass through only while the slot is the active one (thing 4, SD6). The body's editor keeps its first render's setters for life (`useSectionEditor`), so swapping setter objects would not work; the pass-through reads the shell's `activeRef` at call time;
  - continuous view: `--page-top-gap: 0px` on every paper but the first, and the top-gap handle only on the first (`ruler.shown` false on the others) (SD4); Page view: each body is its own `.editor-paper` with its own sheets, so each section starts on a fresh sheet (SD3, step 7).
- `src/editor/WriterShell.tsx`: `WriterProps.scroll?: ScrollProps` (types re-exported). Off the mode the same single `SectionBody`, now given its shared props through one `bodyBase` object (same values, same element). In the mode:
  - `bodies` map, `activeRef` + `activeId` state. `activeRef` is set at once in the slot's `onFocusCapture`/`onPointerDownCapture` (React discrete events: the re-render that rebuilds `actionCtxRef` is flushed before the next key event), then, if the binding is live, `binding.onFocus()` and `scroll.onCaret(id)` (only when the caret's id differs). A change of `scroll.caretId` also sets it (during render).
  - the shell's `editor`, `sheets` and item (for `FormatBar` and Keep as fragment) are the active body's, so `FormatBar`, `FindBar`, `NotePeekHost`, `TableContextMenu` and `actionCtx` follow it (things 2, 8); `overlong` is true when any live body has an overlong note (the banner switches the whole pane to continuous view).
  - the viewport's blank-paper mousedown uses the body under the pointer (`closest(".section-slot")`); the top-gap drag measures the paper of the slot last pressed (thing 1).
- `src/editor/usePaneScale.ts`: optional `liveEditors`; the scroll-margin effect sets its props on every live body's view (thing 6). Absent, the one `editor` as before (the dependency added is `undefined` and stable off the mode).
- Thing 5 / step 6: `setTick` stays shared. SC-21's verdict: shared tick key-to-next-frame p95 6.9 ms against 7.1 single-body and 5.7 local, so it does not break its threshold. SC-21 also says its shell is far lighter than WriterShell and asked SC-6 to re-measure with the real shell; that cannot be done here (the mode is not reachable until SC-7 wires `scroll`). Recorded for SC-7/SC-20 to measure; SD14's switch is a small change in `SectionSlots` (`setTick` for the active body only) if it fails.
- Step 3's "resolve pending edits and composition before transfer", "only the outgoing holder can park" and "never dispose a transferred editor": nothing is transferred or parked in this card (every slot stays live; each body's editor is `useEditor`'s, destroyed in one place, the body's unmount). SC-9 swaps in the retained editor there.

## What this card cannot show (for SC-7's `sc-bodies` first)
App passes no `scroll` until SC-7, so every browser run here is the off path; the mode's branch is type-checked only. SC-7 should exercise first: (1) five slots in order with distinct labels; (2) click into Section 3: the formatting bar, Find and Bold act on Section 3, and a key typed right after the click lands in 3 (thing 8); (3) prose marks only in the caret's section; (4) continuous view: top gap only above Section 1, handle only there; Page view: each section on a fresh sheet; (5) a StrictMode replay leaves one live binding per slot (no duplicate `addBody`); (6) the shared tick's key-to-next-frame with many live bodies (step 6 above).

## Fail-first
- Unit (`npm test -- src/editor/bodyRegistry.test.ts`, before the file existed): `Error: Cannot find module './bodyRegistry'` / `Test Files  1 failed (1)` / `Tests  no tests`.
- Doctored `dropBody` that removes by id alone (put back by hand at once): `× dropBody removes the slot only when it holds that mount: a retired body's late cleanup leaves its replacement` / `Tests  1 failed | 5 passed (6)`.
- Doctored `WriterShell` that renders an empty `.section-scroll` with `scroll` undefined (log `e2e-doctored.log`; restored byte for byte from a scratch copy, `cmp` equal, tsc 0): `✘ setting absent ...`, `✘ setting false ...`, `✘ setting the string "true" ...`, `✘ setting the number 1 ...`, each `expect(locator).toHaveCount(expected) failed / Expected: 0 / Received: 1`; EXIT=1. Note: the doctored file was in the shared tree for about four minutes (05:17-05:21) while it built; another agent's build in that window could have picked it up.

## New cases
- Unit `src/editor/bodyRegistry.test.ts` (6): "a new generation is registered explicitly, empty"; "setBody merges a patch only for the same generation"; "setBody returns the same map when nothing changes"; "a replacement generation starts empty; the old one cannot patch it"; "dropBody removes the slot only when it holds that mount: a retired body's late cleanup leaves its replacement"; "other sections are untouched".
- E2E `tests/sc-off.spec.ts` (4): "setting absent: ...", "setting false: ...", "setting the string \"true\": ...", "setting the number 1: one paper, one \"Writing editor\", today's writer tree".
- The fingerprint is mostly the formatting bar; KB-21 (T1004) will change the bar. On a later mismatch, diff the printed lines against `record.log` before calling it a regression; the constant then needs re-recording by whoever changes the bar.

## Check output (Decision 18; `plancheck.py --checks SC-6`; logs under `node_modules/.cache/personal-word-beta/v7/SC-6-logs/`)
1. TSC `npx tsc -b`: `tsc=0`, no output.
2. RATCHET: `Test Files  1 passed (1)` / `Tests  2 passed (2)`. Line counts: `WriterShell.tsx` 576 (budget 633), `SectionBody.tsx` 381 (budget 463, unchanged), `usePaneScale.ts` 249, `SectionSlots.tsx` 116, `bodyRegistry.ts` 27.
3. BUDGET: `Test Files  1 passed (1)` / `Tests  3 passed (3)` (no CSS added).
4. GUARDS: `Test Files  3 passed (3)` / `Tests  33 passed (33)`.
5. UNIT `src/editor/bodyRegistry.test.ts`: `Test Files  1 passed (1)` / `Tests  6 passed (6)`, 0 skipped.
6. E2E (`e2e-r1.log`): `Running 133 tests using 3 workers` / `133 passed (3.7m)` / `slot 1 released (SC-6) status=0`, 0 skipped. By file: sc-off 4 (new), w0-writer-shape 7, w0-editor-area 1, split-view 31, my-find 19, my-toolbar 4, ruler 39, footnotes 7, pages 6, writing-aids 15 (BASELINE: split-view 27/0/0, every other file equal to its BASELINE row, none skips).
- Spec tsc (brief's command) on `tests/sc-off.spec.ts`: exit 0, no output.

## Mac-only check
None for this card's visible output (none). For SC-7 onward in the Mac app: with the mode on, click from one section into another and press Cmd+B at once: the bold lands in the clicked section (WebKit's focus/key ordering, thing 8).

## Document lines
None (nothing a writer can see; the mode is not reachable until SC-18).
