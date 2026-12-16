# RD-3 -- The Read paper: titles as headings or none, no arrows, no empty-section sentence

Worker: w1d-opus-f (Opus high). Board task T908. Ledger rows RD-a, RD-b. Status: CLAIMED (Chromium only).

## Progress
- Claimed once T856 (LK-1) left `src/styles.css`. Registered files compared before editing: `src/app/ReadView.tsx`, `tests/my-read-contents.spec.ts`, `tests/scrollspy.spec.ts` unchanged from HEAD (no approved copy holds them); `src/styles.css` = `notes/approved/LK-1/src/styles.css` (also = MN-13, PJ-1); `src/app/readContent.ts`, `src/app/readContent.test.ts`, `tests/rd-read-paper.spec.ts` did not exist. No earlier RD-3 work.
- Unit fail-first seen; steps 3 to 10 written; one slot run (`node_modules/.cache/personal-word-beta/v7/RD-3-logs/run.log`): phase 1a = the untouched `ReadView.tsx` and `styles.css` with the new spec (pictures left out); phase 1b = steps 4 and 6 in place with step 5 (the flag in `contentKey`) left out, case (2) only; phase 2 = this card and its eight specs. Each phase's files were put back after its build (`RESTORED: RD-3 files back (cmp clean)` three times). Pictures looked at. Sent to review.
- Rejected by w1d-rev-f (message #4931) for two evidence gaps, code kept: (1) the spy with the headings off was left as a hand-test line; (2) no 850 x 600 pictures. Re-claimed (T908) for the repair. Changes, `tests/rd-read-paper.spec.ts` only:
  - Case (1) now seeds `PAPER_SPY`: the step 1 project with twelve more paragraphs under Last, so the paper scrolls past Note only (the spy lights Last whenever the paper is at its end). The screenshots keep the step 1 project.
  - New `checkSpy`, run in case (1) with the headings on and off, in both layouts: after each rail jump the lit Manuscript line is recorded, and with the headings off no empty section may be lit; then the reading line (a third of the way down the paper, `activeIndex` in `src/components/scrollspy.ts`) is placed through the middle of each drawn section's first block, found by what it shows (Words' sentence, the table, the note number, Last's sentence), and that section's line must be lit (`data-state="active"`). A placement the paper cannot scroll to is recorded, not checked; with the headings off at least two placed checks must be made.
  - Why not "lit = the section jumped to": a rail jump parks the anchor 100 px below the paper's top (`src/app/useSidebarSpy.ts`) and the spy lights the last section whose anchor is at or above the line a third of the way down. A section shorter than about 157 px at 1240 x 840 (Words and Note only with the headings off) is passed over after a jump to it, headings on or off: the spy's standing rule, not this card's. So the jumps are recorded and the hard check uses the placed line.
  - 850 x 600 added to the screenshot loop (Plain and Color, light and dark).
  - A first repair run (`.../RD-3-logs/run2-stopped.log`) was stopped by me (TERM to its own `test-slot.sh`; slot released, files restored, `cmp` clean) once phase F showed two spec faults: the placed-line locator `p:text(...)` matched nothing (90 s timeout), and the lit-line read could return the line from before the jump (its first two reads came before the scroll event: "Go to Words -> lit Last", "Go to Last -> lit Note only" with the headings on). Fixed: the blocks are found with `.filter({ hasText })`, and the read waits two animation frames, then until two reads 200 ms apart agree.
  - Repair slot run (`.../RD-3-logs/run2.log`): phase F = a doctored `ReadView.tsx` (Page view, headings off: each anchor after its section's content instead of before it), case (1) Page view, to see the new checks fail; phase 2 = this card's code, `tests/rd-read-paper.spec.ts` whole.

## What changed
- New `src/app/readContent.ts`: `hasReadableContent(content)`: false when the doc holds only empty paragraphs (no inline content, or only spaces and line breaks); true for any other block (image, table, heading, list...) or a paragraph holding any other inline node (text, a note marker).
- New `src/app/readContent.test.ts`: 3 cases (below).
- `src/app/ReadView.tsx`:
  - reads `const [headings, setHeadings] = useSetting(readSectionHeadings)` (RD-1's setting);
  - Page view: each section draws `<h2 id="read-<id>" className="read-title">{title}</h2>` when `headings`, else the Default 7 anchor `<div id="read-<id>" className="read-anchor" aria-hidden="true" />` (a direct child of the sheet); then its `ReadDocument` only when `hasReadableContent(e.content)`, else nothing;
  - continuous view: `<section id="read-<id>">` keeps the id; inside, `<h2 className="read-title">` only when `headings`, and the `.read-prose` block only when `hasReadableContent`;
  - both "This section is waiting for words." lines and both `↗` title buttons are gone;
  - `PagedSheet`'s `contentKey` ends `|h1` or `|h0`;
  - a checkbox "Section headings" after Page view in the `reader-options` toolbar, Bibliography's markup (`<label className="cluster gap-2"><input type="checkbox" .../>Section headings</label>`);
  - "Export plain text" (both branches) builds `(sectionHeadingsOn(project.documentSettings) ? e.title + "\n\n" : "") + e.text`, joined by `"\n\n"` (Default 4);
  - `openEntry` and `setMode` stay in the props type (MainPane.tsx, read only here, still passes them) but are no longer read; each carries a one-line comment. MainPane can drop them in a later card.
- `src/styles.css`: the `.read-title span` rule removed (nothing draws that span). No rule added.
- `tests/my-read-contents.spec.ts:114`: `read.locator(".read-title").first()` became `read.getByRole("heading", { level: 2 }).first()`.
- `tests/scrollspy.spec.ts`: not changed: no step clicks a Read title (grep: no `.read-title`, no `↗`; its rail clicks are `button.spy-line`).
- New `tests/rd-read-paper.spec.ts`, 11 cases:
  1. `(1) Page view: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again`
  2. `(1) continuous view: ...` (same)
  3. `(2) a long project repaginates when Section headings goes off and back on, and the setting never writes the project`
  4. `(8) the fb-paged-read project's page count in Read's Page view, recorded` (step 8's count; the fb-paged-read seed copied)
  5. `(9) Read's Export plain text follows Export's Section headings, not Read's`
  6. to 11. `RD-3 screenshots <2560x1415 | 1240x840 | 862x682> <Plain | Color>: Page view and continuous view, headings on, off, on; the checkbox at rest and focused`
  Every case uses Reduce Motion so rail jumps are instant; measurements go to the run log and the annotations.

Grep of `tests/` (step 10): `"↗"`: no hits. `.read-title`: `tests/my-read-contents.spec.ts:114` (rewritten) and `tests/w07-scenes.spec.ts:481` (reads `.manuscript-read .read-title` texts for the CS-6 scene; that spec runs only with `W07_BASELINE=1`, is not registered here, and still finds the class; its texts lose the " ↗"). No test clicks a Read title.

## Fail-first
Unit (`npm test -- src/app/readContent.test.ts`, test written before the module):
```
 FAIL  src/app/readContent.test.ts [ src/app/readContent.test.ts ]
Error: Cannot find module './readContent' imported from /Users/ethansiegel/Local Projects/VC Projects/Project 13 - Word Processor/src/app/readContent.test.ts
 Test Files  1 failed (1)
      Tests  no tests
```
Browser, phase 1a (untouched `ReadView.tsx` and `styles.css`):
```
title size, Page view: button 27px / normal
  ✘  1 tests/rd-read-paper.spec.ts:201:3 › (1) Page view: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again (6.3s)
title size, continuous view: button 27px / normal
  ✘  2 tests/rd-read-paper.spec.ts:201:3 › (1) continuous view: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again (6.9s)
first record: {"sheets":26,"blank":[]}
  ✘  3 tests/rd-read-paper.spec.ts:235:1 › (2) a long project repaginates when Section headings goes off and back on, and the setting never writes the project (1.5m)
fb-paged-read project pages: 17
  ✓  4 tests/rd-read-paper.spec.ts:292:1 › (8) the fb-paged-read project's page count in Read's Page view, recorded (2.1s)
  ✘  5 tests/rd-read-paper.spec.ts:352:1 › (9) Read's Export plain text follows Export's Section headings, not Read's (1.5m)
  1) ... (1) Page view ...
    Error: expect(locator).toHaveCount(expected) failed
    Locator:  locator('.manuscript-read').getByText('This section is waiting for words.')
    Expected: 0
    Received: 4
  2) ... (1) continuous view ...
    Locator:  locator('.manuscript-read').getByText('This section is waiting for words.')
    Expected: 0
    Received: 4
  3) ... (2) ...
    Error: locator.uncheck: Test timeout of 90000ms exceeded.
      - waiting for locator('.manuscript-read').getByRole('checkbox', { name: 'Section headings' })
  4) ... (9) ...
    Error: locator.uncheck: Test timeout of 90000ms exceeded.
      - waiting for locator('.manuscript-read').getByRole('checkbox', { name: 'Section headings' })
  4 failed
  1 passed (3.4m)
phase 1a exit 1
```
It fails on the placeholder, as the card expects. Four sentences, not three: "Note only" (a paragraph holding only a note marker, `text` empty) was also called empty by the old `e.text` test. In (9) the first download (today's output) matched `"One\n\nFirst.\n\nTwo\n\nSecond."` before the missing checkbox stopped it.

Browser, phase 1b (steps 4 and 6 in place, step 5 left out: `contentKey` without `|h1`/`|h0`), case (2):
```
first record: {"sheets":27,"blank":[]}
headings off: {"sheets":27,"blank":[23,24,25,26]}
  ✘  1 tests/rd-read-paper.spec.ts:235:1 › (2) a long project repaginates when Section headings goes off and back on, and the setting never writes the project (3.6s)
    Error: no blank page with the headings off
    - Expected  - 1
    + Received  + 6
    > 254 |   expect(off.blank, "no blank page with the headings off").toEqual([]);
  1 failed
phase 1b exit 1
```
Without the flag the surface is not remounted: the old spacers stay, the page count stays 27 and pages 23 to 26 are blank. The case guards the key.

## Checks (Decision 18; `plancheck.py --checks RD-3`)
1. TSC `npx tsc -b`: no output, exit 0.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts`:
```
 Test Files  1 passed (1)
      Tests  3 passed (3)
```
3. RATCHET `npm test -- src/fileSize.test.ts`:
```
 Test Files  1 passed (1)
      Tests  2 passed (2)
```
4. UNIT `npm test -- src/app/readContent.test.ts src/editor/staticPagination.test.ts`:
```
 Test Files  2 passed (2)
      Tests  7 passed (7)
```
New unit cases: `is false for an empty doc, one empty paragraph and two empty paragraphs`; `is false for a paragraph holding only spaces`; `is true for text, an image alone, a table alone, a heading and a paragraph holding only a note marker`.
5. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`:
```
 Test Files  3 passed (3)
      Tests  33 passed (33)
```
6. Spec type check (brief's full tsc command) on `tests/rd-read-paper.spec.ts`: no output, exit 0.
7. E2E, phase 2 (the card's eight specs):
```
Running 84 tests using 3 workers
title size, Page view: h2 25px / 35px
  ✓  41 tests/rd-read-paper.spec.ts:201:3 › (1) Page view: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again (3.7s)
title size, continuous view: h2 27px / normal
  ✓  44 tests/rd-read-paper.spec.ts:201:3 › (1) continuous view: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again (3.1s)
first record: {"sheets":27,"blank":[]}
headings off: {"sheets":22,"blank":[]}
headings on again: {"sheets":27,"blank":[]}
  ✓  47 tests/rd-read-paper.spec.ts:235:1 › (2) a long project repaginates when Section headings goes off and back on, and the setting never writes the project (11.3s)
fb-paged-read project pages: 17
  ✓  54 tests/rd-read-paper.spec.ts:292:1 › (8) the fb-paged-read project's page count in Read's Page view, recorded (1.8s)
  ✓  56 tests/rd-read-paper.spec.ts:352:1 › (9) Read's Export plain text follows Export's Section headings, not Read's (2.1s)
  ✘  71 tests/scrollspy.spec.ts:340:1 › (i) Fragments and Research rows have lines with idle/open/active states and a 24 px gutter (1.5m)
  ✘  81 tests/scrollspy.spec.ts:597:1 › (o) at the 190 px sidebar idle lines are unchanged and Fragments/Research labels stay readable (1.5m)
  2 failed
  82 passed (5.9m)
phase 2 exit 1
```
By file (BASELINE.md in brackets, passed | failed | skipped): `rd-read-paper` 11 passed (new); `my-read-contents` 4 [4|0|0]; `fb-paged-read` 2 [2|0|0]; `scrollspy` 20 passed, 2 failed [22|0|0]; `ed-read-peek` 6 [3|0|0, later cards added cases]; `ap-references` 4 [4|0|0]; `appearance` 21 [21|0|0]; `fp-version-pages` 14 [9|0|0, later cards added cases]. Nothing skipped.

Step 8 records: title size before (both layouts) `button 27px / normal`; after: Page view `h2 25px / 35px` (`.writing-surface h2` wins, History's look, Default 5), continuous `h2 27px / normal`. The fb-paged-read project in Read's Page view at 1440 x 900: 17 pages before and 17 after. Step 2's long project: 26 pages before this card (titles as 27 px buttons), 27 with RD-3's 25 px h2 titles (line height 35 px against "normal"); 22 with headings off; 27 again on. The one-page difference is within the title-size difference the card allows (no more than one page).

### Failures that are not this card's
- Caused by this card, in a file it does not hold (found by w1d-opus-g, #4974, after review began): `tests/floating.spec.ts:448` expects more than one `.read-prose` box, but its `openReader` adds three empty sections, which this card by design no longer draws. Test-only fix proposed to the holder (T940): `toBeGreaterThan(0)` with a comment. Missed here because floating.spec.ts was not in the card's spec list.
- `tests/scrollspy.spec.ts:340` "(i) Fragments and Research rows have lines ..." and `:597` "(o) at the 190 px sidebar ...": `Test timeout of 90000ms exceeded.` Both open Research beside one writer, which tucks the sidebar since WS-1 (WS-17's group A, as w1d-opus-g reported in message #4910). This card leaves `tests/scrollspy.spec.ts` unchanged from HEAD; w1d-opus-g fixes both under T940.

## Pictures (`node_modules/.cache/personal-word-beta/v7/RD-3/rd-read-paper-RD-3-screens-*/`, 120 files)
Start: the step 1 project in Read (Words, Empty one to three, Picture only, Note only, Last), at the size named, Page view then continuous view, scrolled so Empty two is centred; Section headings on, then off, then on again; then the controls at rest and with keyboard focus on the checkbox. Question: "Can the reader tell where each empty section is, and is anything on the paper read as an instruction rather than the writing?"
- `rd3-page-on-2560x1415-plain-light.png` (looked at): "Words" as a heading, its sentence, then "Empty one", "Empty two", "Empty three" as three headings one after another with nothing under them, "Picture only" with its table, "Note only" with its note number. No arrows, no "waiting for words". Each empty section is told by its heading alone; nothing reads as an instruction.
- `rd3-page-off-2560x1415-plain-light.png` (looked at): no section titles; the sentence, the table, the note number "1", "The last words.", then Notes. The empty sections draw nothing; the checkbox is clear. Where the empty sections are cannot be told from the paper (Default 6, state off); the rail on the right still has its seven lines.
- `rd3-continuous-on-1240x840-color-dark.png` (looked at): continuous view, the same headings in 27 px; Color palette tints the sidebar icons; nothing under the three empty headings.
- `rd3-continuous-off-862x682-plain-light.png` (looked at): sidebar tucked at 862; no titles; the blocks follow one another with no gap for the empty sections.
- `rd3-page-controls-focus-862x682-color-dark.png` (looked at): the controls row Font, Size, Line spacing, Page view, Section headings; the checkbox (checked) carries the focus ring; the paper below with headings.
- Not opened one by one: the other 115 (same states, other sizes, palettes and schemes).
- 850 x 600 pictures: missing in the first run, added in the repair (below).

## Mac-only check
- Read a project with an empty section: no "This section is waiting for words."; titles are plain headings with no arrow and do nothing on click; the sidebar row opens a section for writing. Untick "Section headings" in Read's controls: titles go, empty sections show nothing, the rail still reaches every section; tick it again: the pages are as before. Export > Plain text and Read's "Export plain text" still print titles (Export's Section headings is on).

## Document lines
- user-guide, Read: "Section headings in Read's controls shows or hides section titles on the Read paper only; exports follow Export's own Section headings. An empty section shows only its title when Section headings is on, and nothing when it is off; the rail and Contents still reach it. Edit a section from its sidebar row. Export plain text in Read follows Export's Section headings."
- design-system, under "Bibliography and PDFs" (or a Read section): "On the Read paper a section title is a heading, never a control; navigation is the sidebar and the rails (owner decision B, 2026-12-12)".

## Failures that are not this card's
- `src/designTokens.test.ts` "has a Light override and the same colour token names in light and dark" fails on the untouched `styles.css` too (`- "--tip-width"` missing from one list); checked by putting the approved `styles.css` back for one run (`Tests  1 failed | 11 passed (12)`) and restoring (`cmp` clean). Not in RD-3's checks; reported.

## Repair (rejection #4931): the spy with the headings off, and 850 x 600

### Fail-first for the new spy checks (repair run, phase F: doctored `ReadView.tsx`, each Page view anchor after its section's content when the headings are off)
```
Running 1 test using 1 worker
spy jump, Page view, on: Go to Words -> lit Empty one
spy jump, Page view, on: Go to Empty one -> lit Empty two
spy jump, Page view, on: Go to Empty two -> lit Empty three
spy jump, Page view, on: Go to Empty three -> lit Picture only
spy jump, Page view, on: Go to Picture only -> lit Picture only
spy jump, Page view, on: Go to Note only -> lit Note only
spy jump, Page view, on: Go to Last -> lit Last
spy line, Page view, on: line inside Words: {"block":433,"line":245,"clamped":false} -> lit Words
spy line, Page view, on: line inside Picture only: {"block":873,"line":245,"clamped":false} -> lit Picture only
spy line, Page view, on: line inside Note only: {"block":1066,"line":245,"clamped":false} -> lit Note only
spy line, Page view, on: line inside Last: {"block":1431,"line":245,"clamped":false} -> lit Last
spy checks, Page view, on: 4 placed checks made
spy jump, Page view, off: Go to Words -> lit Empty three
spy jump, Page view, off: Go to Empty one -> lit Empty three
spy jump, Page view, off: Go to Empty two -> lit Empty three
spy jump, Page view, off: Go to Empty three -> lit Empty three
spy jump, Page view, off: Go to Picture only -> lit Note only
spy jump, Page view, off: Go to Note only -> lit Note only
spy jump, Page view, off: Go to Last -> lit Last (at the end)
spy line, Page view, off: line inside Words: {"block":356,"line":245,"clamped":false} -> lit Words
spy line, Page view, off: line inside Picture only: {"block":477,"line":245,"clamped":false} -> lit Empty three
spy line, Page view, off: line inside Note only: {"block":595,"line":245,"clamped":false} -> lit Picture only
spy line, Page view, off: line inside Last: {"block":649,"line":245,"clamped":false} -> lit Note only
spy checks, Page view, off: 4 placed checks made
  ✘  1 tests/rd-read-paper.spec.ts:282:3 › (1) Page view: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again (9.7s)
    Error: off: "Empty three" draws nothing
    Error: off: the block after "Words"'s anchor is its first block
    Error: off: the block after "Picture only"'s anchor is its first block
    Error: off: the block after "Note only"'s anchor is its first block
    Error: off: the block after "Last"'s anchor is its first block
    Error: Page view, off: after "Go to Words" no empty section is lit (lit: Empty three)
    Error: Page view, off: after "Go to Empty one" no empty section is lit (lit: Empty three)
    Error: Page view, off: after "Go to Empty two" no empty section is lit (lit: Empty three)
    Error: Page view, off: after "Go to Empty three" no empty section is lit (lit: Empty three)
    Error: Page view, off: with the reading line inside "Picture only" its line is lit
    Error: Page view, off: with the reading line inside "Note only" its line is lit
    Error: Page view, off: with the reading line inside "Last" its line is lit
  1 failed
phase F exit 1
```
The new checks fail on the doctored anchors: an empty section is lit after every jump to Words and to the empty sections, and with the reading line on the table, the note number and Last's sentence the line lit is the section before (Empty three, Picture only, Note only). The older checks (nothing under the empty sections, the block after each anchor) fail too.

### Repair run, phase 2 (this card's code, `tests/rd-read-paper.spec.ts` whole)
```
Running 13 tests using 1 worker
title size, Page view: h2 25px / 35px
spy jump, Page view, on: Go to Words -> lit Empty one
spy jump, Page view, on: Go to Empty one -> lit Empty two
spy jump, Page view, on: Go to Empty two -> lit Empty three
spy jump, Page view, on: Go to Empty three -> lit Picture only
spy jump, Page view, on: Go to Picture only -> lit Picture only
spy jump, Page view, on: Go to Note only -> lit Note only
spy jump, Page view, on: Go to Last -> lit Last
spy line, Page view, on: line inside Words: {"block":433,"line":245,"clamped":false} -> lit Words
spy line, Page view, on: line inside Picture only: {"block":873,"line":245,"clamped":false} -> lit Picture only
spy line, Page view, on: line inside Note only: {"block":1066,"line":245,"clamped":false} -> lit Note only
spy line, Page view, on: line inside Last: {"block":1431,"line":245,"clamped":false} -> lit Last
spy checks, Page view, on: 4 placed checks made
spy jump, Page view, off: Go to Words -> lit Picture only
spy jump, Page view, off: Go to Empty one -> lit Picture only
spy jump, Page view, off: Go to Empty two -> lit Picture only
spy jump, Page view, off: Go to Empty three -> lit Picture only
spy jump, Page view, off: Go to Picture only -> lit Picture only
spy jump, Page view, off: Go to Note only -> lit Last
spy jump, Page view, off: Go to Last -> lit Last
spy line, Page view, off: line inside Words: {"block":356,"line":245,"clamped":false} -> lit Words
spy line, Page view, off: line inside Picture only: {"block":477,"line":245,"clamped":false} -> lit Picture only
spy line, Page view, off: line inside Note only: {"block":595,"line":245,"clamped":false} -> lit Note only
spy line, Page view, off: line inside Last: {"block":649,"line":245,"clamped":false} -> lit Last
spy checks, Page view, off: 4 placed checks made
  ✓   1 tests/rd-read-paper.spec.ts:282:3 › (1) Page view: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again (9.9s)
title size, continuous view: h2 27px / normal
spy jump, continuous view, on: Go to Words -> lit Empty one
spy jump, continuous view, on: Go to Empty one -> lit Empty two
spy jump, continuous view, on: Go to Empty two -> lit Empty three
spy jump, continuous view, on: Go to Empty three -> lit Picture only
spy jump, continuous view, on: Go to Picture only -> lit Picture only
spy jump, continuous view, on: Go to Note only -> lit Last
spy jump, continuous view, on: Go to Last -> lit Last
spy line, continuous view, on: line inside Words: {"block":343,"line":245,"clamped":false} -> lit Words
spy line, continuous view, on: line inside Picture only: {"block":736,"line":245,"clamped":false} -> lit Picture only
spy line, continuous view, on: line inside Note only: {"block":890,"line":245,"clamped":false} -> lit Note only
spy line, continuous view, on: line inside Last: {"block":1025,"line":245,"clamped":false} -> lit Last
spy checks, continuous view, on: 4 placed checks made
spy jump, continuous view, off: Go to Words -> lit Picture only
spy jump, continuous view, off: Go to Empty one -> lit Note only
spy jump, continuous view, off: Go to Empty two -> lit Note only
spy jump, continuous view, off: Go to Empty three -> lit Note only
spy jump, continuous view, off: Go to Picture only -> lit Note only
spy jump, continuous view, off: Go to Note only -> lit Last
spy jump, continuous view, off: Go to Last -> lit Last
spy line, continuous view, off: line inside Words: {"block":289,"line":245,"clamped":false} -> lit Words
spy line, continuous view, off: line inside Picture only: {"block":392,"line":245,"clamped":false} -> lit Picture only
spy line, continuous view, off: line inside Note only: {"block":492,"line":245,"clamped":false} -> lit Note only
spy line, continuous view, off: line inside Last: {"block":573,"line":245,"clamped":false} -> lit Last
spy checks, continuous view, off: 4 placed checks made
  ✓   2 tests/rd-read-paper.spec.ts:282:3 › (1) continuous view: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again (8.2s)
first record: {"sheets":27,"blank":[]}
headings off: {"sheets":22,"blank":[]}
headings on again: {"sheets":27,"blank":[]}
  ✓   3 tests/rd-read-paper.spec.ts:319:1 › (2) a long project repaginates when Section headings goes off and back on, and the setting never writes the project (11.1s)
fb-paged-read project pages: 17
  ✓   4 tests/rd-read-paper.spec.ts:376:1 › (8) the fb-paged-read project's page count in Read's Page view, recorded (2.0s)
  ✓   5 tests/rd-read-paper.spec.ts:436:1 › (9) Read's Export plain text follows Export's Section headings, not Read's (2.1s)
  ✓   6 tests/rd-read-paper.spec.ts:459:5 › RD-3 screenshots 2560x1415 Plain: Page view and continuous view, headings on, off, on; the checkbox at rest and focused (6.7s)
  ✓   7 tests/rd-read-paper.spec.ts:459:5 › RD-3 screenshots 2560x1415 Color: Page view and continuous view, headings on, off, on; the checkbox at rest and focused (6.8s)
  ✓   8 tests/rd-read-paper.spec.ts:459:5 › RD-3 screenshots 1240x840 Plain: Page view and continuous view, headings on, off, on; the checkbox at rest and focused (5.1s)
  ✓   9 tests/rd-read-paper.spec.ts:459:5 › RD-3 screenshots 1240x840 Color: Page view and continuous view, headings on, off, on; the checkbox at rest and focused (5.0s)
  ✓  10 tests/rd-read-paper.spec.ts:459:5 › RD-3 screenshots 862x682 Plain: Page view and continuous view, headings on, off, on; the checkbox at rest and focused (5.0s)
  ✓  11 tests/rd-read-paper.spec.ts:459:5 › RD-3 screenshots 862x682 Color: Page view and continuous view, headings on, off, on; the checkbox at rest and focused (7.6s)
  ✓  12 tests/rd-read-paper.spec.ts:459:5 › RD-3 screenshots 850x600 Plain: Page view and continuous view, headings on, off, on; the checkbox at rest and focused (5.8s)
  ✓  13 tests/rd-read-paper.spec.ts:459:5 › RD-3 screenshots 850x600 Color: Page view and continuous view, headings on, off, on; the checkbox at rest and focused (5.6s)
  13 passed (1.4m)
phase 2 exit 0
RESTORED: RD-3 files back (cmp clean)
test-slot: 11:00:18 slot 1 released (RD-3) status=0
```
`tests/rd-read-paper.spec.ts`: 13 passed (case (1) x 2, (2), (8), (9), 8 picture cases, 850 x 600 now among them). The other seven specs were not rerun: `ReadView.tsx` and `styles.css` are unchanged since the first run (`cmp` against the run copies, clean).

### What the spy does with the headings off
- Placed checks (the reading line through each drawn section's first block): Words, Picture only, Note only and Last are each lit, in both layouts, headings on and off: 4 of 4 checked in each of the four runs, none clamped.
- After a rail jump with the headings off no empty section is ever lit (their anchors share one top with the next drawn section, and the spy takes the last of equal tops).
- After "Go to Empty two" with the headings off: Page view lights Picture only (the next drawn section: right by the reviewer's rule). Continuous view lights **Note only**, which is neither an empty section nor the next drawn one. Cause: a jump parks the anchor 100 px below the paper's top and the spy lights the last section whose anchor is at or above the line a third of the way down (245 px here); in continuous view the table is short enough that Note only's anchor is above that line. The same rule shows with the headings on: "Go to Words -> lit Empty one", "Go to Note only -> lit Last" (continuous), inferred to be from before this card (the jump code and `activeIndex` are not RD-3's files; the old tree was not run with these checks). The reviewer's condition says stop and ask for this case: asked on the board (T908 blocked, Q070) before `done`.
- Ruling (coordinator, message #4960, Q070 option A): "It is the spy's standing rule, not RD-3's; record it in notes/RD-3.md with the evidence, unblock and send RD-3 to review now." It goes on the owner's list as a possible later card (a jump that parks the anchor at the reading line, in `useSidebarSpy`/`scrollspy`).

### Pictures at 850 x 600 (looked at)
Question: "Can the reader tell where each empty section is, and is anything on the paper read as an instruction rather than the writing?"
- `rd3-page-on-850x600-plain-light.png`: sidebar tucked; "Words" heading and its sentence, then "Empty one", "Empty two", "Empty three" as three headings with nothing under them, then "Picture only" and its table. Each empty section is told by its heading; nothing reads as an instruction. The rail's seven lines sit at the right edge of the paper.
- `rd3-page-off-850x600-plain-light.png`: the project title, the sentence, the table, the note number "1", "The last words." No titles; the empty sections draw nothing and cannot be told from the paper (Default 6, off). Nothing reads as an instruction.
- `rd3-continuous-off-850x600-color-dark.png`: the same in continuous view, dark: sentence, table, "1", "The last words.", no gaps for the empty sections.
- Not opened: the other 37 pictures at 850 x 600 (same states, other palettes and schemes).

## Stop-and-ask conditions, checked
- fb-paged-read project: 17 pages before and after (no change).
- The zero-height anchor and `paginateStatic`: with headings off the long project has no blank page and every rail jump lands (case 2, Page view); with them on again every anchor is on its first-record page.
- On-off-on: page count 27, 22, 27 and `anchorPage` equal to the first record (case 2 passed `toEqual`).
- `useReadSpy` marking the wrong section with headings off: now checked in case (1); see the repair section. One open question (continuous view, "Go to Empty two" lights Note only).
