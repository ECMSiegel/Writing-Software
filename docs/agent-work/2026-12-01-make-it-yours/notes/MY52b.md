# MY52b (T473) -- Long footnotes: two guards in expandLines

Worker: agent-43ce (Haiku 5.5). Follow-up from the Opus review of MY52 (T403), section "Opus review, 2026-12-02" in MY52.md.

## What changed

File: `src/export/pdf/notes.ts`, function `expandLines` only.

1. Piece 1 is sized with the other notes on the same line taken into account. `others` = the other unseen notes on the line that fit whole on a page; `taken` = notes already kept whole on this line plus `others`; piece 1 gets `(height - line.height - noteHeight(taken) - (taken.length ? 4 : 20)) / 12` lines. With no other notes this is the same number as before, so notes that split alone are unchanged.
2. Guard: when piece 1 would hold fewer than two lines, the note is left whole (`ids.push(n); continue;`), never a one-line orphan.

Test file: `src/export/pdf/notes.split.test.ts`, two new tests added before the "settles" test:
- "lays out a line citing a short note and a 900-word note, with both texts once and in order"
- "leaves a note whole when its first piece would hold fewer than two lines"

No other file changed. geometry.ts, index.ts untouched.

## Fail first (before the fix)

Command: `npx vitest run src/export/pdf/notes.split.test.ts`

```
 ❯ src/export/pdf/notes.split.test.ts (10 tests | 2 failed) 240ms
   × lays out a line citing a short note and a 900-word note, with both texts once and in order 6ms
   × leaves a note whole when its first piece would hold fewer than two lines 197ms

 FAIL ... lays out a line citing a short note and a 900-word note ...
Error: A footnote is too long to fit on one PDF page. Export DOCX for flowing footnotes.
 ❯ paginate src/export/pdf/geometry.ts:48:13

 FAIL ... leaves a note whole when its first piece would hold fewer than two lines
AssertionError: expected [ { …(3) }, …(2) ] to have a length of 1 but got 3

 Tests  2 failed | 8 passed (10)
```

## Passing after the fix

Command: `npx vitest run src/export/pdf/notes.split.test.ts`

```
 Test Files  1 passed (1)
      Tests  10 passed (10)
```

## Checks

- `npx tsc -b`: one error reported, `src/components/ProjectLibrary.tsx(1021,19): error TS2554: Expected 2 arguments, but got 1.` Outside this task's paths (another task's file). None in notes.ts or the split test.
- `npx vitest run src/export/pdf/notes.split.test.ts`: 10 of 10 passed.
- `npx vitest run src/export` (full, three runs): the machine was under heavy load (load average about 850, other agents' runs), and tests failed with "Test timed out in 5000ms / 20000ms / 30000ms". The failing set changed between runs (3 to 10 tests). The five files that failed in the first run (`document.test.ts`, `multiparagraphNote.test.ts`, `pageFooterExport.test.ts`, `pdf-fonts.test.ts`, `pdf/toc.test.ts`) were rerun alone: 5 of 5 files, 74 of 74 tests passed. So no assertion failed; the failures were timeouts.
- Clean full-suite run with no competing load was not possible in this session. Please re-run `npx vitest run src/export` when the machine is quiet; expected: 27 files, 303 tests, all passing.
- No snapshot was written or changed by this task (no `-u` flag used; no snapshot paths in the change set).
- No browser run (not needed for this task).

## Plan differences

None. Known limit, not fixed here: two notes that are each close to a page on one line still cannot both be split on that line's page (the second note's first piece would be under two lines, so it stays whole and paginate raises the "too long" error as before). Not worse than today.

## Registered paths

- src/export/pdf/notes.ts: uncommitted edits
- src/export/pdf/notes.split.test.ts: uncommitted edits
- docs/agent-work/2026-12-01-make-it-yours/notes/MY52b.md: uncommitted edits

## Opus review, 2026-12-02 -- REJECTED (one small required change)

Read `git diff 61b1c1f -- src/export/pdf/notes.ts` and the split test. T403 is uncommitted too, so the diff cannot separate the two tasks; "no change outside expandLines" is inferred from MY52.md's description of T403's version, not proven. geometry.ts and index.ts are not in this task's change.

