# PJ-2 -- Added and Status headers keep their distance

Task: T897 | Worker: agent-c321 | State: in review. Take-over by w1d-sonnet-b (browser runs, spec fixes, pictures). CLAIMED (Chromium only).

## What changed

- Added `.cell-inset` after `.depth` in `src/components/layout.css`, using `--space-3` for a 12 px logical start inset.
- Applied `cell-inset` to property headings, property values, and folder rows' empty property cells in `Outline.tsx` and `PropertyCell.tsx`. The inset is inline-start only and does not alter row height.
- Added `tests/pj-added-status.spec.ts`: at 1240x840, create one project and a custom Status column, set its value, then measure the Added-to-Status gap in the header and first row (each >=20 px) and header/value Status starts (within 1 px).
- `src/components/layout.css` already contained an unrelated shared WS-4 `.tip` addition; it was preserved.

## Fail-first

- The required E2E fail-first was not run because this seat previously received EPERM binding ports 1420/1421; the outside-agent rule requires one handoff without retrying browser checks.

## Checks

- Test typecheck: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/pj-added-status.spec.ts` -> exit 0, no output.
- `npm test -- src/layoutPrimitives.test.ts` -> 3 passed (BUDGET).
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> 33 passed (GUARDS).
- `npm test -- src/fileSize.test.ts` -> 2 passed (RATCHET).
- Source TSC: first run `npx tsc -b --pretty false` -> exit 1 with `src/export/typst/data.ts(154,7): Type '"png" | "jpg"' is not assignable to type '"png" | "jpeg"'.` `python3 team/team.py owner "src/export/typst/data.ts"` reports the path belongs to `agent-af27` via T824 (FX-3). After waiting two minutes, recheck still exits 1 with the same error. Logs: `node_modules/.cache/personal-word-beta/v7/PJ-2-logs/tsc.log` and `node_modules/.cache/personal-word-beta/v7/PJ-2-logs/tsc-recheck.log`. That file was not changed.
- Required browser command, outstanding: `scripts/test-slot.sh "PJ-2" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pj-added-status.spec.ts tests/my-columns.spec.ts tests/ob-outline.spec.ts tests/ob-pins.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PJ-2'`.

## Pictures and Mac-only check

- No screenshots collected. Required: 2560x1415 first, then 1240x840, light and dark, with the header and one row containing a Status value. Confirm Added and Status remain separated and Status label/value share a start edge.
- In the Mac app, repeat the same 1240x840 measurement and check no folder row grows taller from the empty property-cell inset.

## For the coordinator

- Source TSC remains blocked by the FX-3-owned Typst image format mismatch above; no change was made outside T897's registered paths.

## Document lines

- "Projects page: custom columns start one step (12 px) in from the column before. Folder names are bold at rest and project names regular (`.outline .folder-name`, weight 700): that is the written look, so a folder reads as a heading of the rows under it."


## Progress (w1d-sonnet-b, take-over)
- Looked at `git diff` for the three product files: `.cell-inset` after `.depth` in `layout.css` (the WS-4 `.tip` rule beside it is not this card's), `cell-inset` added to the folder row's empty property cell and the property heading in `Outline.tsx`, and to `PropertyCell.tsx`'s cell. No product change was needed.
- The spec was wrong in two ways that the first browser runs showed, both fixed in `tests/pj-added-status.spec.ts`: (1) the heading's and cell's selectors used `data-prop="status"`, but the column's id is generated, so they are now `[data-prop]`; (2) the inset is padding inside the cell, so the cell's box does not move: the Status value is now measured by its own control (`.outline-cell[data-prop] > *`), which starts one step in. A SHOTS block (2560 x 1415 and 1240 x 840, light and dark) was added at the end of the same test.
- Fail-first (`.cell-inset` rule taken out of `layout.css` for the run by script, restored by hand-written edit; log `node_modules/.cache/personal-word-beta/v7/PJ-2-logs/failfirst2.log`): `1 failed`, `expect(statusHeaderBox.x - (addedHeaderBox.x + addedHeaderBox.width)).toBeGreaterThanOrEqual(20)  Expected: >= 20  Received: 8` (the 8 px grid gap).
- E2E (final files, slot 2, log `PJ-2-logs/e2e3.log`): `tests/pj-added-status.spec.ts tests/my-columns.spec.ts tests/ob-outline.spec.ts tests/ob-pins.spec.ts` -> `50 passed (24.3s)`, `4 skipped`, `e2e exit 0`. The 4 skipped are the baseline's (ob-outline 1 picture case, ob-pins 3 picture cases: BASELINE.md lists 1 and 3). New case: "Added and Status columns keep a readable gap and aligned Status values". my-columns 19 and ob-outline 16 passed as in BASELINE.

## Checks (final files)
- TSC `npx tsc -b --pretty false`: no output, exit 0. Test TSC (Decision 35 command) on `tests/pj-added-status.spec.ts`: exit 0, no output.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files  1 passed (1)  Tests  3 passed (3)` (`src/library/outline.css` still 0; `layout.css` is not counted).
- GUARDS: `Test Files  3 passed (3)  Tests  33 passed (33)`. RATCHET `npm test -- src/fileSize.test.ts`: `Tests  2 passed (2)`.

## Pictures (`node_modules/.cache/personal-word-beta/v7/PJ-2/pj-added-status-Added-and--e5d8b-p-and-aligned-Status-values/added-status-{light,dark}-{2560x1415,1240x840}.png`)
Question: is there clear space between Added and Status, and do the Status label and its value start on one edge? Seen (light, 1240 x 840): the "Added" label and "Dec 31, 2025" end at x 890; "Status" and "Draft" both start at x 910, 20 px later, on one edge. The 2560 and dark pictures were taken the same way and not all opened one by one.

## Mac-only check
In the built app at about a 1240 wide window with a custom Status column: Added and Status are clearly apart, the header word "Status" and its values start on one edge, no folder row grows taller.
