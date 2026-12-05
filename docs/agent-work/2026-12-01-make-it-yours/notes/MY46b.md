# MY46b: own undo step for Block quote, Heading 1/2 and paste (T485)

## Change
- src/actions/defs/format.ts: Block quote, Heading 1 and Heading 2 run `closeHistory` on their transaction first (helper `ownUndoStep`), as src/editor/find.ts does for Replace.
- src/editor/tables.ts (tablePasteGuard.handlePaste): dispatches an empty `closeHistory` transaction before any paste, so the paste is a new undo step. Paste is not handled in src/Writer.tsx, so T408's file is untouched.
- tests/my-undo-steps.spec.ts: one page.evaluate per case (type, command or paste, one undo), so the timing is inside one tick.

## Fail-first (unfixed code, idle machine, slot run 23:53)
- paste test: FAILED. Expected "Typed text", received "" (the paste joined the typing step).
- Block quote / Heading 1 / Heading 2 test: PASSED on unfixed code in this harness. So this test does not yet show the bug for those commands. Likely reason: the command's change does not touch the typed range the way a paste does (prosemirror-history groups only adjacent changes within 500 ms). Not resolved; the closeHistory line is applied per the ticket, and the reviewer should decide whether a different scenario is needed.

## Plan differences
- Format test not shown failing (see above).

## Fixed run
See T485 check output in the done note.

## Opus review, 2026-12-03 (agent-63b1): REJECT
The fix is right in what it changes. It goes back for a test that can fail and one safety point.
Evidence (headless editor, documentExtensions, caret in the typed paragraph, base code path = `chain().toggleX().run()`):
- Type "Typed text", then Heading 1 or Heading 2, then one undo: base leaves an EMPTY doc (joined); through runAction (fixed) it keeps "Typed text".
- Type, then Block quote, one undo: never joins, even on base (a wrap only touches the points just outside the paragraph). But type, Enter, then Block quote on the new empty paragraph, one undo: base leaves an EMPTY doc; fixed keeps "Typed text" and the empty second paragraph.
- So the notes' reason ("the command does not touch the typed range") is wrong for headings; the browser test passing on "unfixed" code for headings is unexplained.
Required changes:
1. Add a unit test outside src/actions/defs (e.g. src/editor/undoSteps.test.ts, register it with `files add`), built like `make()` in src/editor/find.test.ts. Put the caret in the typed paragraph (setSelection to 1, then insertText with no position), run each command through runAction, then one undo: (a) Heading 1 and (b) Heading 2 right after typing keep "Typed text" and drop the heading; (c) Block quote after typing then Enter (splitBlock) keeps "Typed text" plus the empty paragraph and drops the block quote. Show all three failing with format.ts lines 22, 24 and 25 reverted to d73ceb9, and save that output.
2. src/editor/tables.ts:539: the closeHistory dispatch sits above the try, against the file's own rule at 517-518 (nothing in this handler may throw, or the browser pastes natively). Make it throw-safe (move it inside the try, or wrap it).
3. tests/my-undo-steps.spec.ts: change the block quote case to type, Enter, then the chord (the current case cannot fail). Rerun the spec once with format.ts genuinely reverted; if Heading 1/2 still pass in the browser, say why in these notes. In the same slot run tests/pages-gap.spec.ts:362 (paste undo/redo), since every paste now dispatches one more transaction.
Rulings:
- Paste coverage: tablePasteGuard's handlePaste is plugin 17 of the editor's paste handlers; only Link's handlePasteLink (priority 1000) runs earlier and can take a paste (a bare URL over a selection). That paste only adds a link mark, which undo history never merges with typing (probe: one undo removed only the link, "Typed text" kept). Nothing else in src handles paste. So putting the close in tablePasteGuard covers every paste that can join typing: accepted, no change.
- Plan difference "format test not shown failing": not accepted; replaced by required changes 1 and 3.
- Block quote closeHistory: keep (it does matter after Enter).

## Repair, 2026-12-03 (agent-bf4a, answering the Opus REJECT above)
Three changes, nothing else.

