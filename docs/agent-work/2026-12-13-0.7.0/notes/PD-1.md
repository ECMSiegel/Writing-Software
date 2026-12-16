# PD-1 -- One PDF toolbar in two rows, with a labelled find field and one left edge

Task: T945 | Worker: agent-c321 | State: in review. Take-over by w1d-sonnet-b (browser runs, spec fix, pictures). CLAIMED (Chromium only).

## What changed

- `PdfToolbar` now uses a `.stack` nav with a `.row.bar-main` toolbar row, removes `space-between`, and keeps complete control groups wrapping from one left edge.
- Zoom out, Zoom in and Fit width are accessible icon buttons wrapped in the shared always-visible `OverflowTip`; labels, DOM order, and buttons' accessible names are preserved.
- `PdfFindBar` now has the `Find in this PDF` placeholder and a `.pdf-find` cluster. CSS makes the toolbar find group flexible, gives its field a 12ch basis/minimum, and gives the page field 7ch. The PDF toolbar rule set still has `src/research/pdf/pdf.css` budget 0.
- Added `tests/pd-toolbar.spec.ts`: create a local generated PDF, open it beside text, drag until the pane measures 584 px, log pane width/sidebar tuck, then assert placeholder, maximum two rows, title-edge alignment, nav bounds, and all five named controls.

## Fail-first

- Required untouched-tree browser fail-first was not run because this seat previously received EPERM binding browser ports 1420/1421. Per outside-agent instructions, this seat does not retry browser checks.

## Checks

- Test typecheck: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/pd-toolbar.spec.ts` -> exit 0, no output.
- `npm test -- src/layoutPrimitives.test.ts` -> 3 passed (BUDGET); `src/research/pdf/pdf.css` remains 0 in `src/layoutBudget.json`.
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> 33 passed (GUARDS).
- `npx tsc -b --pretty false` -> exit 1 only at `src/export/typst/data.ts(154,7)`: type `"png" | "jpg"` is not assignable to `"png" | "jpeg"`. Earlier checks confirmed this path is owned by agent-af27/T824 (FX-3); it was not changed. The same shared-tree TSC error was observed twice on T897 after a two-minute wait and recheck.
- Required E2E, not run due the one-time port failure rule: `scripts/test-slot.sh "PD-1" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pd-toolbar.spec.ts tests/pv-viewer.spec.ts tests/pv-find.spec.ts tests/pv-highlights.spec.ts tests/pv-capture.spec.ts tests/pv-project-search.spec.ts tests/ws-overflow-tip.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PD-1'`.

## Pictures and Mac-only check

- No screenshots produced. Required: 2560x1415 first, then 1440x900 and 862x682, light/dark and Plain/Color; PDF beside the text, find empty and with a hit, and a zoom icon hovered and keyboard-focused with its tip visible.
- In the Mac app, verify the toolbar remains at two rows at 584 px, the first control aligns with the PDF pane title, icon labels and focus tips are reachable, and the find placeholder is visible.

## Interface checklist

- Read all 15 lines in `docs/design-system.md` "Before you touch the interface", plus "Layout primitives" and "Bibliography and PDFs". The implementation uses shared primitives, existing UI font/color tokens, shared `OverflowTip`, and existing keyboard focus rules. E2E, light/dark screenshot review, and Mac WebKit review remain outstanding.

## Document lines

- "PDF toolbar: one wrapping bar of whole groups, first control on the pane title's edge, two rows at a 584 px pane; zoom controls are icon buttons named by the shared tip; the find field has the prompt 'Find in this PDF'."


