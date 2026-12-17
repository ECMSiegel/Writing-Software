# OW-1 (T1044) -- The first edit in a section that ends in a table, list, heading or rule keeps its comments
Agent `w2-opus-j` (Opus 5.5). CLAIMED, never VERIFIED: Chromium and WebKit browser preview and headless unit tests only, not the Mac app. Logs: `node_modules/.cache/personal-word-beta/v7/OW-1-logs/`. Base copies: `notes/approved/OW-1-base/`.

## Progress
- 2026-12-16 14:38 joined, claimed, started T1044. Base copies saved (`approved_copy.py T1044 OW-1-base`, again after registering `src/editor/commentAnchors.test.ts`).
- 14:43 fault shown in the browser on the normal path (scrolling mode off), before any `src/` change: `e2e-failfirst.log`, then the fuller spec `e2e-failfirst2.log` (below).
- 14:50 fix in `src/editor/commentAnchors.ts`; unit cases in `src/editor/commentAnchors.test.ts`; unit fail-first on the base file and a doctored copy (announced to all, restored, `cmp` identical).
- 14:56-15:00 checks (below).

## Can a writer hit it? Yes, in the browser, on the normal path
Seeded section (stored project, scrolling mode off) = "Intro one.", "After this comes the note.", then the last block; comments on "note" and on words inside the last block. Opening the section already puts the empty last paragraph into the editor before any act of the writer (the load's own meta transactions trigger TrailingNode): the spec logs `blocks after a click ["paragraph","paragraph","table","paragraph"]` (same for list, heading, rule). Nothing is written by opening or clicking (asserted). On the untouched tree (`e2e-failfirst2.log`):
- click then type, focus and type at once (no click), and comments made in the app with "Comment on selection": every table, bullet list, heading and rule case failed with `Expected: "attached"` / `Received: "detached"`; the paragraph controls passed.
- `17 failed` / `3 passed (2.0m)` (the 4 "Undo depth" cases failed only because their recorded numbers were not filled in yet; their logged values are the record).

## Cause
Outside the mode, `useSectionEditor`'s `onUpdate` hands on the root transaction only when the root changed the document. TrailingNode's empty paragraph comes as an appended transaction, so:
- browser shape: the paragraph arrives on a transaction that changes nothing itself (load meta, focus, click), is never written, and the first real edit's transaction starts from saved document + paragraph;
- headless "type at once" shape (the reviewer probe): the paragraph is appended to the edit's own batch, so the root transaction ends before it while the saved JSON (`getJSON`) has it.
Either way `withCommentRevisions` (`src/editor/commentAnchors.ts`) sees a transaction that is not exactly saved-before to saved-after and detaches every comment of the section. A comment made in the app also took its context (suffix) from the editor's document, which holds the paragraph.

## What changed (only `src/editor/commentAnchors.ts` under src; editor, Undo and saving untouched)
- `withTrailingParagraph(transaction, priorDoc, nextDoc)` (new, private): rebuilds one transaction from the saved document: TrailingNode's empty paragraph at the end if needed to reach the edit's `before`, then the edit's own steps (checked to end on the edit's `doc`), then the paragraph at the end if needed to reach the saved next document. Each paragraph is added only when the last block is not a paragraph; every join is checked with `eq`; anything else gives `undefined`. A section saved ending in a paragraph gives `undefined` at once (today's path, whatever the edit does to its last block).
- `withCommentRevisions`: only when today's exact check fails, the edit changed the document and the saved document really changed, it tries `withTrailingParagraph`; on success the comments are mapped through it, otherwise detached exactly as today. An exact transaction is used as today.
- `mapCommentAnchors`: optional fifth argument `madeIn` (the editor's document before the edit), passed only with the rebuilt transaction: a comment's context is accepted if it matches the saved document or that one (positions and words are the same in both: the paragraph is after all text).
- Not changed: `useSectionEditor.ts`, `mountRepair.ts`, `mountRepair.test.ts` (registered, left untouched: the fix sits at the boundary, so `holdOnMount` stays mode-only and Undo is not touched).

Why at the boundary and not in the editor: a per-editor record of the unwritten paragraph would go stale through the routes that change the document without `onUpdate` (Undo's `setContent(..., { emitUpdate: false })`, Keep as fragment's `preventUpdate`, a second pane, a write the stale-write guard drops). The boundary rebuild is stateless and checked against the saved documents each time.

## Must-holds
- Looking or clicking saves nothing: asserted in the spec (no project or journal write, revision unchanged) for all five kinds. Nothing in the save path changed.
- Undo steps in the normal view: unchanged; the editor is not touched. Recorded on the untouched tree and asserted after: paragraph `after a click 0, after two typed steps 2`; table, bullet list, heading, rule `1` and `3` (today's TrailingNode Undo step stays, as the owner's limit requires).
- Sections ending in a paragraph: today's path, always. Ordinary edits are exact (unit case "a section ending in a paragraph takes today's exact path"; spec paragraph rows); an edit that itself makes the last block a heading (TrailingNode appends to it) still detaches as today, by the guard (unit case "a section saved ending in a paragraph keeps today's path when the edit turns its last paragraph into a heading"; without the guard it fails: `unit-doctored-guard.log`, `Tests  1 failed | 42 passed (43)`).
- Paste, replace all, Undo after switching sections, split view, stale-write guard: the transaction handed on, the save, the guard and Undo are unchanged; only the comment reconciliation of an otherwise-detaching edit changed. An edit whose start is not saved document (+ paragraph) still detaches (unit case "an edit that starts from anything but ... still detaches").
- A comment whose own words were deleted still detaches: unit (4 kinds) and spec (5 kinds, typed over).

## Question for the owner (posted #5570, `--kind question`; today's behaviour kept meanwhile)
A section saved ending in a paragraph, where an edit itself turns the last paragraph into a heading, list or quote (or deletes the empty last line after a table), gets TrailingNode's paragraph appended to that edit, and today that detaches every comment of the section. The fix keeps today's detach there (the guard line); removing that one line would keep those comments too. Options: (a) keep as is; (b) remove the guard. Comments already detached in saved projects are not touched.

## Other routes into withCommentRevisions (read in src/App.tsx)
- Keep as fragment (`extractionTransaction`, `preventUpdate`, saved with `getJSON()`): as the first act in such a section its transaction starts from saved + paragraph, so it now reaches the rebuilt branch: comments outside the cut are mapped and kept, comments inside it detach (mapping's `wasReplaced`); today all detach. Not run in the browser here.
- Restore from history (`apply(withCommentRevisions(current.current, {...target}))`): no transaction, so the rebuilt branch is never reached; unchanged.
- Detach on the rebuilt branch is covered by the unit cases only: the spec's "typed over" case runs after Z and Q are saved, so it is on today's exact branch.

## Check list source
`plancheck.py --checks OW-1` prints "unknown card OW-1" (OW-1 is not in PLAN/CHECKS), so the checks are the launch message's: TSC; unit (own + mountRepair, writerBridge, comment anchors); GUARDS, BUDGET, RATCHET as CHECKS.md spells them; E2E Chromium (new spec, every comments spec, sc-bodies, sc-off, w0-writer-shape, an undo spec: my-undo); WEBKIT (new spec).

## Fail-first
- Browser: above (`e2e-failfirst.log`: `8 failed` / `2 passed`; `e2e-failfirst2.log`: `17 failed` / `3 passed (2.0m)`).
- Unit, base `commentAnchors.ts` swapped in (`unit-failfirst.log`): `Tests  15 failed | 27 passed (42)` -- every new keep case of the four kinds failed; the controls and the rule's typed-over case (its one comment detaches either way) passed.
- Doctored copy without the `madeIn` check (`unit-doctored-madein.log`): `Tests  4 failed | 38 passed (42)` -- exactly the four "comment made in the editor" cases.
- Both times restored and `cmp` identical; announced to all (#5560, #5561).

## New cases
- Unit `src/editor/commentAnchors.test.ts`, describe "OW-1: the first edit in a section ending in a table, list, heading or rule" (19): for table, bullet list, heading, rule: "click then type keeps every comment, on its words"; "type at once (the paragraph comes with the edit) keeps every comment"; "a comment made in the editor (its context taken with the paragraph) is kept"; "a comment whose own words are typed over still detaches; the others stay"; and "an edit that starts from anything but the saved document and its empty last paragraph still detaches"; "a section saved ending in a paragraph keeps today's path when the edit turns its last paragraph into a heading"; "a section ending in a paragraph takes today's exact path (the paragraph is never added)".
- E2E `tests/ow-comment-keep.spec.ts` (20): for paragraph, table, bullet list, heading, rule: "looking and clicking save nothing; click then type keeps both comments"; "focus and type at once (no click) keeps both comments"; "comments made in the app are kept by the first edit"; "Undo depth is today's, and a comment whose words are typed over still detaches".
- Spec tsc (brief's command) on `tests/ow-comment-keep.spec.ts`: exit 0, no output.

## Check output (first runs, before the guard line; superseded by "Final runs")
- TSC `npx tsc -b`: `tsc=0` (an earlier run showed `src/storage.ts(144,35)`/`(148,25)` TS18047, T1045's file, gone on the next run).
- UNIT `npx vitest run src/editor/mountRepair.test.ts src/app/writerBridge.test.ts src/editor/commentAnchors.test.ts` (`unit.log`): `Test Files  3 passed (3)` / `Tests  150 passed (150)`, 0 skipped.
- RATCHET + GUARDS `npm test -- src/fileSize.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` (`guards.log`): `Test Files  4 passed (4)` / `Tests  35 passed (35)`. `commentAnchors.ts` has no budget entry (484 lines before, 513 after).
- E2E Chromium, new spec + every comments spec (`e2e-1.log`): `Running 36 tests using 3 workers` / `36 passed (2.1m)` / `slot 1 released (OW-1) status=0`, 0 skipped (ow-comment-keep 20).
- E2E Chromium, sc-bodies + sc-off + w0-writer-shape + my-undo (`e2e-2.log`): `Running 36 tests using 3 workers` / `36 passed (1.2m)` / `slot 2 released (OW-1) status=0`, 0 skipped.
- WEBKIT (`webkit.log`, before the guard): `Running 21 tests using 2 workers` / `browser: webkit` / `21 passed (2.1m)` / `slot 2 released (OW-1) status=0`.

## Mac-only check
- Open a project whose section ends in a table (or list, heading, rule), with a comment on words in it and one before it. Click in the section: the save mark does not change. Type one letter: both comments stay in the Comments list as attached, and "Go to passage" selects their words. Cmd+Z once: only the letter goes, and the comments stay attached.

## Document lines
None needed (a fault fix; nothing new a writer sees). For the limitations list, if wanted: "A comment in a section that ends in a table, list, heading or rule now stays attached through the first edit."

## Final runs (after the guard line; these are the record)
- TSC `npx tsc -b`: `tsc=0`, no output.
- UNIT `npx vitest run src/editor/mountRepair.test.ts src/app/writerBridge.test.ts src/editor/commentAnchors.test.ts` (`unit-final.log`): `Test Files  3 passed (3)` / `Tests  151 passed (151)`, 0 skipped (commentAnchors 43, of which 19 new).
- BUDGET + RATCHET + GUARDS `npm test -- src/layoutPrimitives.test.ts src/fileSize.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` (`guards-final.log`): `Test Files  5 passed (5)` / `Tests  38 passed (38)`. No budget number touched.
- Spec tsc (brief's command) on `tests/ow-comment-keep.spec.ts`: `spec-tsc=0`, no output.
- E2E Chromium, ow-comment-keep + comments + p07-hs-comment-item + p07-hs-comments, output `v7/OW-1-final1` (`e2e-final1.log`): `Running 36 tests using 3 workers` / `36 passed (1.9m)` / `slot 1 released (OW-1) status=0`, 0 skipped.
- E2E Chromium, sc-bodies + sc-off + w0-writer-shape + my-undo, output `v7/OW-1-final2` (`e2e-final2.log`): `Running 36 tests using 3 workers` / `36 passed (1.2m)` / `slot 2 released (OW-1) status=0`, 0 skipped.
- WEBKIT browser-identity + ow-comment-keep, output `v7/OW-1-final-wk` (`webkit-final.log`): `Running 21 tests using 2 workers` / `browser: webkit` / `21 passed (2.2m)` / `slot 2 released (OW-1) status=0`, 0 skipped.
- Undo depth logged in every run: paragraph `after a click 0, after two typed steps 2`; table, bullet list, heading, rule `1` and `3` (same as the untouched tree).
- Build hygiene: w2-opus-i built doctored copies of `src/editor/useSectionWindow.ts` (scrolling mode only) between 15:05 and 15:09:54 restore (#5572, #5575). `e2e-final1` (normal path and comments only) was built in that window and could have carried it, which does not touch the normal path; `e2e-final2` (sc-bodies, the mode) and `webkit-final` were built after 15:09:54.
- 2026-12-16 15:15 `done`; in review. `useSectionEditor.ts`, `mountRepair.ts`, `mountRepair.test.ts` registered but not edited (`cmp` with `notes/approved/OW-1-base/` equal).
