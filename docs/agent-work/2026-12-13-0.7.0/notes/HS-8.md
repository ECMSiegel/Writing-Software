# HS-8 -- A comment's line and quoted words (T875), w1d-opus-v

Status: CLAIMED (checked in the browser preview; not confirmed by the owner, not run in the Mac app).

## What changed
- `src/organization/CommentsPanel.tsx`: the item's small line writes the kind from a map, `KIND_NAME` (`comment` to "Comment", `task` to "Task"), not from CSS, so it reads "Comment -- Introduction". The quote is shown in curly quotation marks: `“<quote>”`. Built on the approved HS-7 copy.
- `src/organization/organization.css`: new rule `.feature-item blockquote { margin: 0; color: var(--muted); }`. The quote now starts on the item's left edge, without the browser's 40 px indent. The zero margin is not counted, so the budget is unchanged.
- `tests/p07-hs-comment-item.spec.ts` (new). Cases:
  - "the small line names the kind and section; the quote sits at the item's left edge in curly quotes"
  - "a 400-character quote wraps inside its item, is not cut, and the small line is unchanged" (run at 1600 x 900 and at 850 x 600)
  - "a task's small line reads Task"
  - "HS-8 shots: the word and the long quote, light and dark"
- `tests/my-find-project.spec.ts` (spec found, registered with `files add`): lines 235, 250 and 261 read the quote's plain text. They now expect `“cat”` / `“dog”`. Nothing else in that spec changed.

Step 4, `grep -rn "comment --\|task --" tests src`, found no matches either before or after the change. The only spec that read the old form of the quote was `my-find-project.spec.ts`, listed above. `tests/editor-toolbar.spec.ts:390` uses `toContainText(paragraph)`, which still matches inside the quotation marks, so it was left unchanged.

## Fail-first (untouched product tree), `node_modules/.cache/personal-word-beta/v7/HS-8-logs/failfirst.log`
```
    Expected: "Comment -- Introduction"
    Received: "comment -- Introduction"
           - unexpected value "task -- Opening"
  4 failed
    tests/p07-hs-comment-item.spec.ts:84:3 › HS-8 comment item › the small line names the kind and section; the quote sits at the item's left edge in curly quotes
    tests/p07-hs-comment-item.spec.ts:96:3 › HS-8 comment item › a 400-character quote wraps inside its item, is not cut, and the small line is unchanged
    tests/p07-hs-comment-item.spec.ts:114:3 › HS-8 comment item › a task's small line reads Task ───
    tests/p07-hs-comment-item.spec.ts:124:3 › HS-8 comment item › HS-8 shots: the word and the long quote, light and dark
test-slot: 00:33:04 slot 1 released (HS-8) status=1
```
All four cases failed at the kind line first, so the edge and quote checks after it were never reached in that run.

## Checks
- TSC, `npx tsc -b`: exit=0 (`HS-8-logs/tsc.log`, empty).
- BUDGET + GUARDS, `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` (`HS-8-logs/budget-guards.log`):
```
 Test Files  4 passed (4)
      Tests  36 passed (36)
```
- Test-file tsc on `tests/p07-hs-comment-item.spec.ts tests/my-find-project.spec.ts`: exit=0.
- E2E: the card's three specs plus `tests/my-find-project.spec.ts`, because I edited it (`HS-8-logs/accept.log`):
```
Running 69 tests using 3 workers
  6 skipped
  63 passed (1.8m)
test-slot: 00:37:51 slot 2 released (HS-8) status=0
```
  - p07-hs-comment-item: 4 of 4 passed.
  - comments.spec: 2 of 2 passed.
  - my-find-project: 9 of 9 passed, including the ED-6 comment-quote case.
  - layout-invariants: 48 passed, 6 skipped. The skipped ones are the BASELINE T8 screenshot cases, the same as before. The T8 case "comment items are evenly spaced with equal space above and below each divider" passed.

## Pictures (SHOTS), in `node_modules/.cache/personal-word-beta/v7/HS-8/p07-hs-comment-item-HS-8-c-606f1-e-long-quote-light-and-dark/`
Start: section "Introduction" with one comment on the word "date" ("Check the date") and one on a 400-character selection ("A long one"). Action: open the Comments page. Question: do both items show the kind and section on one line, with the quoted words under it at the same left edge?
I opened all four pictures from this run with the Read tool:
- `hs8-two-comments-2560x1415-light.png`: both small lines read "Comment -- Introduction" on one line. "“date”" and the long quote start on the same left edge as the small line, the checkbox and Go to passage. The quote text is muted grey. The long quote wraps in 4 lines inside the item, and its last line ends with the closing curly mark. Yes.
- `hs8-two-comments-2560x1415-dark.png`: the same in dark, with the quote in muted grey. Yes.
- `hs8-two-comments-850x600-light.png`: sidebar tucked. Same layout, and the long quote wraps in 4 lines inside the column's right edge. Yes.
- `hs8-two-comments-850x600-dark.png`: the same in dark. Yes.
Nothing odd in any of the four.

## Mac-only check
Not run in the built app. On a real Mac: comment on a word, then open Comments. The line reads "Comment -- <section>", and the word sits under it in curly quotes, flush with the item's left edge, in grey.

## Document lines
- User guide, Comments: "Each comment shows its kind and section (for example, Comment -- Introduction), and the words it is attached to, in quotation marks."

## For the coordinator / reviewer
- I added `tests/my-find-project.spec.ts` to this card (three expected strings, now in curly quotes). The card's step 4 asks for any spec that reads the old form to be rewritten; this spec read the quote's old plain form.