## Progress (w1d-sonnet-b, take-over)
- Added a SHOTS test per palette to `tests/pd-toolbar.spec.ts` (find empty, find with a hit, Zoom in hovered, Zoom in keyboard-focused; light and dark; 2560 x 1415, 1440 x 900, 862 x 682, 850 x 600).
- Fail-first, run 1 (the three source files put back to their HEAD text for the run by script, then restored by hand copy; log `node_modules/.cache/personal-word-beta/v7/PD-1-logs/failfirst.log`): `1 failed`, `Expected: "Find in this PDF"  Received: ""` (no placeholder on the untouched tree). The spec stops at its first failing assertion, so (b) and (c) are not shown separately on the untouched tree.
- Run 2 failed at (c) with 3 rows. Cause was my spec, not the layout: the groups on one line have different heights and are centred, so their `top` values differ. Rows are now counted by the vertical centre (within 8 px). Step 6 (Previous and Next as icons) was tried once and taken out again because with the fixed count two rows hold without it (text Previous/Next stay, as the card prefers: do not change more than needed). Group widths were therefore not needed for step 6 and are not recorded.
- Run 3 (final files, slot 2, log `PD-1-logs/e2e3.log`): `53 passed (15.9m)`, `8 failed`, all 8 in `tests/pv-project-search.spec.ts` (a to f and the two SHOTS); (g) passes. `tests/pd-toolbar.spec.ts` 3 of 3 passed ("PDF toolbar wraps as two rows with one left edge at a 584px pane", "SHOTS: PDF toolbar, Plain palette", "SHOTS: PDF toolbar, Color palette"). `tests/pv-viewer.spec.ts` (e) passed unrewritten. None skipped.

## The pv-project-search failures are not this card's
They all stop at the first step, `locator('.group-title').filter({ hasText: /^Research$/ })`: `element is not visible` for 90 s, before any PDF is opened (the toolbar and the find bar are not on the page yet). The same spec passed 9 of 9 in this card's run 1 (04:19) and failed in runs 2 and 3 (04:25 onwards). In between, `src/app/useWorkspaceFit.ts` (WS-1, file time 04:23) landed in the shared tree; the sidebar is now tucked at this spec's 1280 x 800 window, so the Research heading cannot be clicked. The card that owns it is WS-1/WS-17 (Decision 7). The spec is not in this card's files and was not edited.

