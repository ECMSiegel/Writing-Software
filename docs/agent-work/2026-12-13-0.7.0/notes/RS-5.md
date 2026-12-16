# RS-5 -- Source form: names row, grid, Edition, Authors box, Delete source (T959)
Worker: w1d-opus-t (Opus). State: CLAIMED (Chromium only).

## What changed
- `src/research/SourceForm.tsx`
  - An author (or translator, editor ...) row is now two grid items: a `row` line with the title ("Author 1", class `row-label`) and Remove at its end, then the name fields in `field-group names` (with the name-type picker for a literal name). The `Fragment` keeps the key. Remove's accessible name ("Remove Author 1") is unchanged.
  - Journal: Year and Article number sit in one `field-group` under Volume, Issue and Pages. Article number stays full-form only (the citation card's journal group holds Year alone).
  - Edition is `wide`.
  - The Authors box passes `rows={Math.max(1, source.authors.length)}`.
- `src/research/Cite.tsx`: `Field` takes optional `rows?: number` (default 3 as before). When it is given, the text area also gets the class `is-fit`.
- `src/research/ResearchPanel.tsx`: `renderSource` drops Delete source from `.source-actions` and draws `<div className="row"><button type="button" className="is-danger" ...>Delete source</button></div>` straight after `section.used-in` (RS-D8).
- `src/research/research.css`
  - `.field-group` is `repeat(auto-fill, minmax(88px, 1fr))` (the old declaration edited in place). There is a new `.field-group.names { repeat(auto-fit, minmax(150px, 1fr)) }`. Both are RS-D19's starting values, unchanged. Measured `.research-fields`: 333 px at a 390 px panel and 203 px at 260 px, in both fonts. That gives three columns and then two, and two names side by side and then stacked.
  - `.research-fields > .row` joins the existing full-width list (`grid-column: 1 / -1`).
  - New `.research-fields textarea.is-fit { resize: none; min-height: 0 }`. It is two classes, so it outranks `.research-panel textarea` and leaves note text areas their grip.
  - Deleted `.source-actions .is-danger { margin-left: auto }`.
- `src/layoutBudget.json`: `research.css` goes from 53 to 52, the deleted `margin-left: auto`. Nothing counted was added: `grid-template-columns`, `grid-column`, `resize` and `min-height: 0` are not counted.
- `tests/rs-source-form.spec.ts` is new (12 cases).

## Specs found (registered with `files add` before editing)
- `tests/ch-source-names.spec.ts`, "names rows in light and dark at three widths". It pressed Tab from "translator 1 family name" and expected Remove next. Remove now sits before the name fields, so the test focuses the given name and presses Shift+Tab. Its picture clip started at the first `.research-fields > .field-group`, which is now the names group below the title line. It starts at the first `.research-fields > .row`, so the hover and focus pictures still show Remove.
- `tests/w9-research-panel.spec.ts`: the Cite here distance bound goes from 760 to 780. Its fixture types four names in the Authors box, which is now four lines instead of three: measured 763.47, which is +19.5 px, one line. A comment records why, as the earlier changes there did.
- `tests/sidebar-context-menu.spec.ts` (on the card): step 8's grep. Every "Delete source" there is the sidebar menu's item, so no query depended on the old place, and it is not edited. `tests/mn-menu-focus.spec.ts:255` is also a menu row, so it is not touched either.

## Card says / code says (Decision 9) -- told the coordinator by msg
- Card check (a) says "the Remove button's left edge equals the title field's". Step 2 says "Author 1" and Remove share one `row` line, so Remove cannot also start at the form's left edge. The 0.6.0 picture `research--source--open-p1--light.png` (L080) shows the fault: Remove was a grid cell stretched to a column with its text centred, so its text was "set in" while its box was flush.
- **Taken:** "Author 1" starts at the Title field's left edge. Remove ends at the Title field's right edge on the same line, with its text flush with its own box. The spec asserts all three, plus Remove above the name fields.

## New cases (`tests/rs-source-form.spec.ts`)
- `source form at a 390 px panel in System, Chicago`, `... 260 px ... System, Chicago`, `... 390 px ... Futura, Chicago`, `... 260 px ... Futura, Chicago`, and the same four with `APA`: 8 check cases, soft assertions.
  - Each case builds one project with a hand-entered source ("Ada Example", which checks the Authors box) and four imported sources by CSL JSON. The journal has two person authors, the 70-character journal name "Journal of Comparative Coastal Studies and Maritime Environment Change", volume, issue, pages, article number and a DOI. There are also a book with an edition, a website, and a chapter with an editor.
  - Checks (a) to (d) run on the journal with More details open, once with Used in open and once with it collapsed.
  - The keyboard check: Tab from the Used in toggle reaches Delete source, with Used in open and with it collapsed.
  - (e) The return journey: Notes and back, then Used in closed and opened. The whole measurement must equal the first one, deep equality to 0.01 px, with boxes measured from the open source's own corner.
  - Last, Delete source is clicked and the journal's row is gone (5 rows become 4).
- `pictures: System, light`, `pictures: System, dark`, `pictures: Futura, light`, `pictures: Futura, dark`: 4 cases, SHOTS.

## Fail-first
Run on the tree after RS-4 with the product untouched (only the new spec present). Log `node_modules/.cache/personal-word-beta/v7/RS-5-logs/failfirst.log` (`-g "source form"`): **8 failed**. Failures by check, the same in both fonts and both styles:
```
390: Authors box has no grip (Received "vertical"); Authors box rows (Received 3); Authors box one line high (Received 65.53 < 37.7)
390: Remove ends at the Title field's right edge; Remove on the Author 1 line; Remove's text is not set in; Remove above the name fields
390: Year under Volume, same width; Article number under Issue, same width; Edition as wide as Title
390 and 260: Delete source follows Used in in the DOM; Delete source at or below Used in; Delete source not on Cite here's row;
             Tab reaches Delete source with Used in open; ... with Used in collapsed
260: name fields stacked; Volume, Issue, Pages columns; inputs under 80 px            <- (b) at 260
  8 failed
```
So (a), (c), (d), and (b) at 260 failed, as the card says.
- (b) at 390 passed on the old tree: no cut label, no overlap, no sideways scroll.
- In that run, the (e) return-journey check also failed. The cause was in the spec: it measured against the viewport, and the list's scroll moved everything. The boxes are now measured from the open source's corner. That change leaves every left, right and width equality and every overlap test as it was.

## Checks (`plancheck.py --checks RS-5`)
1. TSC `npx tsc -b`: no output, exit 0.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts` and 3. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`, run together: `Test Files 4 passed (4)`, `Tests 36 passed (36)`. `research.css` = 52 in `layoutBudget.json`, one lower than before.
4. E2E (card list), log `RS-5-logs/e2e-4.log`:
```
  ✓  47 tests/rs-source-form.spec.ts:181:7 › source form at a 260 px panel in Futura, APA (5.0s)
  ...
  4 skipped
  75 passed (1.7m)
test-slot: 21:02:55 slot 1 released (RS-5) status=0
```
   - The 12 new cases all ran and passed: 8 "source form at ..." and 4 "pictures: ...". Every other spec in the list passed. `sidebar-context-menu` now has more cases than `BASELINE.md`'s 18, added by earlier cards.
   - Earlier runs:
     - `e2e-1.log`: 6 failed. These were `ch-source-names` (Tab order) and `w9-research-panel` (bound), fixed as above. The other four were the 4 APA cases' return journey: APA's Reference preview arrives after the source opens and lengthens the citation zone. The spec now waits until the citation zone shows the journal name before it measures.
     - `e2e-2.log`: 74 passed, 4 skipped, 1 failed. The failure was `sidebar-context-menu` "floating: ... the menu still opens at the pointer" (menu top 20 px off). It has nothing to do with the Research panel, and it passed in e2e-1. Re-run alone: `e2e-3-sidebar.log`, `28 passed`, `4 skipped`. `src/styles.css` was being edited by another card at the time (modified 20:57).
   - The 4 skipped are `sidebar-context-menu`'s, as `BASELINE.md` lists (4).
5. Spec type-check (the brief's line) on `tests/rs-source-form.spec.ts tests/ch-source-names.spec.ts tests/w9-research-panel.spec.ts`: no output, exit 0.

## Pictures (SHOTS)
Folder `node_modules/.cache/personal-word-beta/v7/RS-5/rs-source-form-pictures-<font>-<scheme>/`. Chicago, Plain.
- Starting state for every picture: one project with the five sources above, Research open, the named source open with More details open and Used in open.
- The sizes, in order: 2560 x 1415 at a 390 px panel, then 1440 x 900 at a 390 px panel, then 1440 x 900 at 260 px. The 260 width is set on the aside in the page, as RS-3 did.
- Files: `<kind>-top-<w>x<h>-<panel>-<font>-<scheme>.png` (the source's row at the top: the names rows and the grid) and `<kind>-end-...png` (scrolled so Delete source is at the bottom). `<kind>` is journal, book, website or chapter.
- Question: "Can I read every label and value, and where is Delete source relative to Used in?"
- 96 files: 4 sources x 2 views x 3 sizes x 2 fonts x 2 schemes.
- Looked at by me: `journal-top-1440x900-390-System-light` and `journal-top-1440x900-260-Futura-dark`.
  - At 390, "Author 1 ... Remove" is on one line, the given and family names sit side by side, Volume, Issue and Pages are three columns, and Year and Article number sit under Volume and Issue.
  - At 260, the names stack, Volume and Issue are two columns, and every label is whole.
- Also looked at: the earlier run's `journal-end-1440x900-390-System-light` (end view, same layout): "Used in", its count and its empty line, then "Delete source" in red on its own line below it. The other 92 files were not looked at.
- In every journal picture the 70-character journal name is cut at the input's edge. A one-line text field scrolls its value, which is how it worked before this card, and the card does not change it. The owner may want a wrapping field for long names: a question, not done here.

## For the owner
- The Remove placement above (Decision 9): "Author 1 .......... Remove" on one line, Remove flush with the form's right edge.
- **More details closes when you switch to Notes and back** (the source stays open). This is behaviour from before this card, seen in every run, and the card does not change it. The return-journey check re-opens More details before it compares.
- The citation card (`variant="card"`) keeps its own two-column `.citation-card .field-group` rule (`citation-card.css`, not on this card). Its journal Year now sits in a one-cell group, in the left column. It used to sit in the card's `research-fields` grid. Not pictured.

- A one-line field cuts a long value at its edge (the 70-character journal name). The card does not change this.

## Mac-only check
- In the Mac app, open a journal source with two authors:
  - "Author 1" and "Remove" are on one line, Remove at the right edge, with the given and family names side by side under it.
  - Year and Article number line up under Volume and Issue.
  - Edition is full width.
  - Delete source is in red on its own line under Used in, whether Used in is open or collapsed.
- Drag the panel to its narrowest: the two names stack, Volume, Issue and Pages take two columns, and nothing is cut.
- A hand-entered source with one name: the Authors box is one line, with no resize grip. Press Return after the name: the box grows to two lines.

## Document lines
- design-system, "Research panel zones (T264)": change "then Cite here, Add quote and Delete source at the far right" to "then Cite here and Add quote". After the Used in clause, add: "Delete source stands on its own line after Used in, outside its collapsible part."
- design-system, Research panel: "An author row is a `row` line (the role and number, then Remove at the line's end) over a `field-group names` that puts the two names side by side when each gets 150 px and stacks them otherwise. Other field groups use the columns that fit (at least 88 px each), so a two-cell group lines up with a three-cell one. The Authors box is one line per name, with no grip."
