# CI-3d -- endnoteImport's "flood of '< '" scaling case measures with room (T791, fu3-d)

Status: CLAIMED (checked here on the Intel Mac, Node 25.5.0, with the machine overloaded by other agents; not yet seen on GitHub's arm64 runner).
Only `src/research/endnoteImport.test.ts` changed. No product file, no helper change (`git diff --stat -- src/` lists that one file).

## 1. Is the work linear? Yes, but it measures about twice linear (card says "noise"; code and data say otherwise)
Read from the code, for `"<xml><record><title>" + "< " x N + "</title></record></xml>"`:
- `scanXml` (`src/research/xmlScan.ts`): each stray "< " costs one `indexOf("<", i)`, three `startsWith`/char tests and `i = lt + 1`; no rescan, no backtrack. The run of text goes to `handler.text` once, at `</title>`.
- `xmlUnescape` returns the string untouched (no "&"). `clean()` is one `replace(/\s+/g, " ")` plus `trim()`: linear. `JSON.stringify`, `JSON.parse`, `parseCslJson` (`trim`, one warning string that copies the title) and `reviewSourceImport` with no existing sources: linear.
Conclusion: no product fault; no product file changed.

Difference from the card (Decision 9): the card reads the 5.3-7.9 against limit 8 as a cheap case measured with too little room. The probe says the growth is systematic: stage times for `"< "` (one probe run, Mac under heavy load; `v6/CI-3d-logs/probe.out`):

| input | scan | clean (`\s+` replace) | whole parse |
|---|---|---|---|
| 256 KB | 16-52 ms | 49-66 ms | 49-104 ms |
| 1 MB | 73-118 ms | 130-278 ms | 212-382 ms |
| 4 MB | 291-401 ms | 1,483-2,017 ms | 1,205-2,515 ms |

`scan` is about linear (best runs 15.8 -> 291 ms, 18x for 16x). `clean` is not: 49 -> 1,483 ms is 30x for 16x (11x for the last 4x). The `"<"` flood has no whitespace and `clean` takes 0.3 -> 14 ms, so the excess is the `/\s+/g` replace making 2 million matches at 4 MB (allocation and garbage collection cost more per match than at 256 KB, a constant factor, not an algorithm that grows with the square). So the case measures about 2.0-2.4 times its factor, here and (old span) on the runner. A wider factor alone leaves little room (limit factor^1.5 against a measured 2.3 x factor), so the new test also passes an explicit `maxRatio`. Told to the coordinator (msg #3430).

## 2. What changed (only `src/research/endnoteImport.test.ts`, the "flood of '< '" case)
- Span: `{ n: 256 KB, factor: 16, maxRatio: 100 }`. The big input is 4,194,304 + 43 characters, under the 5 MB (5,242,880) cap. `maxRatio` 100 is halfway on a log scale between what linear measures here (up to 46.8 at 16x) and quadratic (256).
- A local `parseWhole` replaces the error-swallowing `parse` for this case: it lets errors through (the size-cap error included) and requires exactly one source whose title is at least `text.length - 44` characters, so a refused, skipped or truncated input cannot pass as "fast".
- The other five hostile cases and the helper are untouched. Their old-span ratios in the card's file (`CI2-logs/helper-users-ratios.txt`) are 3.4-4.8 for the other endnote cases against limit 8 (the `"<"` flood 3.4-4.8). In this task's runs the `"<"` flood at the old span measured 2.2-3.0 (idle rows) and 2.2-2.8 (loaded rows), at most 0.38 of the limit, so it was left alone.

## 3. Fail-first
### a. Doctored quadratic copy of the import path (temporary `vi.mock("./xmlScan")` wrapping the real `scanXml`: every 20th "<" runs `text.indexOf("\u0000", at)`, which scans the rest of the text; result summed into a variable that is checked, because the first try with the result unused was optimised away and did nothing; removed by hand afterwards)
```
× flood of '< ' inside a title 59904ms
Error: Time grows 167.5x when input grows 16x (48.1 ms at 262144, 8055.2 ms at 4194304); limit 100x, linear is about 16x
```
Tuning on the way (`-t "flood of '< '"` each time): first try (result unused) passed at 5 s (dead code removed by V8); a two-character needle at every 600th "<" hit the 30 s backstop (`size 4194304 warm-up took 75442 ms`); every 4000th with that needle also hit it (39 s); every 40th with the one-character needle passed (30 s, ratio under 100); every 20th failed on the ratio, as wanted.
### b. Input over the cap (temporary `n: 400 * 1024`, big = 6.4 MB; edited back)
```
× flood of '< ' inside a title 626ms
Error: This EndNote XML file is larger than 5 MB. Split it into smaller files.
```
### c. Input the parser cannot read (temporary `<titl>` for `<title>`; edited back)
```
× flood of '< ' inside a title 30ms
Error: the parser kept 0 of 262186 characters
```
After each revert: `grep -c "DOCTORED\|TMP\|sink" src/research/endnoteImport.test.ts` = 0; `git diff --stat -- src/` lists only `src/research/endnoteImport.test.ts`; the file equals the saved candidate (`diff` empty).

## 4. Ratio spread: the "flood of '< '" case, one number per fresh `npx vitest run src/research/endnoteImport.test.ts` process
Method: a temporary block in my own test file (removed; copy kept at `v6/CI-3d-logs/test-with-spread-harness.ts`) ran the real `expectLinear` with `maxRatio: 0.0001` so that it always throws, and read the ratio from its message. Same helper, same machine, so the rows compare. "Loaded" = 8 busy shell loops beside it (started and killed by the script; `ps` shows none left). The Mac was never idle: other agents kept the one-minute load average at 20-400 for the "idle" rows and 70-430 for the "loaded" ones (it rose to about 950 later in the task).

| Span | Limit | Rows | Runs | min | median | max | runs over the limit | max / limit |
|---|---|---|---|---|---|---|---|---|
| old (1 MB, 4x) idle | 8 | `"< "` | 15 | 6.3 | 8.0 | 12.7 | 8 of 15 | 1.59 |
| old (1 MB, 4x) loaded | 8 | `"< "` | 15 | 5.2 | 8.7 | 16.8 | 11 of 15 | 2.10 |
| new (256 KB, 16x) idle | 100 (64 shown for comparison) | `"< "` | 22 | 27.0 | 32.8 | 46.8 | 0 of 22 | 0.47 (0.73 of 64) |
| new (256 KB, 16x) loaded | 100 | `"< "` | 15 | 25.8 | 30.7 | 41.1 | 0 of 15 | 0.41 (0.64 of 64) |
| old idle / loaded | 8 | `"<"` (not changed) | 15 / 15 | 2.2 / 2.2 | 2.5 / 2.4 | 3.0 / 2.8 | 0 / 0 | 0.38 / 0.35 |

So the old span would have failed in 19 of 30 runs on this machine under load; the new one never came near its limit. A real quadratic gave 167.5 against 100.
Logs: `v6/CI-3d-logs/{old,new}-{idle,load}.log` (load per run) and `.log.r` (ratios). The first plan was 25 runs per row; it was cut to 15 for the last three rows because each run took 20-40 s under the overload (`new idle` had 22 by then).

## 5. Checks
Log dir `node_modules/.cache/personal-word-beta/v6/CI-3d-logs/`.
- TSC: `npx tsc -b` exit 0 (`tsc.log`).
- Every user of the helper (found with `grep -rl expectLinear src tests`: `endnoteImport`, `pageCopy`, `pdfDetails`, `xmlScan`, `src/test/expectLinear.test.ts`): `npx vitest run <those five files>`, 5 repeats.
  - Batch 1 (`repeats.log`), load average 137-925: repeats 1 and 5: 5 files / 55 tests passed. Repeats 2, 3 and 4 failed only on the 30 s wall-time backstop, under load averages of 281, 516 and 680: repeat 2: my case (`size 4194304 run took 31861 ms`) and the helper's own wide-span case (`size 16384 run took 35246 ms`); repeat 3: the same two (37580 ms, 34882 ms); repeat 4: the helper's case only (`warm-up took 46278 ms`). The work itself takes a fraction of a second; the backstop counts wall time and the process was starved. These are the "fails only when the Mac is busy" class, not a ratio failure; the helper's case is not mine.
  - Batch 2 (`repeats2.log`), load average 900-950: see section 7.
- GUARDS: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/layoutPrimitives.test.ts src/fileSize.test.ts`: first run, load about 900: `testEvidence` timed out at its 5 s limit (it scans the whole tests folder); re-run: 5 files, 38 tests passed (`guards2.log`).
- The Chicago snapshot test was not touched or run with `-u`.

## 6. Mac-only check
None: a unit test only. The real proof is the next GitHub unit job on arm64 (Node 22): the "flood of '< '" case passes, and the other helper users still pass.

## 7. Batch 2 of the helper-users repeats (`repeats2.log`, load average 900-950, the worst of the task)
Repeats 2, 4 and 5: 5 files / 55 tests passed. Repeats 1 and 3: 54 of 55 passed; the one failure is `src/test/expectLinear.test.ts`'s wide-span quadratic case hitting the 30 s wall backstop (`size 16384 warm-up took 31226 ms`, `run took 34293 ms`), the same failure as in batch 1. `endnoteImport.test.ts` (my case) passed in all 5 repeats of batch 2, and the other three users never failed in either batch. Across both batches: my case failed 2 of 10 runs, both on the wall backstop at load 280-520 and none on a ratio; the helper's own case failed 5 of 10, all on the backstop at load 280-950. So "5 of 5 clean" was not reached on this overloaded Mac, for a case in a file I do not hold (CI-2b's helper test, `n: 2048, factor: 8`, whose wall-time backstop is the weak point under starvation); it should be re-run when the load average is under about 50, and the sweep (CI-3r) may want to look at it. The big input of my case is the same 4 MB as before this task, so the backstop risk of the endnote case is not new.

## Document lines
None.