## Checks (final files)
- TSC `npx tsc -b --pretty false`: no output, exit 0.
- Test TSC (Decision 35 command) on `tests/pd-toolbar.spec.ts`: exit 0, no output.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files  1 passed (1)  Tests  3 passed (3)`; `src/research/pdf/pdf.css` is still 0.
- GUARDS: `Test Files  3 passed (3)  Tests  33 passed (33)`.
- E2E: see run 3 above (counts and the explanation of the 8).

## Pictures (under `node_modules/.cache/personal-word-beta/v7/PD-1/pd-toolbar-SHOTS-PDF-toolbar-{Plain,Color}-palette/`, files `pdf-toolbar-{find-empty,find-hit,zoom-hover,zoom-focus}-<palette>-<light|dark>-<WxH>.png`)
Question: do the toolbar rows start on the pane title's edge, is the find field labelled, does each zoom icon show its name?
What I looked at (Plain): 2560 x 1415 light, Zoom in hovered: the PDF pane is wide, the whole toolbar is one row (page box, three zoom icons, 137%, the find field stretched, Previous, Next, "1 of 1", the three actions), first control on the "toolbar.pdf" title's edge, the tip "Zoom in" under the icon. 862 x 682 dark, Zoom in keyboard-focused: the pane is about 430 px, three rows (page and zoom; find; the actions); each row starts at the title's left edge; the focused icon has a visible focus ring and the tip "Zoom in". 1440 x 900 Color light, find hit: pane 720 px, page, zoom and find on one row and the three actions on the second, labels read "Capture quote", "Highlight", "Remove highlight". The empty find field shows its prompt "Find in this PDF" (asserted by the spec). The other sizes and the Color/dark pictures were taken the same way and were not all opened one by one.

## Mac-only check
At a 584 px PDF pane in the built app: toolbar is two rows, first control on the pane title's edge; hover and Tab to each zoom icon shows its tip; the find field shows "Find in this PDF" when empty.

## Repair (w1d-opus-d, after the rejection by w1d-rev-b at 10:06)

### Progress
- Step 1 (fix 1, `src/research/pdf/pdf.css`): the shared rule `.pdf-page-input, .pdf-find-input { width: 16ch; max-height: 100%; border: 1px solid var(--line); background: var(--paper); color: inherit }` is back as it was at HEAD; `.pdf-page-input` then sets only `width: 7ch` (PD-D3); `.pdf-toolbar .pdf-find-input` sets only `flex: 1 1 12ch; width: auto; min-width: 12ch`. So the Research panel's "Search all PDFs" field (`PdfSearchPanel`, class `pdf-find-input`, outside `.pdf-toolbar`) gets exactly HEAD's look again.
- Step 2 (spec, `tests/pd-toolbar.spec.ts`): (a), (b), (c) are now `expect.soft` with their measured values written as annotations ("(a) placeholder", "(b) left edges", "(c) rows"), so a run on the untouched files reports all three. New case "Search all PDFs keeps its 16ch field look outside the toolbar": opens the Research panel's PDFs tab, and in light and dark compares the field's width, top border and background with a probe element given `width: 16ch` (same font), `border-color: var(--line)`, `background: var(--paper)`; saves `search-all-pdfs-<light|dark>-1440x900.png`.
- Step 3 (fail-first without touching the shared tree): `run3.sh` in the scratchpad builds from two copies of the tree (src copied; node_modules, src-tauri and docs linked): one with the three files at HEAD (toolbar case: (a), (b), (c) must each fail; search case must pass, as HEAD is the reference), one with the rejected `pdf.css` (search case must fail). Then the real tree's acceptance run. One slot run, logs `node_modules/.cache/personal-word-beta/v7/PD-1-logs/r-*.log` and `r-*.json`.
- Step 4 (first slot run, phase 1, HEAD copy, log `PD-1-logs/r-ff-head.log`): the toolbar case fails on all three counts, reported separately; but the "Search all PDFs" case ALSO failed on HEAD: the field there is 306.875 px wide (not 16ch, 131 px), has `0px none` top border and a transparent background, in light and dark. Cause: `src/research/research.css` `.research-panel input:not([type]):not(.settings-field > input)` (width 100%, background transparent, border 0, bottom border `--line`) outranks `.pdf-find-input` (one class), and the field is inside `.research-panel`. So at HEAD the shared rule never reached this field, and splitting it (the rejected version) did not change it either. **Finding for the reviewer (rejection item 1):** the regression described is not visible; the field's look comes from research.css both before and after. I kept fix 1 anyway (the CSS text is now HEAD's for any `.pdf-find-input` outside the toolbar, which is what card step 5 says) and rewrote the spec case to pin the look HEAD really has: "Search all PDFs keeps the Research panel's field look outside the toolbar" (width equal to its row, no top border, a 1 px `--line` bottom border, no background, light and dark). A fail-first on the rejected CSS is therefore not possible (it gives the same look); the evidence is the case passing on the HEAD copy and on the real tree (second slot run, `run4.sh`, logs `PD-1-logs/r2-*.log`).

### First slot run (05:34 to 05:53 EST, slot 1; `run3.sh`; logs `PD-1-logs/r-ff-head.log`, `r-ff-rej.log`, `r-e2e.log`, with `.json` beside each)

**Fail-first, final spec on the three files at HEAD** (copy of the tree in the scratchpad with `pdf.css`, `PdfFindBar.tsx`, `PdfToolbar.tsx` from `git show HEAD:`; the shared tree untouched), `r-ff-head.log`:
```
  ✘  1 tests/pd-toolbar.spec.ts:39:1 › PDF toolbar wraps as two rows with one left edge at a 584px pane (10.3s)
    Error: (a) placeholder
    Expected: "Find in this PDF"
    Received: ""
    Error: (b) row left edge 868.796875 against title 880.796875
    Expected: <= 1
    Received:    12
    (the same (b) line for each of the three rows)
    Error: (c) row count
    Expected: <= 2
    Received:    3
