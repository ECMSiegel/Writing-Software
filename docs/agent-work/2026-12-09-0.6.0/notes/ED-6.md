# ED-6 notes (T694, b4-ed6) -- Replace in project also changes synopses, a fragment's origin context and comment quotes -- CLAIMED, not VERIFIED

## Step 1: re-anchoring after `mutate` -- old or new quote?
Read `src/editor/commentAnchors.ts`. Two paths run in `withCommentRevisions` (the boundary `mutate` calls):
- With an exact editor transaction (typing): `mapCommentAnchors` checks the anchor against the OLD document (`transaction.before.textBetween(...) !== annotation.quote`, the old quote), then maps positions and sets `quote` from the NEW document.
- With no transaction (a project-level change such as Replace in project, split, merge): the section's revision goes up by one and every annotation of that section is detached unless `keepsValidRebase` holds: its anchor already carries the NEW revision, and `resolveCommentAnchor(annotation, newDoc)` finds the annotation's `quote` (the new quote) at `anchor.from..to` with the stored prefix and suffix. So here the comparison is against the NEW quote and the NEW document.
Consequence (found before any code, confirmed by the browser test): BEFORE this card a Replace in project that changed a section's text detached every comment in that section, whatever the quote. Rewriting `quote` alone would not keep a comment attached. So the card needs one more step than it lists: for a comment that was attached and whose quote changed, `replaceInProject` re-anchors it itself (same as split and merge do): the new quote is looked up in the new section text with `migrateLegacyCommentAnchor` and, when it is found exactly once, the new anchor (new `contentRevision`) is stored. If it is found more than once or not at all, the comment is detached by the usual rule (it was detached before too). Comments whose quote did NOT change keep today's behaviour (a changed section detaches them): not touched, not asked.

## What changed
- `src/organization/replaceAll.ts`: `replaceEntry` rewrites `synopsis` and `origin.context` with `replaceInText` (`content`, `text` and `contentRevision` rules unchanged: a synopsis-only change leaves them alone). New `replaceInQuote` (Whole word off: `replaceInText(quote)`; Whole word on: search `prefix + quote + suffix` and rewrite only matches wholly inside the quote; with no anchor, leave the quote). New `replaceInAnnotations` (rewrites `quote` only, never `text`; re-anchors as described above; returns the same `annotations` array when nothing changes). `replaceInProject` now returns `{ project, replaced, hidden }`; every synopsis, origin and quote change counts in `replaced` and in `hidden`; the footnote count from ED-5 is in `replaced` only. Header comment updated. The schema is built once, on first use.
- `src/app/overlays/replaceInProject.tsx`: count line reads "N matches in the project", and with `hidden > 0` "N matches in the project (M in synopses, fragment origins and comment quotes)". The notice still reads "Replaced N".
- Tests: `src/organization/replaceAll.test.ts` (9 new cases), `tests/my-find-project.spec.ts` (1 new case, and a small `main` helper).

## Fail-first
Unit, untouched `replaceAll.ts` (before my edit), the 9 new cases: `Tests 7 failed | 25 passed (32)`. The 2 new cases that pass on the untouched tree are the two "nothing changes" ones: Whole word with a quote that is only part of a longer word ("tomcat"), and a quote that is no longer unique after the replace (detached, as it always was). The other 7 fail (synopsis and origin, body count not in `hidden`, quote rewrite with the comment text kept, same annotations array, Whole word on a whole word, Whole word with no anchor, comment stays attached through the mutation boundary). The card expects "the comment-text case passes" on the untouched tree; mine asserts the quote and the text together in one case, so it fails on the quote.
Browser, scratch copy (ruling 43: nothing doctored in the shared tree; a copy of `src`, `tests`, `scripts`, config and two asset folders at `/private/tmp/claude-502/s/133683773634/scratchpad/ed6tree`, with `replaceAll.ts` there switched back to the old behaviour by `false &&` / `true ||` lines; log `node_modules/.cache/personal-word-beta/v6/ED-6-logs/failfirst2.log`):
```
✘ tests/my-find-project.spec.ts:217 › ED-6: Replace in project changes the quoted words of a comment, the comment stays attached, and one Cmd+Z puts the old word back
  Expected substring: "2 matches in the project (1 in synopses, fragment origins and comment quotes)"
  Received string:    "...1 match in the project..."
1 failed
```
The test got that far, so the comment was made, Comments showed quote "cat" and an enabled "Go to passage" before the Replace dialog.

## Check output
- TSC: `npx tsc -b` exit 0 (`ED-6-logs/tsc.log`).
- UNIT: `npm test -- src/organization src/editor/commentAnchors.test.ts src/fileSize.test.ts src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> 15 files, 181 tests passed, includes BUDGET, GUARDS, RATCHET (`ED-6-logs/unit.log`).
- E2E (slot 2): `tests/my-find-project.spec.ts tests/comments.spec.ts` -> 12 passed, 0 failed (`ED-6-logs/accept3.log`). Two earlier runs failed on the test's own steps (the Comments panel stands where the document is, and the search hides sections that no longer match); fixed in the test only.
- Chicago snapshot test: not run (Decision 20); no export code changed.

## Card vs code
1. Card says (step 2, browser test, and step 6): rewriting `quote` is what makes the comment follow; code says a body change detaches comments whatever the quote (`withCommentRevisions`, no transaction path), so a re-anchor step is also needed. Done as above (still inside `replaceAll.ts`, imports `migrateLegacyCommentAnchor`; `commentAnchors.ts` untouched). The Stop-and-ask ("rewriting quote changes whether a comment attaches in either direction of the Undo") is not met: Undo restores the saved project exactly (`restore: true` skips comment remapping), and the browser test checks both directions (attached after Replace, attached again after Cmd+Z).
2. Card's "Provides the `hidden` field": done. Callers reading only `project` and `replaced` need no change.

## Chicago output lines
None.

## Screenshot list
None. The count line only gets a parenthesis of plain text; no CSS, no new element. "Before you touch the interface" checked: no spacing, colour, type, hover or motion rule touched.

## Mac-only check (hand-test sheet)
1. In the Mac app: select a word in a section, add a comment on it, then Replace in project (word -> other word): the dialog count reads "N matches in the project (1 in synopses, fragment origins and comment quotes)"; after "Replace all" the Comments panel shows the new word as the quote and "Go to passage" works; Cmd+Z brings the old word and the comment back attached.
2. A comment on a word that appears twice in its section after the replace is shown as "Detached from text" (Reattach to selection works).

## Limitations lines
- Replace in project also changes a section's synopsis, a fragment's origin context and the quoted words of a comment (never the comment's own text). A comment on replaced words is kept attached when the new words appear once in their section; otherwise it is detached and can be reattached to a selection. Comments on other words in a changed section are detached, as before.

## Document lines
- user-guide (Find): "Replace in project also changes synopses, a fragment's note of where it came from, and the words a comment is attached to. The count in the dialog says how many of the matches are in those places the page does not show. The comment's own text is never changed."
