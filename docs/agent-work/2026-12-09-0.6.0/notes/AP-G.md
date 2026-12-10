# AP-G notes (wk-AP-G, T573) -- CLAIMED

## What changed
- New `src/export/chicagoUnchanged.test.ts` and its snapshot `src/export/__snapshots__/chicagoUnchanged.test.ts.snap` (210 KB, 1,582 lines). No other file touched.
- Recorded from untouched export code at commit ee7ff8a (`git status --short src/export src/research` showed only untracked `src/research/apa/` before I started).
- Four projects, three snapshots each (12 tests): (a) `createExportFixture()` as is; (b) chicago + page numbers n-of-total + toc + "Title page" first section; (c) = b with `notes: "end"`; (d) built in the test file: chicago, bibliography on, one source of each of the 11 kinds, plus a book with publisher and no year, a 7-author journal, a no-author website; each source cited twice (full then short note), one footnote with locator "42", one free-text footnote with no source.
- Per project: `documentBlocks` as JSON; every text part of the Word zip except `docProps/*` (and binary parts); PDF SHA-256 under fake `Date` (2026-01-01).
- Determinism: `newProject`/`entry` use random UUIDs and real dates, so the test sets project id, entry ids, and dates to fixed values before exporting. PDF: two exports are hashed; if they differ the hash strips CreationDate/ModDate/ID (the two must then match). Test timeout 120 s for the Word and PDF tests (a loaded machine took over 5 s).

## Determinism check
Snapshot file sha1 `cd7d1cb6a88b58f8f07e008541f925b5817101c7` after the first write and after two further full runs (all 12 pass, none written). No machine paths or timestamps in it (grep for `Users`, `/tmp`, ISO dates: none). The two PDF exports were byte-identical under fake Date, so the strip fallback was not needed (Stop-and-ask not triggered).

## Fail-first
Scratch edit (reverted by hand): footnote locator "42" -> "43" in `steady()`. Result: `Snapshots 12 failed, Tests 12 failed (12)`, i.e. all four projects, all three snapshots each, e.g. `- "text": "... Jane Smith, A Book of Examples (Example Press, 2026), 42."` expected vs 43 received. After revert the snapshot file sha1 is unchanged.

## Checks
- `npm test -- src/export/chicagoUnchanged.test.ts`: 12 passed, three runs in a row, second and third wrote nothing.
- `git status --short src/export/__snapshots__`: only `?? chicagoUnchanged.test.ts.snap`.
- `npx tsc -b`: 0 errors mention chicagoUnchanged. It does report errors in `src/editor/pageSpacers.ts` (Boundary has no `nested`/`row`), a file I do not hold; another task's work in progress.

## Mac-only check
None: Word zip text and PDF bytes come from the same code in Node; whether Word/Preview render them correctly is not tested here.

## Difference between card and code
None. Card says PDF hash may need stripping; it did not.

## Document lines
None.

## Repair (opus-repair-b1, after rev-b-b1's rejection of 2026-12-10T07:56)
Rejection listed four points; each was repaired and nothing else changed.

### What changed
- `src/export/chicagoUnchanged.test.ts`, project (d) only:
  1. `p.research` now sets `autoShortNotes: true`, so every repeat cite of a source is a short note (`resolveNoteForms` in `src/research/noteForms.ts`). Before, `fn-*-2` were copies of the full note.
  2. `kindFields` for chapter, thesis, newspaper, interview and media now carry the fields their builders in `src/research/citations.ts` need (`chapterCitationParts`, `qualifiedSourceCitation`), values copied (not imported) from `src/research/citationFixtures.test.ts`: structured `creators` (one author; chapter adds an editor, interview an interviewer), `authors: []`, `shortTitle`, `container`, `publisher`, dates, `url` and the `cslData` the gates check. Report, conference and other have no builder and stay placeholders.