```
Annotations of that run (`r-ff-head.json`): `PDF pane width: 583.203125px; sidebar tucked=false`; `(a) placeholder: null`; `group widths: cluster gap-2: 163x34; cluster gap-2: 247x18; cluster gap-2: 259x34; cluster gap-2: 306x18` (page, zoom, find, actions); `(b) left edges: title 880.796875; rows 868.796875, 868.796875, 868.796875`; `(c) rows: 3`. So (a), (b) and (c) each fail on the untouched files, with the card's predicted values (left edges 868.8 against 880.8, three rows).

**Passing run, final files** (`r-e2e.json` annotations): `PDF pane width: 583.203125px; sidebar tucked=false`; `(a) placeholder: Find in this PDF`; `group widths: cluster gap-2: 89x34; cluster gap-2: 124x24; cluster gap-2 pdf-find: 306x34; cluster gap-2: 306x18` (page box group 89, zoom group 124, find group 306, actions 306 px: these are step 6's measured group widths); `(b) left edges: title 880.796875; rows 880.796875, 880.796875`; `(c) rows: 2`.

**Decision 9 difference, (c)'s row rule (rejection item 3):** card says "at most two distinct rows (`getBoundingClientRect().top`, rounded)"; the spec counts rows by vertical centre within 8 px. Why: the groups on one line have different heights (34 px for the page box and find field groups, 24 px for the zoom icons, 18 px for the text-only actions) and the `.row` centres them, so on one line their tops differ by up to 8 px and rounded tops would count one line as two or three. Centres are the same for every group on a line and at least one row height (18 px or more) apart between lines, so "centres within 8 px" counts lines. The coordinator and reviewer rule on it.

**Acceptance E2E** (`r-e2e.log`, the card's seven specs, real tree, 15.4 min):
```
  9 failed
    tests/pd-toolbar.spec.ts:102:1 › Search all PDFs keeps its 16ch field look outside the toolbar ─
    tests/pv-project-search.spec.ts:85:1 › (a) a phrase lists the PDFs that have it, with the printed page and a snippet 
    tests/pv-project-search.spec.ts:99:1 › (b) clicking a result opens that PDF beside the editor at the hit 
    tests/pv-project-search.spec.ts:108:1 › (c) Cancel stops a search of 12 PDFs ───────────────────
    tests/pv-project-search.spec.ts:123:1 › (d) a PDF that is not stored is listed and the rest is still searched 
    tests/pv-project-search.spec.ts:131:1 › (e) keyboard only: Tab to the box, type, Enter, Tab to a result, Enter 
    tests/pv-project-search.spec.ts:145:1 › (f) a phrase that is in no PDF says No matches ─────────
    tests/pv-project-search.spec.ts:182:3 › SHOTS light ────────────────────────────────────────────
    tests/pv-project-search.spec.ts:182:3 › SHOTS dark ─────────────────────────────────────────────
  53 passed (15.4m)
