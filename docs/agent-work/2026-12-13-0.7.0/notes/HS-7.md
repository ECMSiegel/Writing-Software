# HS-7 notes (w1d-opus-v) -- CLAIMED

## What changed
- `src/organization/CommentsPanel.tsx`:
  - The page title is "Comments" (the sidebar row's name), in a `row` header. `h1.row-label` comes first, then "Add task" in `row-trail`, with a 16 px `Plus` icon before its words.
  - The Show resolved `<label>` is a `cluster gap-2`, and the `{" "}` is gone.
  - The empty state reads "No unresolved comments or tasks. Select words in a section and choose Comment on selection, or choose Add task." (default H10). The action's label is read with `getAction("commentOnSelection")?.label` and never typed. If the label were missing, the card's fallback "Select words in a section and use the comment button." is written.
- `src/organization/organization.css`:
  - `.feature-panel` padding value changed (same declaration) to `var(--space-6) max(var(--space-5), calc((100% - 710px) / 2))`. This is the 710 px centred column of Read (default H8).
  - New `.feature-panel header { --edge: 0px }`, so the row header's title and Add task sit on the column's edges.
  - The comment above the rules is updated to say the header is a `.row`. The spacing count is unchanged (BUDGET passes; `--edge` is a custom property, not counted).
- `src/app/Topbar.tsx`: the breadcrumb writes "Comments" when `destination === "comments"`. It used to write "Manuscript".
- `tests/p07-hs-comments.spec.ts` (new). Cases:
  - `HS-7: the Comments page is one column named Comments, with a quiet Add task and a hint`
  - `HS-7 (a) no items, (b) one long quotation, (c) twelve items, at 1600 x 900`
  - `HS-7 (a) no items, (b) one long quotation, (c) twelve items, at 850 x 600`
  - `HS-7 shots: the Comments page empty, with one long quotation, with twelve items scrolled to the end, 2560 x 1415`, `... 1240 x 840`, `... 850 x 600`

  The comment button is pressed at 1600 x 900 (the helper puts the window size back after), because at a narrow window it may sit in the toolbar's overflow. At 850 x 600 the helper tucks the revealed overlay sidebar again (mouse away, or Escape) so it does not lie over the page.

## Specs found
- `tests/ws-footer-counts.spec.ts` (registered on T874 with `files add` before the edit). Line 36 expected the heading "Comments & tasks". That is the card's stop-and-ask condition ("a spec outside this list reads 'Comments & tasks'"). I asked (#5404); the coordinator confirmed the default. Only that line's expected name changed, to "Comments".

## Fail-first (untouched product tree), `node_modules/.cache/personal-word-beta/v7/HS-7-logs/failfirst.log`
```
  ✘  1 tests/p07-hs-comments.spec.ts:81:1 › HS-7: the Comments page is one column named Comments, with a quiet Add task and a hint (9.4s)
  ✘  2 tests/p07-hs-comments.spec.ts:104:3 › HS-7 (a) no items, (b) one long quotation, (c) twelve items, at 1600 x 900 (3.4s)
  ✘  3 tests/p07-hs-comments.spec.ts:104:3 › HS-7 (a) no items, (b) one long quotation, (c) twelve items, at 850 x 600 (3.5s)
  ...
    Error: expect(locator).toContainText(expected) failed
    Expected substring: "Comment on selection"
    Received string:    "Comments & tasksAdd task Show resolvedNo unresolved comments or tasks."
    Error: (a) empty: Add task has an icon
    Expected: true
    Received: false
  6 failed
test-slot: 23:47:33 slot 2 released (HS-7 failfirst) status=1
```
The three picture cases also failed in that run, but for a fault in my test: `check()` on a box whose item leaves the list once resolved. It was fixed (click, then wait for the count) before the passing runs. Two later test faults, both fixed: the narrow-window overlay sidebar lying over the page (accept.log, 850 x 600 timeouts), and a check for that overlay that also matched the docked sidebar (run2.log).

## Checks (Decision 18, `plancheck.py --checks HS-7`)
TSC: `npx tsc -b`, no output (exit 0), run after the product edits.
BUDGET and GUARDS: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`:
```
 Test Files  4 passed (4)
      Tests  36 passed (36)
   Start at  00:19:20
```
Test-file tsc (brief rule 35) on `tests/p07-hs-comments.spec.ts tests/ws-footer-counts.spec.ts`: no output, exit 0.

E2E: the card's command, with the found spec `tests/ws-footer-counts.spec.ts` added (`E2E(found)`). From `node_modules/.cache/personal-word-beta/v7/HS-7-logs/accept3.log`, last lines:
```
  6 skipped
  79 passed (3.1m)
test-slot: 00:24:49 slot 2 released (HS-7) status=0
```
- 0 failed.
- The 6 skipped are the layout-invariants T8 screenshot cases, BASELINE's 6 for that file.
- comments.spec (2), features.spec (10) and fp-quiet-scroll.spec (13, including "the Comments panel hides its bar and fades") passed, as did ws-footer-counts.
- All 6 new p07-hs-comments cases passed. The (c) checks are the Reach: the last of twelve items is fully in view after scrolling to the end; the heading and Add task are back in place after scrolling back; Add task opens its dialog.

The earlier run (`accept2.log`, 79 passed, 6 skipped) had the same result before the picture helper was fixed. That fix (blur, then wait for animations to end) changed no assertion.

## Pictures (SHOTS), in `node_modules/.cache/personal-word-beta/v7/HS-7/` (the "HS-7 shots" case folders)
For each of 2560 x 1415, 1240 x 840 and 850 x 600, in light and dark:
- `hs7-empty-<size>-<scheme>.png`. Start: a new project. Action: open the Comments page from the sidebar.
- `hs7-one-long-quotation-<size>-<scheme>.png`. Start: one comment on a 447-character selection. Action: open the Comments page.
- `hs7-twelve-top-<size>-<scheme>.png`. Start: six comments, six tasks, three tasks resolved, Show resolved on (twelve items). Action: open the page.
- `hs7-twelve-end-<size>-<scheme>.png`. Same start. Action: the page scrolled to its end.

Question for each: do the title, Add task and the items read as one column; does a long quotation stay inside its item; for twelve-end, is the last item fully in view?

Viewed: all 24 pictures from the accept3 run (files dated Dec 16 00:23, run whose log is `accept3.log`), each opened with the Read tool. Descriptions from older runs (run3, accept, accept2) are removed; those folders were emptied by later runs and are not evidence.

2560 x 1415 (sidebar docked at the left, page column centred, about 710 px wide):
- `hs7-empty-2560x1415-light.png`: empty state. Title "Comments" and "+ Add task" on one row; Show resolved and the hint below share the title's left edge; the hint's right end lines up with Add task's. One column. Hint names "Comment on selection". Top bar reads "Comments". Nothing odd.
- `hs7-empty-2560x1415-dark.png`: same as light, dark colours. One column. Nothing odd.
- `hs7-one-long-quotation-2560x1415-light.png`: one comment. Title, Add task, checkbox row, item line, Go to passage/Delete and the divider share one column; the divider ends at Add task's right edge. The quotation wraps in 5 lines inside the item. Odd (HS-8's): quote indented about 40 px by the browser's blockquote margin; item line reads "comment -- Opening" in lower case.
- `hs7-one-long-quotation-2560x1415-dark.png`: same as light. One column; quotation inside the item. Same HS-8 notes.
- `hs7-twelve-top-2560x1415-light.png`: twelve items, Show resolved ticked, at the top. A long quotation item per comment (A long quotation, Comment 2 to 6 visible); all quotations wrap inside the column. One column. Sidebar lists the twelve under Comments (cut at Task 3 by the sidebar's own height; existing behaviour, not HS-7's).
- `hs7-twelve-top-2560x1415-dark.png`: same as light. One column; quotations inside. Nothing else odd.
- `hs7-twelve-end-2560x1415-light.png`: scrolled to the end. Comment 4 to Task 6 visible; Task 6, its Go to passage/Delete and its divider fully in view above the footer line. Tasks 4 to 6 ticked. A faded Go to passage/Delete line shows at the very top under the top bar (the scroll fade, existing). One column.
- `hs7-twelve-end-2560x1415-dark.png`: same as light. Last item fully in view. Same faded top line.

1240 x 840 (sidebar docked; column centred in the pane):
- `hs7-empty-1240x840-light.png`: empty state. Title and Add task on one row; hint's right end under Add task's right end. One column. Nothing odd.
- `hs7-empty-1240x840-dark.png`: same, dark. One column. Nothing odd.
- `hs7-one-long-quotation-1240x840-light.png`: one comment; quotation wraps in 5 lines inside the item; divider ends at Add task's right edge. One column. HS-8 notes as above.
- `hs7-one-long-quotation-1240x840-dark.png`: same, dark. One column; quotation inside.
- `hs7-twelve-top-1240x840-light.png`: twelve items at the top, Show resolved ticked; three comment items and the start of Comment 4 visible, quotations inside the column. One column. Odd: top bar shows "Unsaved edits" (the picture was taken right after the clicks that resolved three tasks and ticked Show resolved, before the save landed; not layout). Sidebar list cut at Task 3 (existing).
- `hs7-twelve-top-1240x840-dark.png`: same, dark, also "Unsaved edits". One column.
- `hs7-twelve-end-1240x840-light.png`: scrolled to the end. Task 1 to Task 6 visible; Task 6 and its divider fully in view; Tasks 4 to 6 ticked. Top bar "Saved". One column.
- `hs7-twelve-end-1240x840-dark.png`: same, dark. Last item fully in view. One column. (Viewed again in this repair; it matches the earlier description.)

850 x 600 (sidebar tucked; column fills the pane with 24 px side margins):
- `hs7-empty-850x600-light.png`: empty state. Title and Add task on one row; hint fits on one line, its right end at Add task's right end. One column. No sidebar overlay, no focus ring.
- `hs7-empty-850x600-dark.png`: same, dark. One column. Nothing odd.
- `hs7-one-long-quotation-850x600-light.png`: one comment; quotation wraps in 5 lines inside the item, right edge inside the divider's end. One column. HS-8 notes as above.
- `hs7-one-long-quotation-850x600-dark.png`: same, dark. One column; quotation inside; no overlay, no ring.
- `hs7-twelve-top-850x600-light.png`: twelve at the top, Show resolved ticked; A long quotation and Comment 2 visible, quotations inside. One column. Odd: "Unsaved edits" in the top bar (same cause as 1240).
- `hs7-twelve-top-850x600-dark.png`: same, dark, "Unsaved edits". One column.
- `hs7-twelve-end-850x600-light.png`: scrolled to the end. Tasks 3 to 6; Task 6 and its divider fully in view above the footer line. A faint cut line at the top (the scroll fade over Task 2's item line, existing). One column.
- `hs7-twelve-end-850x600-dark.png`: same, dark. Last item fully in view. One column.

Answer: yes, in all 24. The title, Add task and the items read as one column at every size and scheme; every long quotation stays inside its item; in all six twelve-end pictures the last item (Task 6) and its divider are fully in view. No picture shows a fault in HS-7's change.

## Mac-only check
Not run on the built app. Real Mac: open Comments in a project with no comments. The page reads "Comments" with "+ Add task" at the right end of the title row, and the hint names "Comment on selection". Add a comment on a long selection: the quotation wraps inside the centred column. The top bar reads "Comments".

## Document lines
- User guide, Comments: "The Comments page lists comments and tasks in one column. Use Add task (top right) for a task with no passage; to comment on words, select them in a section and choose Comment on selection. Show resolved brings back the ones you have ticked."

## For the coordinator / reviewer
- At 2560 x 1415 the "Add task" button's box ends on the items' right edge, as the card asks; its ink ends about 6 px inside that, the button's own inline padding. Not changed: no card line asks for it.
- The quotation keeps the browser's blockquote indent, and the item line reads "comment -- Opening" in lower case. Both are HS-8's (default H11).

## Repair (w1d-opus-v), after w1d-rev-o's rejection
Evidence only. The rejection said the notes described only 7 pictures, several from emptied older runs. Done: opened all 24 accept3 pictures with the Read tool and wrote one line each above; removed the run3/accept/accept2 picture descriptions. No product, test or rerun change: no picture shows a fault. The "Unsaved edits" seen in four twelve-top pictures is the save state just after the setup clicks, not layout; noted, not changed.
