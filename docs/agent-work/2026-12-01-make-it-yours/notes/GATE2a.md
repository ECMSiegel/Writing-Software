# GATE2a (T480): Cmd+Z after Replace all empties the editor

## Cause
Not a wave 2 App/save/undo-stack regression. It is ProseMirror's history grouping: edits less than 500 ms apart
(newGroupDelay) that touch the same text join one undo step. `Playwright fill` (typing) and then `Replace all` came
<500 ms apart on today's fast machine (413 ms measured), so `replaceAll` (src/editor/find.ts) was folded into the
typing step, and one Cmd+Z undid both: back to the empty document. Earlier approvals ran under load average ~860, so
the gap was always >500 ms and the test passed. A person cannot type and replace within 500 ms, so the risk to real
writing is low, but "Replace is its own undo step" was never actually guaranteed. Same for `replaceCurrent`.

## Reproduction / characterisation (scratch spec node_modules/.cache/personal-word-beta/T480/char.spec.js, logs char*.log)
- Spec alone: fails line 46, received "" (repro.log).
- A: 1.5 s between fill and Replace all: undo gives the cat text; stored project and a reload also show the cat text.
- B: plain typing then Cmd+Z: only the last typing undone, text intact. C: find bar closed before Cmd+Z: fine (with delay).
- D/E: Replace all <500 ms after fill (exact spec flow, fill->replace 413 ms): Cmd+Z gives empty. F: same flow with a 700 ms
  pause before: passes. So timing, not bar state. The undo is the editor's own history (project undo stack is not involved:
  fill and find edits push no stack entry). The empty text is a normal undo (Redo brings it back); I did not find a path that
  saves empty without an undo step.
- Suspects T478 / T470 / T479 / App routing: not the cause (F passes on the same build).

## Fix
src/editor/find.ts: `closeHistory(tr)` (from @tiptap/pm/history) on the transaction in `replaceCurrent` and `replaceAll`,
so each starts its own history group. Cross-project guards, Writer key, spec and save-queue untouched.

## Pinned by
src/editor/find.test.ts, two new tests "replace all / replace one right after typing is still its own undo step (T480)".
Failing before the fix (unit-fail.log): `expected '' to be 'a b a b a'` and `expected '' to be 'a b a'`.
After: find.test.ts 18/18.

## Checks
Slot run (checks.log, out T480-out): my-find, shortcuts, writing, my-duplicate-editor, my-multi-delete, revisions,
my-history, my-save-switch, my-language-views: 35 passed, 1 failed (my-language-views.spec.ts:85, see below).
my-find.spec.ts:15 passes. `npx tsc -b`: clean.

## my-language-views.spec.ts:85 ("Zeta eta theta.1")
Failed again in my run (5 s of polling, so not a transient). The error-context DOM shows the footnote marker at the END of
the text ("...Zeta eta theta." then footnote 1), not after "gamma." The test's setup (Home, 17 x ArrowRight, then click
Research/Notes, Insert footnote at cursor) did not leave the caret after "gamma." under load (keys lost or caret reset),
so the marker sat at the end and the last sentence legitimately includes its trailing marker (sentenceSpans keeps the
leaf). Verdict: timing flake in the test's setup (races on caret placement after fill), not a product defect in
LanguageViews.tsx / languageViews.ts (selection offsets are one character per leaf, correct). A test fix (assert the
marker sits after "gamma." before opening Views, or set the selection with setTextSelection) belongs to the owner of
tests/my-language-views.spec.ts; not changed here. Cause of the lost caret is inferred, not proven.
(Minor, separate: the view's text is refreshed 250 ms after a document change, so a bar clicked inside that window
maps to the previous text; not what failed here.)

## Opus review, 2026-12-02 -- APPROVED (no required changes)
1. Diagnosis confirmed independently. prosemirror-history (one copy, 1.5.1) joins a transaction to the previous group when
   it comes <500 ms later AND touches the previous ranges (`applyTransaction`/`isAdjacentTo`); `fill` covers the whole
   text, so every match is adjacent. Scratch vitest (node_modules/.cache/personal-word-beta/T480-review/nofix.rtest.ts)
   mocks only `closeHistory` to a no-op: typing then replaceAll/replaceCurrent, one undo -> "" (pre-fix behaviour), and the
   worker's char.log D (no wait before Replace all, 2.5 s wait before Cmd+Z -> empty) shows the gap before the REPLACE is what
   matters. Cmd+Z path: fill and find edits go through mutate without `undo`, so no pushUndo; `edit.undo` then uses the
   editor's history. Scratch browser spec (T480-review/rev.spec.js, rev.log): after Cmd+Z, Cmd+Shift+Z brings the "dog" text
   back (editor history; the project stack has no redo); after the undo the stored folio.preview.project.* holds the cat text
   and a reload shows it, both with and without a wait. No App/save/undo-stack path empties writing. (That browser run's
   fill->replace gap was 653 ms, so the <500 ms browser case rests on the worker's D/E logs and the 5x spec run below.)
2. Fix: `closeHistory` from @tiptap/pm/history (already a dependency; package.json/lock unchanged since 61b1c1f), applied
   to the replace transaction itself. Replace all stays one undo step (all matches in one tr). Marks/atoms code unchanged.
   Typing AFTER a replace: replaceCurrent then typing over the next (selected) match -> separate step. replaceAll then typing
   within 500 ms right next to the FIRST replaced match joins the replace (one undo takes both). Not required: focus is in
   the find bar after Replace all, so a person cannot get back into the text at that spot in 500 ms. No close-after needed.
3. Tests: the two new unit tests fail without closeHistory (worker's unit-fail.log; my mock run reproduces the empty undo)
   and assert exact text. `npx vitest run src/editor/find.test.ts` 18/18. my-find.spec.ts:15 alone --repeat-each 5,
   workers 1: 5 passed. my-find, shortcuts, writing, revisions, my-duplicate-editor: 22 passed. `npx tsc -b`: clean.
4. Same hazard elsewhere (follow-ups, not blocking): keyboard one-shots on the block being typed in -- Block quote
   (Cmd+Shift+B), Heading 1/2 (Cmd+Alt+1/2) in src/actions/defs/format.ts:19-22 -- and paste right after typing: a fast
   typist can trigger them <500 ms after the last keystroke, and one Cmd+Z then also removes that typing burst (it is not
   lost: Redo restores). Optional follow-up: closeHistory on those commands. Split/merge section are project-stack entries
   (newer than the editor transaction, so undone alone); Headings list, table merge, citation and long-quote dialogs need a
   mouse trip or dialog and cannot plausibly land within 500 ms.
5. my-language-views.spec.ts:85: worker's reading of the product code is right. MY53 decided U+FFFC counts as a closing mark
   after . ! ? so a marker that follows a full stop belongs to THAT sentence (MY39 did the same for sentence focus). With the
   marker truly after "theta.", selecting "Zeta eta theta.1" is the intended behaviour; with it after "gamma.", the last
   sentence is "Zeta eta theta." (the spec's bar 0 check uses toContain for exactly this reason). Test-setup issue only:
   T481. Minor note (not blocking): the 250 ms view refresh after an edit.
