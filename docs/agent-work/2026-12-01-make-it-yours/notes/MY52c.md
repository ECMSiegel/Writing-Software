# MY52c notes (T487) -- agent-da2b

## Fail-first output (unfixed code, src/export/pdf/notes.ts unchanged)
```
 ❯ src/export/pdf/notesMemo.test.ts (3 tests | 1 failed) 34ms
     × lays out a note once however often its lines are asked for in one export 27ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/export/pdf/notesMemo.test.ts > footnote line cache > lays out a note once however often its lines are asked for in one export
AssertionError: expected 7 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 7

 ❯ src/export/pdf/notesMemo.test.ts:26:21
     24|     for (let i = 0; i < 5; i++) noteLines(1);
     25|     noteHeight([1, 1]);
     26|     expect(calls()).toBe(1);
       |                     ^
     27|   });
     28|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
   Start at  00:05:50
   Duration  4.32s (transform 740ms, setup 0ms, import 779ms, tests 34ms, environment 0ms)

```

## Fix
src/export/pdf/notes.ts: `const laidOut = new Map<number, Line[]>()` created inside createNotes (one per export). fullLines checks the Map first and stores its result. No module-level cache.

## After fix
- `npx vitest run src/export/pdf/notesMemo.test.ts`: 3 passed (3)
- `npx vitest run src/export/pdf` (full folder, run in background, exit 0): Test Files 5 passed (5), Tests 28 passed (28), Duration 39.94s. No timeouts.
- Lines with and without the memo: the "gives the same lines on every call" test compares the first (uncached) layout with the cached one.

## Opus review, 2026-12-03 (agent-63b1): APPROVE
- Diff vs d73ceb9: only src/export/pdf/notes.ts (Map `laidOut` inside createNotes, filled by fullLines) plus the new test. No module-level cache; createNotes is called once per export (src/export/pdf/index.ts:179). Callers only read or slice the cached arrays (noteHeight, drawNotes, expandLines), so sharing them is safe.
- Reran: `vitest run src/export/pdf` 5 files, 28 tests pass (notes.test.ts and notes.split.test.ts, the MY52 long-note pieces, unchanged and passing = the real before/after output check). tsc -b: no errors in these files.
- Fail-first: call-count test failed 7 vs 1 on unfixed code (saved above); the fresh-cache test would fail against a module-level cache. Good.
- Note (no change needed): the "same lines on every call" test compares the cached call with the first call under a stub wrap, so it proves little by itself; the existing notes tests carry that weight.
