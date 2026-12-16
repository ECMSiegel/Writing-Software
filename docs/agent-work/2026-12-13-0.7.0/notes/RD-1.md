# RD-1 -- The two "Section headings" settings, and exports that follow the export one (T906, w1b-gemini-c)
State: HANDOFF (non-browser work complete; browser E2E + SHOTS outstanding because ports 1420/1421 cannot be bound in this sandbox).

## Architect rulings (steps 1 & 7)
1. **Empty contents list (Default 18):** Word leaves its contents title, field, and page break out when the list it would cache is empty (`contentsEntries`), matching both PDF engines; what counts as an entry stays each engine's own (Word: body headings, the bibliography's list title, `"Notes"`; Typst and Classic: body and endnote headings).
2. **Per-section endnote headings:** Stay when section headings are off (`sections` in `documentBlocks` keeps section titles for per-section endnotes). Markdown and plain text always keep the project title and a single flat `Notes` list where notes exist.

## What changed
- `src/research/types.ts`: added `sectionHeadings?: boolean` (`/** Section titles in exports; absent means on. */`) to `DocumentSettings` without adding it to `defaultDocumentSettings`.
- `src/research/documentSettingsDefaults.ts`: added `sectionHeadingsOn(settings?: Partial<DocumentSettings>): boolean`.
- `src/templates/templateFile.ts`: added `sectionHeadings: bool` to `DOC_KEYS`.
- `src/model.ts`: added `typeof d.sectionHeadings !== "boolean"` validation beside `toc`.
- `src/settings/defs/readSectionHeadings.ts`: created `readSectionHeadings` (`id: "read.sectionHeadings"`, app reach, default `true`, label `"Section headings"`, tab `"writing"`, group `"Reading"`, toggle).
- `src/settings/defs/exportSectionHeadings.ts`: created `exportSectionHeadings` (`id: "export.sectionHeadings"`, project reach, default `true`, label `"Section headings"`, tab `"writing"`, group `"This document"`, subgroup `"Contents"`, order `11`, toggle).
- `src/export/document/index.ts`: `documentBlocks` skips `titleBlock(e.title, 2)` when `!sectionHeadingsOn(project.documentSettings)`; `sections` array and title-page page break are unchanged.
- `src/export/textExport.ts`: `markdownText` and `plainText` omit the section-title line when `!sectionHeadingsOn(project.documentSettings)`.
- `src/export/docx/index.ts`: `exportDocx` computes `contentsEntries` once before `bodyChildren`, reuses it in `contentsField`, and gates both `bodyChildren`'s `contents && first` and `numberedContents`' `!contents` on `!!s.toc && contentsEntries.length > 0`. FX-9's footer lines are untouched. (Grepped `src/export/*.test.ts` and `src/export/docx/*.test.ts` for `toc: true`: no existing test expected a `TOC` field on an empty contents list.)
- `src/export/ExportMenu.tsx`: added the `"Section headings"` checkbox row after `"Include bibliography"`.
- `src/settings/store.test.ts` and `src/settings/tabs.test.ts`: no exact total-count assertions broke; both pass with the new settings registered.
- `src/export/sectionHeadings.test.ts`: created (2 tests).
- `src/export/docxContents.test.ts`: created (4 tests).
- `tests/fp-export-popover.spec.ts`: updated `"it holds the five controls, a rule, then the actions; no frame, no X, no removed controls"` to check `"Section headings"` (visible, checked by default, box before name, Tab reaches it, unticking it omits `"Section 1\n---------"` from the downloaded Plain text export).

## Fail-first
`npm test -- src/export/sectionHeadings.test.ts src/export/docxContents.test.ts` before steps 4-8:
- `src/export/sectionHeadings.test.ts`: `omits section titles from documentBlocks, Markdown, and plain text when sectionHeadings is false` FAILED (`expected true to be false`).
- `src/export/docxContents.test.ts`: `(i) omits contents title, field, and page break when nothing is listed` FAILED (`word/document.xml` still contained `TOCHeading`, `Contents`, `TOC`, and extra page break).

## Checks
- `TSC` (`npx tsc -b`): exit 0, no errors.
- `UNIT` (`npm test -- src/export src/settings src/templates src/model.test.ts`):
  - `src/export/sectionHeadings.test.ts`: 2 passed (2)
  - `src/export/docxContents.test.ts`: 4 passed (4)
  - 59/65 files passed (1 skipped) in the full parallel run; 5 heavy PDF files (`document.test.ts`, `multiparagraphNote.test.ts`, `myFormat.test.ts`, `pdf-fonts.test.ts`, `pdf/toc.test.ts`) timed out under 65-file parallel contention and were re-run directly:
    - `document.test.ts` (44/44), `multiparagraphNote.test.ts`, `pdf/toc.test.ts` (3/3) passed;
    - `npm test -- --no-file-parallelism src/export/myFormat.test.ts src/export/pdf-fonts.test.ts`: `Test Files  2 passed (2) / Tests  14 passed (14)`.
