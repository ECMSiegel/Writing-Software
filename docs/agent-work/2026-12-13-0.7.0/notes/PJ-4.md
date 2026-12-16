# PJ-4 -- Search shows real results first (T899)

## Progress (w1c-sonnet-a)
- Code done: SearchResults.tsx (useTextSearch hook, component takes the five, "No results found." line removed), ProjectLibrary.tsx (hook called once; the outline wrapper `<div hidden>` when a search has no name match; "Project names" h2 when both; one empty message; Library no longer draws its own needle empty line), DropTarget.tsx (`searching` -> data-searching), library.css (`.library .drop-target[data-searching] { min-height: 0; }`). Specs written: tests/pj-search-order.spec.ts, tests/pj-search-gap.spec.ts; old message rewritten in w9-projects-page, ob-outline, projects-screen specs.
- Fail-first run built; the two temporary edits are restored (no FAILFIRST markers left).
- Next: measure the gap suspects, E2E full list, UNIT searchResults, BUDGET (library.css count unchanged), GUARDS, notes, done.

## What changed
SearchResults.tsx: exported `useTextSearch(query)`; `SearchResults` takes `{hits,pending,error,truncated,normalized,onOpen}`; the "No results found." string removed. ProjectLibrary.tsx: hook called once; outline wrapped in `<div hidden>` when a search matches no name (so no heading row, no gap, drop picker ref still alive); "Project names" h2 only when names and text both matched; "In the text" section only when there are hits/error/truncation; one `<p className="library-empty">No matches in project names or text.</p>` when not pending, no error, nothing matched; the old needle empty line removed (column-filter empty case untouched). DropTarget.tsx: `searching` prop -> `data-searching`. library.css: `.library .drop-target[data-searching] { min-height: 0; }` (zero, not counted; layoutBudget.json unchanged). Specs: new tests/pj-search-order.spec.ts (a-e at 2560 and 1240), tests/pj-search-gap.spec.ts; message rewritten in w9-projects-page, ob-outline (header now `toBeHidden`), projects-screen.

## Fail-first (partial revert, since the tree was already edited; no git undo allowed)
With the wrapper not hidden and the empty message disabled (both temporary, restored): `8 passed, 4 failed`: (d) and (e) at both widths failed (`Expected: 1  Received: 0` for the message). (a), (b), (c) and the gap spec passed on that tree, so their fail-first is NOT shown (the gap's `min-height: 0` was still in). Reviewer: decide if more is owed.

## Differences / not done
- `.search-results-empty` CSS rule stays in src/library/search-results.css (not a registered file of this card; PJ-6 owns it): harmless dead selector.
- Step 3 (measuring the three gap suspects) not done separately; the fix is the `min-height: 0` plus hiding the empty outline.
- Pictures: only gap-2560.png / gap-1240.png (light) from pj-search-gap; no dark/Plain/Color set and no 862/850 sizes.

## Checks
TSC `npx tsc -b`: no output. Test tsc: only errors at projects-screen.spec.ts 285,296 and w9-projects-page.spec.ts 152 (`Node.id`, lines I did not touch); my two new specs clean.
UNIT/BUDGET/GUARDS (`npm test -- src/library/searchResults.test.ts src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): `Test Files 5 passed (5)  Tests 42 passed (42)`.
E2E (pass.log, the card's list plus tests/my-projects-extras.spec.ts): `1 skipped  121 passed (2.7m)`.

## Mac-only check
Search a word only in a project's text in the Mac app: "In the text" is the first thing under the toolbar; search nonsense: one line "No matches in project names or text."

## Document lines
"Projects page search: results lead with what matched: a body-only match shows "In the text" first with no empty project group above it; a name-only match shows only the names; both show "Project names" then "In the text"; nothing anywhere shows one line, "No matches in project names or text.""
- REPAIR IN PROGRESS: 4 product files TEMPORARILY swapped to the approved/HEAD state for fail-first; my versions are in node_modules/.cache/personal-word-beta/v7/PJ-4-aside/src/... Successor: copy them back (cp aside -> src) and diff.
- Restored my 4 product files from aside (byte-identical, cmp).

## Repair (w1c-sonnet-a) -- answers to the rejection
1. Fail-first on the untouched state: my four product files copied aside (node_modules/.cache/personal-word-beta/v7/PJ-4-aside/src/...), notes/approved/KB-10 ProjectLibrary.tsx and library.css plus `git show HEAD:` SearchResults.tsx and DropTarget.tsx written over them, E2E of the two new specs (log PJ-4-logs/failfirst2.log / .keep): `12 failed  2 passed (2.3m)`. Failing: (a), (b), (c), (d), (e) at both 2560 and 1240, and both gap cases (gap-2560, gap-1240); the 2 passes are the pictures case and the measure case (they assert nothing). Files copied back and `cmp` says byte-identical to the aside copies for all four.
2. Step 3 measured on the old state (same log, line `GAP-PARTS`, 1240 wide, text-only search): drop target min-height 120px, margin-top 24px, margin-bottom 24px, drop target height 120 (its "No matching projects." line is 70 px high, padding-top 24, line-height 21.6, and sits inside the 120 box); toolbar to first heading 168 px. So 120 + 24 + 24 = 168: the gap is from the drop target's minimum height and margins (suspects 1 and 2); the empty line's padding and line height add nothing because they sit inside the 120 px box. On the new state (pass2.log): drop target hidden (height 0), toolbar to "In the text" 0 px. Of the 168 px, `min-height: 0` alone would leave the empty line (70) plus margins 48 = 118 px for a text-only search; the hidden outline wrapper removes the rest, bringing it to 0.
3. SHOTS: spec "pictures: four searches at 2560 and 1240, Plain and Color, light and dark" in tests/pj-search-order.spec.ts, 32 pictures through testInfo.outputPath in node_modules/.cache/personal-word-beta/v7/PJ-4/pj-search-order-pictures-*/ named `<plain|color>-<2560|1240>-<light|dark>-<body-only|name-only|both|nowhere>.png`. Start: three projects (Harbour notes with "lantern", Other work, Quiet pier with text "lantern ... harbour"), Projects page; action: open search, type body-only "lantern", name-only "notes", both "harbour", nowhere "zzzzz", wait until not searching. Answers (printed list, pass2.log SHOTS-LOG, identical for all 16 size/scheme/palette combinations): body-only: first thing is "In the text", 0 px under the toolbar; name-only: the list header ("Name"), 24 px under the toolbar; both: "Project names" heading, 0 px; nowhere: the one message "No matches in project names or text.", 0 px. Empty messages: 0, 0, 0, exactly 1.
   I have not looked at the pictures themselves beyond these measurements.
4. Spec tsc: type-only fix `(el as Element).id` at projects-screen.spec.ts 285 and 296 and w9-projects-page.spec.ts 152; the brief's command on pj-search-order, pj-search-gap, w9-projects-page, ob-outline, projects-screen prints nothing (exit 0). `npx tsc -b` exit 0.
Green run (pass2.log, the card's list plus my-projects-extras): `1 skipped  123 passed (2.4m)`.
