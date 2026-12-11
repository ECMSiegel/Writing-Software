# ED-5 notes (T693, b3-ed5) -- footnote text in Find in project and Replace in project -- CLAIMED, not VERIFIED

## Step 1: the resolved unknown
`footnoteParts` (`src/research/citations.ts`) builds the note at render time from `note.text` (stored free text) plus, when the note has a `sourceId`, a citation built from the source; `noteForms.ts` `ibidEligible` reads `n.text.trim()` as the writer's typed text. So `Footnote.text` is stored free text and the citation is never stored in it. No "stop and ask" condition met.

## What changed
- `src/organization/replaceAll.ts`: new `FootnoteHit` and `findFootnotesInProject(project, query, opts)` (same `findRanges`, snippet from `makeSnippet(..., 30)`, location from `footnoteLocations`; a footnote no section or fragment references is skipped). `replaceInProject` also rewrites `research.footnotes[].text` for referenced footnotes with `replaceInText`, counts them in `replaced`, and returns a new `research` object only when a footnote changed. Header comment updated.
- `src/components/ProjectSidebar.tsx`: new optional prop `onGoToFootnote`; footnote hits are computed beside `findHits` and drawn after the section rows: label "Footnote in <title>", `aria-label` "<title> footnote -- <n> match(es)", count, snippet row. Click calls `onGoToFootnote(id)` when given, else `onSelect(entryId)`. The results box also shows when only footnotes match.
- `src/App.tsx`: exactly one new line, `onGoToFootnote={goToFootnote}` on `<ProjectSidebar`. `wc -l` 2600 (was 2599), number in `src/fileSizeBudget.json` 2699, untouched.
- `src/app/overlays/replaceInProject.tsx`: no edit needed (the preview and the "Replaced n" notice read `replaced`, which now includes footnotes).
- Tests: `src/organization/replaceAll.test.ts` (3 new cases), `tests/my-find-project.spec.ts` (2 new cases with a footnote seed helper; the helper switches the project to continuous view because the footnote area `.footnote-area` is drawn there).

## Fail-first
Unit, untouched `replaceAll.ts` with the new tests: `Tests 3 failed | 20 passed (23)` (all three new cases; `findFootnotesInProject` was not exported, and `replaced` counted body only).
Browser (log `node_modules/.cache/personal-word-beta/v6/ED-5-logs/failfirst4.log`): the product code with footnote search and replace switched off by hand in a scratch copy of the tree (`DOCTOR` lines), built into the slot's output folder. Correction, for honesty: my FIRST two attempts doctored the real `src/organization/replaceAll.ts`, from about 15:12 to 15:21 (the whole slot-2 build, log `failfirst.log`) and again from about 15:23 to 15:29 (queued `failfirst2`), then restored it by hand (`grep -c DOCTOR` printed 0). The doctor equals the behaviour before this card, so anyone who ran `replaceAll.test.ts` or built the bundle in those windows would have seen my three new unit cases fail or the old behaviour. After that I moved to the scratch copy; the real tree was clean for the run below:
```
1) ED-5: a footnote's text is listed as "Footnote in <section>" ...
   expect(locator).toBeVisible() failed  Locator: .find-hits getByRole('button', { name: 'Opening footnote -- 1 match' })  element(s) not found
2) ED-5: Replace in project changes footnote text too, and one Cmd+Z brings it back
   Expected substring: "4 matches in the project"  Received: "... 3 matches in the project ..."
2 failed
```
(Both fail at the footnote lines, after the seed with a real footnote worked. An earlier run failed in the seed because new projects open in Page view; fixed with `setPageView(page, false)`.)

## Check output
- TSC (`npx tsc -b`): no errors.
- UNIT + BUDGET + GUARDS + RATCHET: `npm test -- src/fileSize.test.ts src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/organization`: 14 files, 144 tests passed.
- E2E: see the end of this file.
- Final-tree re-run (after the last edit): see the end of this file.
- Chicago snapshot test: not run (Decision 20); no export code changed.

## Card vs code
- Card says the `src/app/overlays/replaceInProject.tsx` `:57` preview line is a file to edit; it needed no change (it already shows `replaced`). The card's fallback (no `onGoToFootnote`) is kept, but the App line fit (RATCHET passes), so the default was not needed.
- The Cmd+Z in the browser test is a made-up key event at a sidebar row (as in `tests/ed-redo.spec.ts`), because a real Cmd+Z on a Mac also triggers the browser's own undo.

## Chicago output lines
None.

## Screenshot list
None: the card's Acceptance check names no SHOTS. I read "Before you touch the interface" in `docs/design-system.md` and checked the new row against its 15 lines: it reuses the existing `.find-hit row` and `.find-hit-snippet` classes, adds no CSS (so no spacing, colour, type, hover or motion rule is touched), the label is sentence case with a `--` dash in the aria-label, and the row is a real `<button>` (keyboard reachable).

## Mac-only check (hand-test sheet)
1. In the Mac app: add a footnote with text "The cat sat" to a section, type "cat" in the sidebar search: a row "Footnote in <section>" with a count and the snippet appears under the section rows; clicking it opens that section and selects the footnote marker (also when another section is open, and in a split pane).
2. Replace in project "cat" with "dog": the footnote text changes, the notice counts it, one Cmd+Z (or the notice's Undo) brings it back.
3. A footnote that only cites a source (no typed text) is not changed, and its citation text is never found.

## Limitations lines
- Find in project and Replace in project now reach the footnote text the writer typed. The citation built from a source is never searched or changed. The in-section Find bar and the library search do not search footnotes.

## Document lines
- user-guide (Find): "Find in project lists a footnote whose own text has the word, as 'Footnote in <section>'. Replace in project changes that text too."

## E2E result
`tests/my-find-project.spec.ts tests/my-find.spec.ts tests/footnotes.spec.ts tests/my-notes.spec.ts` (slot 2, log `ED-5-logs/accept.log`): 40 passed, 1 skipped (`tests/my-notes.spec.ts:164`, the screenshot case gated on an env var, skipped before this card), 0 failed. The two new cases pass.

## Final-tree re-run (after the last edit, a comment change in replaceAll.ts)
`npx tsc -b`: exit 0, no errors. `npm test -- src/organization src/fileSize.test.ts src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: 14 files, 148 tests passed (UNIT, BUDGET, GUARDS, RATCHET; logs `ED-5-logs/final-tsc.log`, `final-unit.log`). `src/App.tsx` is 2600 lines, number 2699. The E2E run above ran on the same code except the one-line comment.