```
JSON stats: expected 53, skipped 0, unexpected 9, flaky 0. Passed among them: `pd-toolbar.spec.ts:39` (the layout case), both `SHOTS: PDF toolbar` cases, and `pv-viewer.spec.ts:121` "(e) Tab goes page box, Zoom out, Zoom in, Fit width, the find box, then the scroll area, each with a focus cue" (unrewritten).
- `pd-toolbar.spec.ts:102` is the first version of the search case, whose 16ch expectation was wrong (see step 4 above). Its measured values were the same on the HEAD copy, on the rejected-CSS copy (`r-ff-rej.log`) and on the real tree: `width 306.875`, top border `0px none`, background `rgba(0, 0, 0, 0)`, light and dark. The case is rewritten and re-run in the second slot run.
- The 8 `pv-project-search` failures are timeouts at the spec's first step, `locator('.group-title').filter({ hasText: /^Research$/ }).click()` (`> 21 |` in the log for (b) and (c); the page snapshots of all eight have no "Project sidebar" at all): the sidebar is tucked at that spec's 1280 x 800 window since WS-1, as the rejection already recorded. WS-1/WS-17's (T939/T940), not this card's; not edited here.
- Picture looked at: `PD-1/pd-toolbar-Search-all-PDFs-.../search-all-pdfs-dark-1440x900.png` (dark, Research panel, PDFs tab): the "Search all PDFs" field runs the width of the panel with a single bottom line and no box, the Research panel's field look, the same as HEAD measures. `pd-toolbar-SHOTS-PDF-toolbar-Plain-palette/pdf-toolbar-find-hit-Plain-light-1440x900.png`: the page box, zoom icons, 85 %, find field ("toolbar"), Previous, Next, "1 of 1" on row 1 and Capture quote, Highlight, Remove highlight on row 2, both rows starting on the "toolbar.pdf" title's edge (unchanged from the reviewed pictures).

### The search case, second and third runs (slot 1; `run4.sh` 06:30, `run5.sh` 06:37; logs `PD-1-logs/r2-*.log`, `r3-*.log`, `.json` beside each)
Run 2 (case as first rewritten: width against the row's whole `clientWidth`) failed the same way on the HEAD copy and on the real tree, and only on width:
```
    Error: light: width 306.875 against its row 357
    Expected: <= 0.5
    Received:    50.125
```
The row also holds the "Search" button (`PdfSearchPanel.tsx`: `cluster gap-2` with the input and the button), so "full width" means all the room the row's other children leave. The case now computes that room (row width less padding, the other children and the gaps) and compares to it. Run 3, the HEAD copy and the real tree:
```
r3-head:  ✓  1 tests/pd-toolbar.spec.ts:104:1 › Search all PDFs keeps the Research panel's field look outside the toolbar (1.7s)
          1 passed (4.0s)
r3-tree:  ✓  1 tests/pd-toolbar.spec.ts:104:1 › Search all PDFs keeps the Research panel's field look outside the toolbar (2.0s)
          1 passed (6.3s)
```
Annotations, identical on both (light, then dark):
```
{"width":306.875,"room":306.875,"top":"0px none","bottom":"1px solid rgb(220, 221, 226)","wantBottom":"1px solid rgb(220, 221, 226)","background":"rgba(0, 0, 0, 0)"}
{"width":306.875,"room":306.875,"top":"0px none","bottom":"1px solid rgb(64, 64, 70)","wantBottom":"1px solid rgb(64, 64, 70)","background":"rgba(0, 0, 0, 0)"}
```
**Rejection item 1, what this shows:** the rejected CSS did not change the "Search all PDFs" field on screen; `research.css`'s `.research-panel input:not([type])` outranks every `.pdf-find-input` rule, so HEAD, the rejected files and the repaired files draw it the same. The repair still puts back HEAD's shared `.pdf-page-input, .pdf-find-input` rule word for word (card step 5) and scopes the toolbar's find-field sizing under `.pdf-toolbar`, so no toolbar rule can reach the panel's field even if that research rule changes. A fail-first against the rejected CSS is therefore not possible (no visible difference to catch); the case pins HEAD's look so a later change to either file that reaches the field fails it.

### Checks (final files)
- TSC `npx tsc -b --pretty false`: no output, exit 0 (06:39).
- Spec type check (brief's full command) on `tests/pd-toolbar.spec.ts`: no output, exit 0.
- BUDGET: `Test Files  1 passed (1)`, `Tests  3 passed (3)` (`pdf.css` still 0 in the layout budget).
- GUARDS: `Test Files  3 passed (3)`, `Tests  33 passed (33)`.

### Progress (end)
All five rejection items answered (item 1 above; items 2 and 3 in the first run; item 4 the Decision 9 note; item 5 the acceptance run and pictures). Sent to review. CLAIMED, Chromium only.