- Snapshot re-recorded once with `-u` (this task only). Only the three (d) entries changed; the nine a/b/c entries are byte-identical to the first recording (compared entry by entry with a copy of the old file).
- Old snap sha256 `94adf1510f5bb9792af6548529c2b309afbfa70b8a2a545a840c47946fbf4be5`; new snap sha256 `472b5ff512a9398544e1d2733b0faac0c7a72cb09eeec61558c62d3e63011bf5`.

### What (d) now records (documentBlocks)
- Every `fn-*-2` is short, e.g. `Family1, Title of the book 1.`, `Chen, “Mapping Estuaries.”`, `Ortiz, “Listening.”`, `Rao, “Ferry Line.”`, `Bell, interview.`, `Mercer, “Tidal Futures.”`, `One et al., “Seven Authors Wrote This.”`; `fn-locator` is `Family1, Title of the book 1, 42.`
- Real full notes for all eight builder kinds, e.g. `Mina Chen, “Mapping Estuaries,” in Coastal Methods, ed. Ravi Patel (Harbor Press, 2024).`, `Rafael Ortiz, “Listening to Cities: Harbor Cases” (PhD diss., Lakeside University, 2024), ProQuest (9876543).`, `Maya Rao, “A New Ferry Line,” Harbor Daily, May 6, 2025, https://example.org/ferry-line.`, `Nora Bell, “Listening to the Harbor,” interview by Eli Park, Civic Hour, Public Radio, May 6, 2025, audio, 37:58, https://example.org/audio.`, `Ilan Mercer, “Tidal Futures,” TED Talk, Boston, MA, April 2025, 9 min., 15 sec., https://example.org/talk.`
- Real bibliography entries for all eight (e.g. `Chen, Mina. “Mapping Estuaries.” In Coastal Methods, edited by Ravi Patel. Harbor Press, 2024.`, `Bell, Nora. “Listening to the Harbor.” Interview by Eli Park. Civic Hour, Public Radio, May 6, 2025. Audio, 37:58. https://example.org/audio.`). Report, conference, other: `[Manual ... required: ...]` as intended.

### Fail-first, code side
`team.py owner src/research/citations.ts` -> unowned; registered it on T573 for the temporary edit. Changed `a[0] + " et al."` to `a[0] + " et alii"` in `authors()` (line 30), ran the test (log `node_modules/.cache/personal-word-beta/v6/AP-G-logs/failfirst-code.log`):
```
 FAIL  ... > d: every source kind, cited twice: documentBlocks
+    "text": "Ann One et alii, “Seven Authors Wrote This,” Journal of Crowds 3 (2023).",
 FAIL  ... > d: every source kind, cited twice: Word parts
 FAIL  ... > d: every source kind, cited twice: PDF hash
  Snapshots  3 failed
      Tests  3 failed | 9 passed (12)
```
(Only (d) has more than two authors, so a-c rightly stay green.) Edited back by hand; `git diff --quiet -- src/research/citations.ts` -> exit 0. Snapshot sha256 unchanged afterwards.

### Fail-first, locator 42 -> 43 (re-run on the new snapshot)
Temporary line in `steady()` turning every footnote locator "42" into "43" (covers a-d), then removed by hand (file compared identical with the repaired copy):
```
 FAIL a: documentBlocks / Word parts / PDF hash
 FAIL b: documentBlocks / Word parts / PDF hash
 FAIL c: documentBlocks / Word parts / PDF hash
 FAIL d: documentBlocks / Word parts / PDF hash
  Snapshots  12 failed
      Tests  12 failed (12)
```

### Checks
- `npm test -- src/export/chicagoUnchanged.test.ts`, five runs without `-u` after the re-record (3 in a row, then 2 more after the fail-first edits were undone): 12 passed each time, nothing written, snap sha256 `472b5ff5...` every time.
- `git status --short src/export/__snapshots__`: only `?? src/export/__snapshots__/chicagoUnchanged.test.ts.snap`. `git status --short src/research/citations.ts`: clean.
- `npx tsc -b`: 0 errors.
- No machine paths or ISO timestamps in the snapshot (grep count 0).
