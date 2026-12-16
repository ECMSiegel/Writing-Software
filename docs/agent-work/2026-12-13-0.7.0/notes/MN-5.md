# MN-5 -- British spelling in interface text (T866, w1d-sonnet-d)

## What changed
- `src/actions/defs/formatMore.ts`: "Align center" -> "Align centre" (id `alignCenter`, value `center` stay).
- `src/research/SourceForm.tsx`: name-type label "Organization" -> "Organisation"; "Add organization author" -> "Add organisation author"; field label "organization or literal name" -> "organisation or literal name" (value `"organization"` and `organization: true` stay).
- `src/research/types.ts`: "Top center" / "Bottom center" -> "Top centre" / "Bottom centre" (values `top-center`, `bottom-center` stay).
- `src/components/ProseIssues.tsx`: "Analyzing prose" -> "Analysing prose".
- `src/organization/RevisionComparison.tsx`: "labeled" -> "labelled" (twice in the one help line).
- New `src/interfaceSpelling.test.ts` (5 cases, one per file: each reads the file as text and fails if an American string is in it).
- Pinned tests rewritten: tests/my-toolbar-more, my-format, w0-palette-list (twice), my-page-setup-undo, hs8-page-numbers (and its test name), sb-page-header, research-library, ch-source-names, src/shortcuts/store.test.ts.

## Fail-first
`npm test -- src/interfaceSpelling.test.ts` before step 2: 5 failed (one per file), e.g. `src/actions/defs/formatMore.ts still holds "Align center"`. After: all pass.

## Step 3 grep (shown words left alone)
Scanned `src` (string literals, JSX text, labels) for the card's word list. No other shown word found. Left as the card says (M19): palette name "Color" (`src/settings/GeneralSettings.tsx:48`), Mac role label "Minimize" (`src/actions/menuModel.ts`). Everything else hit is a CSS value, identifier, media query, saved value, keyword list, importer or citation code.

## Checks
- TSC `npx tsc -b`: no errors.
- UNIT `npm test -- src/interfaceSpelling.test.ts src/actions src/shortcuts/store.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: Test Files 16 passed (16), Tests 114 passed (114), 0 skipped. Also `npm test -- src/research src/model.test.ts`: 83 files, 1235 passed | 3 expected fail.
- E2E (slot run, log `node_modules/.cache/personal-word-beta/v7/MN-5-logs/run.log`): `53 passed (1.4m)`, `1 failed`, 0 skipped. The one failure: `tests/ch-source-names.spec.ts:109` "names rows in light and dark at three widths" -- `expect(clip.y + clip.height).toBeLessThanOrEqual(viewport height)`: received 1100.8 > 1000. A geometry check of how tall the names area is in a 1000 px window; my change is only text of three labels ("Organisation", "Add organisation author", the field label) so it should not add 100 px. See "For the coordinator".

## Document lines
Words changed: Align centre; Top centre; Bottom centre; Organisation; Add organisation author; organisation or literal name; Analysing prose; labelled (x2).

## Mac-only check
None needed (text only).

## For the coordinator
- `tests/ch-source-names.spec.ts:109` fails on a height check (1100.8 vs 1000); other workers also have edits in `src/research/` this wave (Research panel chain), so I think the layout moved for another reason. Not relaxed. Please have someone run it on the tree without MN-5's three label changes if it matters.
