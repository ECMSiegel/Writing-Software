# CI-2b -- The pdfDetails linear-scaling test measures robustly (T786, fu2-b)

Status: CLAIMED (checked here on the Intel Mac, Node 25.5.0; not yet seen on GitHub's arm64 runner, Node 22.23.5).

## 1. Is the work linear? Yes (read from the code)
The timed call is `pdfDetails(saved)` -> no `Worker` in Node, so `readPdfDetails` inline (`src/research/pdfDetails.ts`):
- `PDFDocument.load`: parses the saved file, which is only a few KB at either size (the packet is a repeated pattern, Flate-compressed), so roughly constant.
- `metadataPacket` (`src/research/pdfDetails.worker.ts`): `decodePDFRawStream` -> pdf-lib `FlateStream`. Its `ensureBuffer` (`node_modules/pdf-lib/cjs/core/streams/DecodeStream.js`) doubles the buffer, so copies total at most 2x the output; `readBlock` writes each output byte once. The loop takes 64 KB `getBytes` chunks (each copied once), joins them once, one `TextDecoder.decode`. Linear.
- `xmpTags` -> `scanXml` (`src/research/xmlScan.ts`): one forward pass; `indexOf("<")`, a cached `nextGt`, and for each tag an `indexOf("<", lt + 1)` that stops at the next tag. Per field: one array push, one `join` of its own pieces, `found` list grows by `push` (amortised). Linear.
- `metadataText` join (one string of the packet's size) and the DOI regex (no nested quantifier; one pass). Linear.
Conclusion: no product fault; no product file changed.

## 2. Why the runner saw 9.0x (inferred, not reproduced: different CPU and Node)
The old helper timed with `process.cpuUsage()`, which counts every thread of the process: V8's background compiler threads and garbage-collector helper threads as well as the test. The base was tiny (5.8 ms on the runner).
Evidence here (one probe, old helper, same test, `node_modules/.cache/personal-word-beta/v6/CI-2b-logs/probe.log`): three timed runs on the SAME 256 KB input took 52.7, 46.1 and 24.6 ms of process CPU while their wall time stayed at 24.3, 19.4 and 23.5 ms. So 0-30 ms of CPU per call came from other threads, not from the work. The runner's excess was 51.6 - 4 x 5.8 = 28.4 ms, the same size. Fastest-of-three did not remove it there, so on the runner it recurred on every big run (likely the compiler optimising the longer loops of the 1 MB run); more runs alone would not help. A `--trace-gc` probe here (`CI-2b-logs/probe.log.gc`) showed only scavenges of a few ms main-thread time each and no mark-compact (major GC) during the test, so the extra CPU is more likely compiler/GC-helper threads than one big GC pause. 28 ms on a 5.8 ms base is a 5x error; the old 4x span with limit 8 tolerated only 2x.

## 3. What changed
- `src/test/expectLinear.ts`:
  - Each run is measured as the smaller of process CPU time and wall time. Both are upper bounds of the work done on the test's own thread (CPU can't be inflated by other programs; wall can't be inflated by this process's helper threads), so the smaller is still an upper bound: it never under-counts the big run, which is what would let a quadratic through.
  - New option `factor` (default 4): the big input is `factor * n`. The default limit is now `factor ** 1.5`, the midpoint between linear (`factor`) and quadratic (`factor^2`) on a log scale: 8 for the default 4 (unchanged for every other user), 64 for 16.
  - Error text names the factor ("Time grows 109.7x when input grows 16x ... limit 64x, linear is about 16x").
- `src/research/pdfDetails.test.ts`: both scaling tests (the failing "same field repeated" and the "hostile '<dc:title '" one, which here reached 6.60 and 7.29 against the old limit of 8) use `XMP_SPAN = { n: 120 KB, factor: 16 }`: 120 KB -> 1,920 KB, under the 2 MB metadata limit (16 x 128 KB = exactly 2 MB passes only because the cap check is `>`, so I stepped off it). Every timed run asserts the packet was really read: same-field returns `{ title: "x" }`; the hostile packet gets a trailing ` 10.1234/read` and must return `{ doi: "10.1234/read" }` (the scan still stops at the first unclosed tag and the DOI regex still runs over the whole packet, so the stressed path is the same). An over-limit packet returns `{}` and fails.
- `src/test/expectLinear.test.ts`: new case "with a wider span, passes a linear function and fails a quadratic one at the span's own limit": a linear function passes at `factor: 16`, and the quadratic at `{ n: 2048, factor: 8 }` must fail with "grows 8x ... limit 22.6" (the derived limit 8 ** 1.5). n = 2048 is the base the existing quadratic case already uses, which cleared the helper's 1 ms fast-function cut-off on the runner; factor 8 keeps the big run at 268 M steps (factor 16 at 2048 would be 1 G steps, near the 30 s backstop on this Mac).
- Headroom (runner numbers plugged in): same-field at 120 KB on the runner is about 2.7 ms; linear big about 43 ms. An additive 28 ms excess gives 26x, two of them 37x; a proportional 2.25x excess (what 9.0/4 implies) gives 36x; all under 64. The limit now has a 4x margin on each side (was 2x). Sensitivity to a real quadratic is unchanged: the old test flagged a quadratic term once it was half the linear term at 256 KB; the new one flags it once it is a quarter of the linear term at 120 KB, which is the same quadratic.
- Not changed: the hostile test on the runner may have a base under 1 ms (it is about 1.9 ms here), in which case the helper's existing fast-function path applies (big run must stay under 200 ms) -- as before.

## 4. Fail-first
### a. Doctored quadratic pdfDetails path (temporary `vi.mock("./xmlScan")` in pdfDetails.test.ts: every second tag opened rescans the whole packet with `text.indexOf("\u0000")`; removed by hand afterwards)
```
 FAIL  src/research/pdfDetails.test.ts > PDF details in a worker > scales linearly on an XMP packet of the same field repeated
Error: Time grows 109.7x when input grows 16x (25.4 ms at 122880, 2786.8 ms at 1966080); limit 64x, linear is about 16x
      Tests  1 failed | 11 skipped (12)
```
(First tries: a rescan on every 16th tag gave 26.8x and passed -- its quadratic part at 120 KB was ~1 ms against ~17 ms of linear work, below what the new measure can see by the arithmetic in section 3 (the old measure was not run on it); a rescan on every tag tripped the 30 s backstop on this overloaded Mac. Every second tag fails on the ratio, as wanted.)
### b. Packet over the 2 MB limit (temporary `n: 140 * 1024`, big = 2,240 KB; edited back by hand)
```
     × scales linearly on a hostile XMP packet of '<dc:title ' 657ms
     × scales linearly on an XMP packet of the same field repeated 565ms
AssertionError: expected {} to deeply equal { doi: '10.1234/read' }
AssertionError: expected {} to deeply equal { title: 'x' }
      Tests  2 failed | 10 skipped (12)
```
### c. New helper test with `factor` ignored (temporary `const factor = 4;`, edited back; log `CI-2b-logs/helper-final.log`)
```
 × src/test/expectLinear.test.ts > expectLinear > with a wider span, passes a linear function and fails a quadratic one at the span's own limit 3251ms
AssertionError: expected [Function] to throw error matching /grows .* when input grows 8x .*limit…/i but got 'Time grows 16.4x when input grows 4x …'
      Tests  1 failed | 6 passed (7)
```
After each revert: `grep DOCTORED` finds nothing; `git diff --stat -- src/research/pdfDetails.worker.ts src/research/xmlScan.ts` is empty (no product file touched).

## 5. Ratio spread (30 fresh `npx vitest run src/research/pdfDetails.test.ts` per row; whole file, as CI runs it)
Measured with temporary logging lines in the helper (removed afterwards). "Load" = 8 busy shell loops beside it (8 logical cores), started by the script and killed by their own pids afterwards (confirmed gone). The Mac was never idle: other agents' work kept the load average at 5-25 for the old rows and 37-275 for the new rows.

| Measure | Test | Expected linear | Limit | min | median | max | max / limit |
|---|---|---|---|---|---|---|---|
| old (CPU, 4x) idle | hostile | ~4 | 8 | 1.35 | 2.87 | 6.60 | 0.83 |
| old (CPU, 4x) idle | same field | ~4 | 8 | 1.48 | 2.47 | 4.36 | 0.55 |
| old (CPU, 4x) load | hostile | ~4 | 8 | 0.90 | 3.00 | 7.29 | 0.91 |
| old (CPU, 4x) load | same field | ~4 | 8 | 1.09 | 2.33 | 4.33 | 0.54 |
| new (min CPU/wall, 16x) idle | hostile | ~16 | 64 | 4.94 | 8.36 | 13.29 | 0.21 |
| new (min CPU/wall, 16x) idle | same field | ~16 | 64 | 6.00 | 10.19 | 14.91 | 0.23 |
| new (min CPU/wall, 16x) load | hostile | ~16 | 64 | 2.09 | 7.56 | 18.82 | 0.29 |
| new (min CPU/wall, 16x) load | same field | ~16 | 64 | 4.71 | 9.90 | 17.01 | 0.27 |

All 120 processes passed. Ratios below "linear" come from fixed per-call work (PDF load). The doctored quadratic reached 109.7x (1.7x over the limit).
Logs: `node_modules/.cache/personal-word-beta/v6/CI-2b-logs/{old,new}-{idle,load}.log`.

## 6. Checks
Run on the final files, temporary lines removed (`grep -c "TEMPORARY\|TMPLOG" src/test/expectLinear.ts` = 0). Log: `node_modules/.cache/personal-word-beta/v6/CI-2b-logs/repeats.log`. The Mac's load average was 70-200 throughout (other agents).
- TSC: `npx tsc -b` exit 0.
- Every user of the helper, 5 repeats, one process each: `npx vitest run src/research/pdfDetails.test.ts src/research/xmlScan.test.ts src/research/endnoteImport.test.ts src/research/pageCopy.test.ts src/test/expectLinear.test.ts` -> 5 of 5 "Test Files 5 passed (5), Tests 55 passed (55)".
- pdfDetails.test.ts alone with the new measure: 60 of 60 processes passed (section 5; those runs had the temporary logging lines in the helper, otherwise the final code).
- After the helper case moved to `{ n: 2048, factor: 8 }`: `npx vitest run src/test/expectLinear.test.ts` 3 of 3 passed, 7 tests each (helper-final.log); the 5 repeats above ran with the earlier `{ n: 1536, factor: 16 }` case, and the helper itself did not change after them.
- GUARDS: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> 3 files, 33 tests passed.
- BUDGET and RATCHET (they do not cover these files; run anyway): `npm test -- src/layoutPrimitives.test.ts src/fileSize.test.ts` -> 2 files, 5 tests passed, no number changed.
- Cost: the new helper case took 9.7-12.1 s here (Intel, load average ~20; the old quadratic case took 8.9 s at load ~150). On the runner, where the whole helper file took 1.9 s, per-case time is unknown; a few seconds is expected (inferred). The pdfDetails scaling tests now time a 1,920 KB packet instead of 1 MB.

## Mac-only check
None: unit tests only. The real proof is the next GitHub unit job on arm64 (Node 22): the two pdfDetails scaling tests pass, and the helper's users pass.

## Document lines
None.
