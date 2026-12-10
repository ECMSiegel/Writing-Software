# ED-1 -- Measure the library search time and record it (T609, wk-ED-1)

## Verdict (one line)
**ED-7: RUN** (DO NOT RUN is not supported by the numbers). Slowest of the card's five runs was 3.12 s; the card's rule is "slowest 1.0 s or more -> RUN". The verdict DEPENDS ON LOAD: on a quiet run the search takes 0.50-0.71 s, but 11 of 30 runs on this busy Mac took 1.0 s or more, and one took 3.12 s (over the 3 s limit, the test failed).

## What changed
`src-tauri/src/search.rs`, timing test only (`searches_fifty_hundred_thousand_word_projects_within_the_time_limit`): the `eprintln!` now also prints `project_words` (the real word count). `project_words` was already computed outside the `debug_assert!`, so no other change. The limit stays 3 s (step 5 does not apply: ED-7 is not "NOT NEEDED"). Doc comment above the test: unchanged, the count is inside 99,000 to 101,000.

Printed word count: **100,011 words a project** (inside 99,000 to 101,000; the generator was not touched).

## Machine
`sysctl -n hw.ncpu` = 8. Many other agents were running (tsc, vitest, Playwright, cargo): load average at my runs was 5 to 17 (it was 173 in the first minute, while the release build compiled; the release build took 49 min 59 s because of that load).

## Measurements
Command (card's release timing run; `--nocapture` added so the line shows): `scripts/test-slot.sh --slot1 "ED-1" -- cargo test --release --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 search -- --ignored --test-threads=1 --nocapture`

Batch A: cargo, back to back, one after another (uptime = load average 1/5/15 min at the start of the run):
| run | time | load at start |
|---|---|---|
| 0 (compile run; counted) | 547 ms | 173.90 74.07 32.44 (compiling) |
| 1 | 708 ms | 16.15 17.30 16.99 |
| 2 | 559 ms | 5.08 11.66 14.69 |
| 3 | **3.123 s -- FAILED the 3 s limit** | 4.91 11.51 14.62 |
| 4 | 1.315 s | 5.24 11.47 14.59 |
| 5 | 1.481 s | 5.38 11.40 14.54 |

The card's "five runs" = runs 1 to 5: 0.708, 0.559, 3.123, 1.315, 1.481 s. Slowest 3.123 s; slowest / fastest = 5.6, which is more than the factor of three of "Stop and ask if". Default if unanswered applies: **ED-7: RUN, limit left at 3 s**.

Batch B: the same compiled test program run directly (`target/release/deps/folio_lib-*`), 10 times, 3 s apart, inside slot 1, with `/usr/bin/time -p`:
504, 533, 633, 503, 595, 525, 507, 512, 588, 509 ms (load average 7.7 to 12.7). Process CPU (user + sys) about 1.25 s each time, wall about 1.4 to 1.7 s including building the 50 projects.

Batch C: cargo again, 8 runs back to back (load 6 to 9):
1398, 565, 1315, 1264, 1138, 1019, 727, 1042 ms.

Summary of all 30 runs: fastest 0.50 s, median about 0.7 s, 11 runs at 1.0 s or more, slowest 3.12 s, one failure of the 3 s limit.

## How to read it
- With the machine fairly quiet the search finishes in about 0.5 to 0.6 s, under the 1 s promise.
- Runs that came right after another run (batch A and C) and runs during a busy machine were often 1.0 to 1.5 s, and one hit 3.1 s. The spread is load (other agents, and probably the disk still flushing the 50 temporary projects the previous run just deleted); the card cannot separate the two. A real person's Mac may be busy too, so the plan's rule (1.0 s or more -> RUN) is met.
- Whether ED-7 should run is therefore the coordinator's call: the card's rule says RUN; if the coordinator wants the quiet-machine number to decide, the answer would be NOT NEEDED. Nothing else was changed.

## Fail-first
n/a: a measurement. Step 5 (limit change) was not done, so no 0.001 s limit run was needed.

## Acceptance check
- Release timing run printed `50 projects x 100,000 words: <time>` every time (above); 29 of 30 passed, run A3 failed the 3 s limit.
- CARGO (full debug suite, baseline 152 passed, 0 failed, 2 ignored): see "Cargo result" below.

## Cargo result
`cargo test --locked --offline ... --jobs 1 -- --test-threads=1` (slot 1, debug): `test result: ok. 152 passed; 0 failed; 2 ignored` -- equals the baseline.

## Mac-only check
The timing is a Rust test on this Mac, not the app window. Hand test: with the app open and about 50 large projects, press the library search shortcut, type a phrase that occurs in one entry per project, and note how long the results take. Not done here (no app run allowed).

## Document lines
None (ED-7 and the FIN cards decide what `docs/limitations.md` says about search speed).

## Coordinator's re-timing on a quiet Mac, and the ruling (2026-12-10, 07:31 to 07:40 EST)
The card's own rule is "run them only while no other test slot or build is running", and its stop rule fired (the five times differed by a factor of 5.6), so the call came to the coordinator. Between two batches no agent was running, so the coordinator ran the card's command again, holding slot 1 (logs: coordinator scratchpad `ed1/time.log`, `ed1/time2.log`; the second with `--nocapture` so the test's own time prints).

| run (in a row) | the test's own time | load average at the start |
|---|---|---|
| 1 | 500 ms | 1.57 4.06 5.94 |
| 2 | 495 ms | 1.52 4.01 5.91 |
| 3 | 487 ms | 1.52 4.01 5.91 |
| 4 | 488 ms | 1.48 3.96 5.88 |
| 5 | 486 ms | 1.48 3.96 5.88 |

All passed; 100,011 words a project; slowest 0.50 s; slowest / fastest = 1.03. (Ten more runs just before, without `--nocapture`, took 1.32 to 1.72 s for the whole test program, which includes making the 50 projects; the same figure as the worker's batch B.)

**Ruling (card rule, step 4, on the quiet measurement): ED-7: NOT NEEDED.** The slowest of five is under 1.0 s. The worker's "ED-7: RUN" above came from runs on a Mac with a dozen agents working and is replaced by this line.

**Step 5 (lower the test's limit from 3 s to 1 s) is NOT done, on purpose.** On a busy Mac 11 of the worker's 30 runs took 1.0 s or more, so a 1 s limit would fail whenever the test is run beside other work. The limit stays 3 s and `src-tauri/src/search.rs` is as the worker left it. Left for the Wave 1 coordinator or the owner: whether to tighten the limit to 1 s with a "quiet Mac only" note. What the documents may say meanwhile: about half a second for 50 projects of 100,000 words on this Mac when it is not busy (CLAIMED; a Rust test, not the app window).