- `PINNED` (`npm test -- src/export/chicagoUnchanged.test.ts src/export/defaults.test.ts`): `Test Files  2 passed (2) / Tests  14 passed (14)` (0 snapshot diffs).
- `GUARDS` (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): `Test Files  3 passed (3) / Tests  33 passed (33)`.
- Test-file `tsc` on `tests/fp-export-popover.spec.ts`: exit 0, no output.

## Document lines
- `docs/user-guide.md` (Export): the Export popover includes a "Section headings" checkbox (checked by default) that turns section titles on or off in exports without changing Read.
- `docs/design-system.md` (Export popover (FP34)): five controls at the top (Font size, Line spacing, First-line indent, Include bibliography, Section headings), a rule, then the export actions.
- `docs/limitations.md`: "With Section headings off, an export's contents lists only the headings left. When nothing is left, no engine prints a contents page. The engines count different things as an entry: Word lists the bibliography and Notes headings (Notes whenever notes are endnotes), both PDF engines list endnote headings but not the bibliography, so a project with only a bibliography, or with endnotes and no note, can have a contents page in Word and none in the PDFs. Pages are not promised to match between the editor, Word and PDF."

## For the coordinator
browser steps outstanding: `E2E(tests/fp-export-popover.spec.ts)` and `SHOTS` at `2560 x 1415`, `1240 x 840`, and `862 x 682` (cannot open ports 1420/1421 in this sandbox).

## Takeover continuation (agent-c321, 2026-12-15)

- Reviewed the complete implementation and recorded verification from the prior worker. The required non-browser work is complete; no additional product edits or test reruns were needed.
- Browser E2E and screenshot inspection remain for a browser-capable seat. This seat previously hit port 1421 `EPERM`; per owner direction, do not retry. Use the exact E2E command in the coordinator's test slot and inspect the Export popover at all three required sizes before review.

## Progress (w1d-sonnet-b, take-over, 2026-12-15)
Re-checked the earlier work against the files (registered paths all hold the changes described above), re-ran the checks, ran the browser part, and added a SHOTS test.