Checked: the piece-1 formula is right (noteHeight of taken + piece = noteHeight(taken) + 12*first + 4, or 12*first + 20 when nothing else is on the page); the `first < 2` guard is correct and its test fails without it (608 and 620 pt lines give first = 1 and 0); notes that fit are untouched (the same test as before). `npx vitest run src/export`: 27 files, 303 tests, all passed in one run (no timeouts). `npx tsc -b`: exit 0.

Required change:
1. src/export/pdf/notes.ts:107-110: a note already kept whole on this line is counted twice, once in `ids` and again in `others` (the filter does not drop ids already in `ids`). So the fix depends on order: a 330-word note then a 900-word note on one line still throws "too long" (first = 1), while the 900-word note then the 330-word note lays out on 2 pages (checked with a scratch script against the real paginate). Add `&& !ids.includes(m)` to the `others` filter, and add a test to notes.split.test.ts: a line citing a 330-word note then a 900-word note lays out with both texts once and in order (fails before the fix).

Notes (not required): the `first < 2` check runs before the last-piece borrow, so a 3-line note on a line almost a page tall (first = 2) splits as [2, 1] and the borrow turns it into [1, 2], a one-line first piece; very narrow (the guard could move after the borrow). The known limit in the notes (two near-page notes on one line) is accepted.

## Repair 1, 2026-12-02 (agent-1963, Haiku 5.5)

Fix for the Opus rejection above (item 1): `others` in `expandLines` counted a note already kept whole on this line twice.

Change: `src/export/pdf/notes.ts`, the `others` filter now also has `!ids.includes(m)`. Nothing else in the file changed.

Test added: `src/export/pdf/notes.split.test.ts`, "lays out a line citing a 330-word note then a 900-word note, with both texts once and in order" (exact text check), plus the reverse order case "lays out a line citing a 900-word note then a 330-word note, with both texts once" (counts the w-tokens: 1230 total, w899 once).

Fail first, before the fix (`npx vitest run src/export/pdf/notes.split.test.ts`):
```
 ❯ src/export/pdf/notes.split.test.ts (12 tests | 2 failed) 76ms
   × lays out a line citing a 330-word note then a 900-word note, with both texts once and in order 6ms
   × lays out a line citing a 900-word note then a 330-word note, with both texts once 6ms
Error: A footnote is too long to fit on one PDF page. Export DOCX for flowing footnotes.
 ❯ paginate src/export/pdf/geometry.ts:48:13
```
The reverse-order case failed in that run only because my first draft of its assertion was wrong (a prefix match); I rewrote the assertion, it is not the fail-first evidence.

After the fix (`npx vitest run src/export/pdf/notes.split.test.ts`):
```
 Test Files  1 passed (1)
      Tests  12 passed (12)
```

Full folder (`npx vitest run src/export`, one run only): 27 files, 305 tests: 25 files passed, 2 files failed (2 tests failed, 303 passed).
- `src/export/pageLabel.test.ts:90` failed: expected `{footerText: "Hi", style: "n-of-total", frontMatterEnd: "s2"}`, received `{footerText: "", style: "n", frontMatterEnd: ""}`. Not in this task's paths. `src/export/pageLabel.ts` is also modified in git status by another task, so this is probably that work in progress. Not investigated.
- The second failing file was not identified from the output I saw (the grep to list it was denied by the auto-mode permission check, and I did not re-run the suite). Unknown.

Status: T473 cannot be called fully green by this run. The notes.ts fix itself is verified by its own split test file (12/12).

## Opus re-review, 2026-12-02 (agent-69d3) -- APPROVED

APPROVE (Opus re-review). src/export/pdf/notes.ts others filter now has !ids.includes(m) (line ~107); new tests in notes.split.test.ts: 330-word then 900-word note on one line (exact text, once, in order; fail-first recorded) and the reverse order (token count 1230, w899 once). npx vitest run src/export/pdf: 4 files, 25 passed. npx vitest run src/export: 27 files, 308 tests, all passed in one run (the earlier pageLabel.test.ts:90 failure, T402, is gone; no second failing file now). tsc -b clean. Open note from the first review (first<2 check before the last-piece borrow) stays a note only.