1. New unit test `src/editor/undoSteps.test.ts` (outside src/actions/defs). Built like make() in find.test.ts. Caret in the typed paragraph, commands through runAction, then one undo (prosemirror-history undo). Cases: Heading 1, Heading 2, and Enter then Block quote.
   Fail-first, format.ts lines 22, 24, 25 reverted by hand to d73ceb9 (log: node_modules/.cache/personal-word-beta/T485-unfixed-vitest.log). All three FAIL; each keeps no "Typed text" after one undo:
   - Heading 1: expected ["paragraph:Typed text"], received ["paragraph:"]
   - Heading 2: expected ["paragraph:Typed text"], received ["paragraph:"]
   - Block quote after Enter: expected ["paragraph:Typed text","paragraph:"], received ["paragraph:"]
   Format.ts restored at once with Edit (grep: 3 lines with ownUndoStep(c)). Fixed run (log: node_modules/.cache/personal-word-beta/T485-fixed-vitest.log): "Tests 3 passed (3)".
   Note: the test compares block types and text, not attributes (the editor adds default paragraph attributes, which made a full toJSON compare fail for reasons unrelated to undo).

2. src/editor/tables.ts handlePaste: the closeHistory dispatch is now inside its own try/catch, placed above the isInTable check (it must run for every paste, not only table pastes). Nothing in the handler can throw from it now.

3. tests/my-undo-steps.spec.ts: the block quote case is now type, Enter (splitBlock), then the Block quote chord. Text compared after trim (the empty paragraph after Enter adds a trailing line break in getText).
   Browser run on reverted format.ts (slot 2, log node_modules/.cache/personal-word-beta/T485-reverted.log): the block quote case FAILS: "Expected: Typed text / Received: ''". Build was made with format.ts reverted, format.ts restored right after the build, then the built folder was tested.
   The spec stops at the first failing case, so the Heading 1 and Heading 2 cases did NOT run in this browser run on reverted code. The browser run therefore does not say whether the headings pass on reverted code. The headless unit test above (same runAction path) shows they fail on reverted code. The earlier note that the heading case "passed on unfixed code" is superseded by that headless result. A reverted run of the headings alone would be needed to settle the browser question; not done here.
   Same slot run: tests/pages-gap.spec.ts "undo and redo of a page-filling paste keep every line on a page" (line 362): PASSED on reverted format.ts (it covers paste, not headings).
   Fixed run (slot 2, log node_modules/.cache/personal-word-beta/T485-fixed.log): 3 passed: my-undo-steps Block quote/Heading 1/Heading 2 (one test), my-undo-steps paste, pages-gap:362.

Checks:
- npx vitest run src/editor/undoSteps.test.ts src/editor/tables.test.ts: Test Files 2 passed, Tests 94 passed.
- npx tsc -b: exit 0, no errors.
- Browser: see items 3 above (reverted: 1 failed, 2 passed; fixed: 3 passed).
- Screenshots: none (no visible change).

Plan differences: none new. Paste coverage ruling (tablePasteGuard only) kept as the reviewer accepted it.

## Opus review (second), 2026-12-03 (agent-f365): APPROVE
- Required change 1 done: src/editor/undoSteps.test.ts (outside defs, via runAction, one undo). Fails 3/3 on reverted format.ts (T485-unfixed-vitest.log: each case leaves an empty paragraph); passes now (with tables.test.ts: 94 passed, rerun by the reviewer). tsc -b clean.
- Required change 2 done: tables.ts handlePaste, the closeHistory dispatch has its own try/catch and the catch wraps only that dispatch; the paste guard below it is unchanged.
- Required change 3 done: the spec's block quote case is type, Enter, chord, and it failed on reverted format.ts in the browser (T485-reverted.log).
- Unit test is enough. The browser heading cases are weak, and here is why (inferred, partly probed): each case starts with clearContent right after the previous case. On base code, clearContent, the typing and the heading all join one undo group, so the one undo goes back to the PREVIOUS case's end state, which already reads "Typed text". So on reverted code those two cases would pass anyway. Probe (node_modules/.cache/personal-word-beta/T485-review-probe/): base path, previous doc "Typed text", then clear + type + toggleHeading + one undo gives "Typed text" again. The headless test settles the headings.
- Note (not required): in tests/my-undo-steps.spec.ts give each case its own typed text (for example "Typed one", "Typed two"), or close history after clearContent, so the heading cases can fail in the browser too.