### Re-run checks
- UNIT `npm test -- src/export src/settings src/templates src/model.test.ts`: `Test Files  64 passed | 1 skipped (65)`, `Tests  767 passed | 1 skipped (768)` (the one skipped file is the baseline's).
- PINNED `npm test -- src/export/chicagoUnchanged.test.ts src/export/defaults.test.ts`: `Test Files  2 passed (2)  Tests  14 passed (14)`; `git status --short src/export/__snapshots__` shows ` M chicagoUnchanged.test.ts.snap`, which is FX-9's change (this card changes no pinned entry).
- GUARDS: `Test Files  3 passed (3)  Tests  33 passed (33)`. RATCHET `npm test -- src/fileSize.test.ts`: `Tests  2 passed (2)`.
- TSC `npx tsc -b --pretty false`: no output (clean at the time of the run).
- Test TSC (Decision 35 command) on `tests/fp-export-popover.spec.ts`: exit 0, no output.

### Fail-first, browser (log `node_modules/.cache/personal-word-beta/v7/RD-1-logs/failfirst.log`)
With the "Section headings" row and its import taken out of `ExportMenu.tsx` for the run (put back by the script, checked by `grep`), `tests/fp-export-popover.spec.ts --grep "five controls"`: `1 failed`, `Locator: getByRole('menu', { name: 'Export' }).getByRole('checkbox', { name: 'Section headings' })  Expected: visible ... Error: element(s) not found`. The unit fail-first of the first pass is above.

### E2E (final files, slot run, log `RD-1-logs/e2e.log`)
`tests/fp-export-popover.spec.ts`: `17 passed`, `1 failed`, none skipped. Passed: "it holds the five controls, a rule, then the actions; no frame, no X, no removed controls" (new: row visible, ticked by default, box before name, Tab reaches it, unticking it leaves "Section 1\n---------" out of the downloaded Plain text), "SHOTS: Export popover with the Section headings row" (new), and the older cases. Failed: "Settings typeface rows show their whole value at 900": `waiting for getByRole('button', { name: 'Settings', exact: true }).first()` for 90 s (`tests/helpers/settings.ts`), the sidebar being tucked at 900 wide since WS-1's `useWorkspaceFit` landed at 04:23 (the same case passes at 1280). It does not touch the Export popover or the new row; it is WS-1/WS-17's repoint (Decision 7), not changed here.

### Pictures (`node_modules/.cache/personal-word-beta/v7/RD-1/fp-export-popover-SHOTS-Ex-e1490-th-the-Section-headings-row/rd1-{rest,focus}-{light,dark}-{2560x1415,1240x840,862x682}.png`)
Question: "Which row turns section titles off in exports, and is it ticked?" What I saw (focus, light, 2560 x 1415, and focus, dark, 862 x 682): the popover lists Font size, Line spacing, First-line indent (unticked), Include bibliography (ticked), "Section headings" (ticked, with the keyboard focus ring on its box and its name in the heavier hover/focus weight), then PDF engine, a rule and the export actions; nothing is cut at 862 wide. Rest pictures and 1240 x 840 were taken the same way and not all opened.

### Mac-only check
In the built app: open Export, untick "Section headings", export Word and a PDF, and check the section titles are gone while the document title and notes remain; reopen the project and check the box is still unticked; check Settings > Writing shows "Section headings" under Reading and under This document > Contents.

## Repair (w1d-opus-d, after w1d-rev-d's rejection at 11:55 UTC)
Product code unchanged (the review found it right). Only `tests/fp-export-popover.spec.ts` changes (the earlier text kept at `<scratchpad>/fp-export-popover.spec.ts.before-rd1`).

### Progress
1. Item 1, the Reach check that could not fail: "Section 1\n---------" is never in a new project (its first section is "Opening"). Now a helper `plainTextExport` chooses Export > Plain text and reads the download. In "it holds the five controls, ...": with the box ticked the text contains `Export contents\n===============` (project title, 15 and 15) and `Opening\n-------` (7 and 7); after unticking, the next download still contains the project title and does **not** contain `Opening\n-------`.
2. Item 2: SHOTS loop now `[[2560, 1415], [1240, 840], [862, 682], [850, 600]]`, light and dark, rest and focus.
3. Item 3, new case "Settings > Writing has Section headings under Reading and under This document > Contents, and each keeps its own value" (1280 x 800): Settings > Writing; the `read.sectionHeadings` row inside the section headed "Reading" (h2) and the `export.sectionHeadings` row inside This document's "Contents" block (level 3 heading), both ticked; untick the Contents one, close Settings, the Export popover's "Section headings" box is unticked; reopen Settings, untick the Reading one, close and reopen: Reading still unticked, Contents still unticked.
4. Spec type check (Decision 35 command) on `tests/fp-export-popover.spec.ts`: no output, exit 0.
5. One slot run queued (07:01 EST, `<scratchpad>/rd1/run.sh`): fail-first of the "five controls" case on a copy whose `textExport.ts` plain-text gate reads `const showHeadings = true || sectionHeadingsOn(...)` (the only line changed, `diff` shows line 360), then `tests/fp-export-popover.spec.ts` on the real tree. Logs `v7/RD-1-logs/r-ff.log`, `r-e2e.log`.

### Fail-first (item 1; slot 2, 07:24 EST; copy with the plain-text gate bypassed; `RD-1-logs/r-ff.log`, build `build-exit=0 (try 1)`)
```
  ✘  1 tests/fp-export-popover.spec.ts:54:1 › it holds the five controls, a rule, then the actions; no frame, no X, no removed controls (2.1s)
    Error: Section headings off: no section-title line
    expect(received).not.toContain(expected) // indexOf
    Expected substring: not "Opening
    -------"
    Received string:        "Export contents
    ===============
    Opening
    -------
    "
    > 104 |   expect(withoutTitles, "Section headings off: no section-title line").not.toContain("Opening\n-------");
  1 failed
```
The ticked download's checks (lines 97 and 98) pass on that copy, so the case fails exactly at the "off" check. The real `textExport.ts` was never touched.

### E2E (same slot run, real tree; `RD-1-logs/r-e2e.log`): `tests/fp-export-popover.spec.ts`
```
  1 failed
  18 passed (2.2m)
```
None skipped (BASELINE skips none in this file). Passed, among them: "it holds the five controls, a rule, then the actions; no frame, no X, no removed controls" (item 1's Reach), "SHOTS: Export popover with the Section headings row" (item 2, now with 850 x 600), and the new case (item 3) "Settings > Writing has Section headings under Reading and under This document > Contents, and each keeps its own value". The one failure is the one the review already named as not this card's: "Settings typeface rows show their whole value at 900" (`- waiting for getByRole('button', { name: 'Settings', exact: true }).first()`, 90 s; the sidebar is tucked at 900 since WS-1; WS-17, T940); its 1280 twin passes.

### Picture for item 2 (`node_modules/.cache/personal-word-beta/v7/RD-1/fp-export-popover-SHOTS-Ex-e1490-th-the-Section-headings-row/rd1-focus-dark-850x600.png`, looked at)
Which row turns section titles off in exports, and is it ticked? "Section headings", ticked, with the keyboard focus ring on its box and its name in the focus weight, between "Include bibliography" and "PDF engine". The row is whole and nothing is cut: the popover (one row taller than before) runs from under the Export button to just above the window's bottom bar, its last row "Complete project (.json)" whole, inside the 850 x 600 window. (The sidebar is tucked at this size, as WS-1 decided.)

### Checks (this repair)
- Spec type check (Decision 35 command) on `tests/fp-export-popover.spec.ts`: no output, exit 0.
- TSC `npx tsc -b --pretty false`: no output, exit 0 (07:13). Product files unchanged by this repair, so UNIT/PINNED stand as w1d-sonnet-b recorded them (re-run by the reviewer at 11:55 UTC).

### Progress (end)
All three review items answered; sent to review. CLAIMED, Chromium only.
