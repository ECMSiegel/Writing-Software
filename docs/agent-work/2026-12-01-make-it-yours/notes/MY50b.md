# MY50b -- Word import keeps text inside wrappers (T476)

Change (src/import/docxImport.ts, about 25 lines):
- Body level: `bodyBlocks()` flattens body children through `w:sdt/w:sdtContent` and block-level `w:customXml`, recursively, in order; the body loop now walks that list.
- Inside a paragraph: the child loop of `parseParagraph` became `walkInline(parent)`, which recurses into `w:sdt/w:sdtContent`, `w:smartTag`, `w:customXml`, `w:fldSimple` and handles every other child exactly as before. Complex fields (fldChar/instrText) untouched, so instruction text is still not imported.
- Both recursions go through `assertTreeDepth`, so deep nesting fails the same way as other deep trees.

Tests (src/import/richImport.test.ts, "DOCX wrappers keep their text (MY50b)", 8 tests): body control with paragraphs; body control with a table; Word TOC control; inline control (word kept in place, bold mark kept); smartTag + inline customXml + fldSimple (instruction not text); block customXml; complex field still drops instruction; nested two deep (body and inline). Each checks words in = words out, once, in order, and runs validateProject.

Fail-first (wrappers doctored off, restored at once by hand): 7 failed | 92 passed (the 8th, complex fields, passes before and after by design).
After: `npx vitest run src/import` -> 4 files, 129 passed.

Fuzz (node_modules/.cache/T401-rereview2, vitest -c its config): 30 passed; "FUZZ done flattened 0 lost 0", "CFUZZ done 400 lost 0"; BODY sdt in 3 out 3. (The "INLINE SDT in 3 out 1" line is the probe's word counter on the joined text "beforeinlinewordafter"; the word is kept.)

Plan differences: none.
Slot run: 15 passed (import.spec, rich-import.spec, import-cancel.spec), slot 2 released status=0.

## Opus review, 2026-12-02 (agent-6b3d): REJECTED

What works (probes in node_modules/.cache/T476-review/review.test.ts, log out.txt): body controls with paragraphs, a whole table, paragraphs + table mixed, a list around/inside a control, three-deep nesting (body and inline), inline control mid-sentence keeps bold, fldSimple keeps the result and drops the instruction, a complex field whose result sits in a control, Word's citation control, a footnote reference in a control (note imports and attaches once), images in a control, a control in a cell in a control, empty or missing sdtContent, headings, page break before and caption inside a control. Every case passes validateProject. Ordinary documents: walkInline and bodyBlocks change nothing when there is no wrapper (same children, same order, same depth checks). `npx vitest run src/import` 139 passed; T401 fuzz 30 passed, "lost 0" both fuzzes; slot run (import, rich-import, import-cancel) 15 passed, slot 2 released status=0; `npx tsc -b` clean. Deep nesting: 101+ wrappers stop at assertTreeDepth with the usual error; a 5000-deep body overflows the stack inside the test DOMParser polyfill (setup.ts walk), not in bodyBlocks, so native WebKit is unproven but the app code is bounded. 20000 inline controls: same time as 20000 plain runs. Fail-first: tests 1-6 and 8 assert words the 61b1c1f loops dropped, so they fail there; test 7 (complex fields) is a pin on unchanged behaviour and cannot fail: accepted as a pin.

Required changes (each with a test seen failing first):
1. Hyperlinks and inline tracked insertions still lose wrapped text. `src/import/docxImport.ts:649` (hyperlink) and `:679` (ins) read only direct `w:r` children: `<w:hyperlink><w:smartTag><w:r>Paris` loses "Paris", `<w:hyperlink>` holding an `w:sdt` loses its word, `<w:ins><w:sdt>...` loses its word. Walk their children with the same wrapper rules as walkInline (links keep their link mark on the unwrapped runs).
2. Table cells and body insertions. `cellBlocks` (`:853`) and `childrenThroughControls` (`:46`) unwrap `w:sdt` but not `w:customXml`: a customXml around a cell's paragraphs or around a row imports nothing. Unwrap customXml there too. Body-level `w:ins` (`:964`) reads only direct `w:p`: an sdt inside it is lost; route it through bodyBlocks.
3. Placeholder ruling: a control whose `w:sdtPr` has `w:showingPlcHdr` (not set to 0/false) is showing Word's prompt ("Click or tap here to enter text."), not writing; today it imports as manuscript text (new with this change, since the control used to be dropped). Skip such a control's content on every unwrap path (body, inline, cell). No warning required.
4. Word's real table of contents (TOC1 paragraphs: hyperlink, title run, `w:tab`, PAGEREF field) imports as "Introduction1", "Methods3": `w:tab` in a run emits nothing (parseRun, loop at about `:490`). Import `w:tab` (and `w:ptab`) as one space so the page number stays a separate word. Replace the TOC test's plain paragraphs with this real shape. Page numbers importing as stray text, and one empty paragraph left by the field-end paragraph, are accepted.

Notes (not blocking): add a test for a complex field whose result runs sit inside a control (that shape can fail; test 7 cannot).
Follow-up (separate task, not T476): footnote text inside a wrapper is lost. `src/import/docxImport.ts:306-314` reads only `w:p > w:r > w:t` in footnotes.xml: "See <sdt>Smith</sdt> <hyperlink>link</hyperlink> end" imports as "See end". Word citations and URLs in notes have exactly this shape.
Plan differences: none noted; none found.

## Repair 1, 2026-12-02 (agent-273c)

Changes, all in src/import/docxImport.ts; tests in src/import/richImport.test.ts (new block "DOCX wrappers keep their text (MY50b repair 1)", 8 tests).
1. walkInline now takes an output list; hyperlink and inline w:ins walk their children through it (smartTag, sdt, customXml, fldSimple), links keep their link mark on every unwrapped run.
2. New wrapperContent() helper: customXml and sdt unwrap in childrenThroughControls (rows, cells), cellBlocks, walkInline, bodyBlocks. Body-level w:ins goes through bodyBlocks (old special branch removed).
3. wrapperContent returns null for an sdt whose sdtPr has w:showingPlcHdr (not 0/false): content skipped on body, inline, cell and footnote paths.
4. w:tab and w:ptab in a run import as one space (it imported nothing before, so ordinary text with tabs only gains a space where it used to run words together).
5. Complex field with result runs in a control: pinned (it passed already).
6. Footnotes: paragraphs found through controls (childrenThroughControls) and read by noteInlineText (r, sdt, customXml, smartTag, fldSimple, hyperlink, ins), in order, once. footnotes.xml only; no endnotes code exists.

Fail-first (before the fix, 7 failed | 100 passed): hyperlink (got go, Oslo, end), inline ins (a, plain), customXml cells/rows (empty), body ins (insbody lost), placeholder (prompt text imported), TOC (Introduction1, Methods3), footnote (See, end). Test 5 passes before and after by design.
After: npx vitest run src/import 147 passed; T401 fuzz 30 passed; slot run import/rich-import/import-cancel 15 passed (slot 1 released status=0); npx tsc -b clean.
Plan differences: none. Drawings inside a hyperlink run now import as images (side effect of walking links with walkInline).

## Opus re-review, 2026-12-02: REJECTED (one required change)

Probes: node_modules/.cache/T476-rereview/ (predecessor's review.test.ts and fn.test.ts re-run on the repaired code, plus mine.test.ts; logs out.txt, mine.txt, fn.txt, slot.log).
What is right:
1. Hyperlink and inline w:ins walk smartTag, sdt, customXml and fldSimple; every unwrapped run keeps the link mark (`go Oslo ctl 5 cx` all linked). A drawing inside a hyperlink run now imports as an image block after the paragraph, WITHOUT the link (images are blocks; no link mark possible); passes validateProject. Accepted: before it was dropped entirely.
2. customXml unwraps in cells, rows and the body; body w:ins goes through bodyBlocks (a list item, a control and a table inside a body insertion all import). Tracked deletions still import nothing at body, body-in-ins, inline, inline-in-ins, in a hyperlink, in an inline control, in a cell (run and paragraph), in a cell control, and in footnotes (run and paragraph).
3. showingPlcHdr: skipped on body, inline, cell, row and footnote paths; w:val="1"/"true" skipped; w:val="0"/"false" and no flag import.
5. Footnotes: "See Smith link ins end" once and in order; deleted and prompt-only text left out; a wrapped second paragraph imports once; both references attach once. No endnotes code at 61b1c1f or now (no "endnote" anywhere in docxImport.ts): limitation, not a defect.
6. Fuzz (vitest -c node_modules/.cache/T401-rereview2/vitest.config.ts): 30 passed; "FUZZ done flattened 0 lost 0"; "BODY SDT in 3 out 3"; "CFUZZ done 400 lost 0". ("INLINE SDT in 3 out 1" is the probe's counter on the joined text "beforeinlinewordafter"; nothing lost.)
Unchanged elsewhere: all 31 predecessor cases import the same words as before apart from the intended changes (TOC now "Introduction 1 Methods 3 Results 7"; customXml cell/row now import; placeholders gone), all validateProject ok; deep nesting stops at the usual depth error. `npx vitest run src/import` 147 passed; slot run import/rich-import/import-cancel 15 passed, slot 1 released status=0; `npx tsc -b` printed nothing. New tests: 7 of 8 shown failing by the worker; test 5 is a pin, accepted.

Required change (with a test seen failing first):
1. Leading tabs. `src/import/docxImport.ts:523` turns every w:tab into a " " text node, so a paragraph whose first-line indent was typed as a tab (very common in manuscripts) imports as " Once upon a time", and two tabs as two spaces. The editor shows whitespace as typed (Tiptap's `white-space: pre-wrap`), and the space is saved and exported, so every such paragraph is visibly shifted. Ruling: a tab (or ptab) with no text before it in the paragraph imports as nothing, as before; an interior tab stays one space. Do it after `walkInline(p, 1, inlines)` (`:709`) or by marking tab spaces in parseRun; a typed leading space in a w:t must survive, so do not simply trim. Test both shapes: `<w:r><w:tab/></w:r><w:r><w:t>Once</w:t></w:r>` and Word's usual `<w:r><w:tab/><w:t>Once</w:t></w:r>`, plus a heading and a list item starting with a tab; the TOC test must still give "Introduction 1".
Notes (not blocking): trailing tabs leave a trailing space and runs of tabs give several spaces (accepted; collapsing them is optional); noteInlineText (`:68`) ignores w:tab, so a tab inside a footnote still joins words; no unit test pins that tracked deletions stay out (probes confirm; a pin would be cheap).
Owed to docs/limitations.md (coordinator): Word import: endnotes are not imported; content controls still showing Word's prompt are skipped; tabs become a space; a picture inside a link imports without the link.
Plan differences: none noted; none found.

## Repair 2 (Opus), 2026-12-02

Agent agent-8048. The one required change: a leading tab no longer imports as a space.
- src/import/docxImport.ts: parseRun still makes each w:tab / w:ptab a " " text node but records it in a `tabGaps` WeakSet (declared beside the other import state). In parseParagraph, right after `walkInline(p, 1, inlines)`, leading nodes that are tab gaps are shifted off. It runs on the paragraph's collected inlines, so it holds for a tab in its own run, a tab sharing a run with text, and a tab inside a hyperlink/control; typed spaces in w:t are never in the set, so they survive. Interior and trailing tabs stay one space each (as accepted). A paragraph of only tabs becomes an empty paragraph. Headings, list items, cell paragraphs and caption paragraphs all go through parseParagraph.
- Footnotes: noteInlineText (docxImport.ts about line 68) reads only w:t and ignores tabs entirely, so a footnote never gains a leading space; left as is (a tab inside a footnote still joins the words either side, as the re-review noted).
- Tests (src/import/richImport.test.ts, describe "DOCX leading tabs (MY50b repair 2)", 10 cases): separate leading tab run; tab + text in one run; several leading tabs plus a ptab; heading starting with a tab; list item starting with a tab; leading tab inside a control inside a hyperlink; typed leading space kept (" Spaced"); interior tab is one space ("left right"); Word's TOC entry shape reads exactly "Introduction 1"; tracked deletions (w:del inline with w:delText, and w:del around a body paragraph) import nothing ("kept too", "last").

Fail-first (before the fix, `npx vitest run src/import/richImport.test.ts -t "leading tabs"`):
  Tests  6 failed | 4 passed | 107 skipped (117)
  e.g. "a list item that starts with a tab": expected [ ' Item' ] to deeply equal [ 'Item' ]; "... (control in a hyperlink)": expected [ ' Linked' ] to deeply equal [ 'Linked' ]
  The 4 that passed are the pins (typed space, interior tab, TOC, deletions).

Checks after the fix:
- `npx vitest run src/import`: Test Files 4 passed (4), Tests 157 passed (157).
- Fuzz `npx vitest run -c node_modules/.cache/T401-rereview2/vitest.config.ts`: 30 passed; out.txt "FUZZ done flattened 0 lost 0", "BODY SDT in 3 out 3", "CFUZZ done 400 lost 0" ("INLINE SDT in 3 out 1" is the probe's joined-text counter, as before).
- Slot: tests/import.spec.ts tests/rich-import.spec.ts tests/import-cancel.spec.ts: 15 passed (20.7s); "slot 2 released (T476 MY50b) status=0". Log node_modules/.cache/personal-word-beta/T476-repair2-slot.log, output node_modules/.cache/personal-word-beta/T476-repair2-out.
- `npx tsc -b`: no output, exit 0.
Plan differences: none.

## Opus re-review 2, 2026-12-02: APPROVED

Probes: node_modules/.cache/T476-rereview2/ (tabs.test.ts -> tabs.txt; the previous re-review's mine/review/fn/wide probes re-run as old-*.test.ts -> old-*.txt; slot.log).
1. The required change is done (docxImport.ts: tabGaps WeakSet at :465, filled at :528, leading gaps shifted off at :715 right after walkInline). Leading tab as its own run, tab+text in one run, two tabs + ptab, inside a hyperlink, a content control and a w:ins at the paragraph start, after a tracked deletion, in a heading, a list item and both cells of a table: all import with no leading space. Bold/italic on the text after a dropped tab is kept. A paragraph of only tabs imports as an empty paragraph (no lone space, no crash, validateProject ok). A leading tab before an image or a footnote reference is dropped; the image and the reference stay.
2. Tab then a typed space (" Spaced" in the same run or the next run) keeps the typed space. Ruling: right; the space is the writer's own text, and the WeakSet only ever holds nodes parseRun made from w:tab/w:ptab, so a typed space or an interior tab can never be dropped; the check runs before any later merge/split, so identity is not at risk.
3. Interior tab stays one space ("left right"); trailing tab stays a space (accepted earlier); Word's TOC entry still reads "Introduction 1".
4. Nothing else changed: re-running all of the previous re-review's probes gives output identical to its logs except the one intended "leading tab" line (leading " " gone); review/fn/wide differ only in timings.
Checks: `npx vitest run src/import` 157 passed; fuzz (vitest -c node_modules/.cache/T401-rereview2/vitest.config.ts) 30 passed, "FUZZ done flattened 0 lost 0", "BODY SDT in 3 out 3", "CFUZZ done 400 lost 0"; slot run import/rich-import/import-cancel 15 passed, "slot 1 released (T476 re-review 2) status=0"; `npx tsc -b` exit 0, no output. New tests: the 6 behaviour tests assert exact text and fail on the old output (old probe shows " Once upon a time"), 4 are pins.
Note (not blocking): a tab right after a line break (w:br) inside a paragraph still imports as a space, since it is not before any text in the paragraph. Optional follow-up.
