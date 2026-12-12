# CI-1 -- GitHub's checks can pass (T783, worker fu-ci1, Opus)

Status: CLAIMED (nothing here has run on GitHub; nobody may push or start a workflow from here).
Logs: `node_modules/.cache/personal-word-beta/v6/CI-1-logs/`. Scratch (clone, scripts, list files): `node_modules/.cache/personal-word-beta/v6/CI-1-scratch/`.

## What changed and why it should now pass

| File | Change | Why |
|---|---|---|
| `.github/workflows/ci.yml` | One `frontend` job became `unit` (npm ci, build, `npm test`, once) plus `browser`, a matrix of 5 parts (`--shard=N/5 --workers=1`), `fail-fast: false`, 50-minute limit each, one failure artifact per part (`browser-test-failures-part-N`). `rust`: installs poppler, links `pdffonts` to `/usr/local/bin`, runs `cargo test ... -- --test-threads=1`, limit 30 -> 45 minutes. | The single browser job was cancelled at its 45-minute limit on every push since 2026-12-05 (6 runs). Pinned action SHAs, `permissions: contents: read`, the triggers and the concurrency group are unchanged. No new action. |
| `playwright.config.ts` | `retries: process.env.CI ? 2 : 0` (with a comment). | Every GitHub browser run since 2026-11-06 had 1 to 3 failures that move from run to run (below). GitHub sets `CI`; locally it is unset, so nothing changes here. A test that passes on a retry is reported "flaky", not hidden; a test that fails 3 times out of 3 still turns the run red. |
| `.github/workflows/release.yml` | Both inline `safe()` copies now match `credential(s)`, `secret(s)`, `token(s)` as whole words (`re.split(r'[\W_]+', part)`, as FP18 did in `scripts/verify-release.py`); `private-key`/`private_key` stay substring matches; `import re` added to both blocks. Nothing else. | The old substring match refused `src/designTokens.test.ts`, so "Capture exact source manifest" would have stopped every release run. |

Not changed: `scripts/verify-release.py`, `scripts/test_verify_release.py` (the workflow's own path passes, below), no test file, no product code. No test gated under `CI` (reasons under "Gates").

## GitHub history (read only: `gh run list`, `gh run view --json`, `--log`, `--log-failed`)

- `gh` signed in as the repo owner; repo `ECMSiegel/Writing-Software` is **public** (macOS runner minutes free; at most 5 macOS jobs at once on a free account: from memory of GitHub's limits, not checked here -- inferred).
- Last 20 `ci.yml` runs: 6 cancelled (2026-12-05 to 12-10, 45m23s to 50m31s), 13 failed (browser tests), 1 success (42173300401, 2026-11-06, 505 browser tests in 27.2 min).
- **Rust job passed on macos-15 in every run**: run 48442898028 (commit ee7ff8a, before Typst): cold compile `Finished ... in 1m 11s`, 253 `Compiling` lines, 154 tests, whole step 76 s.
- **Browser job, run 48442898028** (workers 1): `Running 1510 tests using 1 worker`; at the cancel it had reached test 1091 (`pages-gap.spec.ts` fuzz seed 4101, 1.7 min for that one test) after 43 min.
- Failures that are not time-outs (the "flaky" list):

| Test | Runs where it failed | Runs where it passed |
|---|---|---|
| `hs11-font-focus.spec.ts:81` (selection empty after pointer click) | 45321404647, 45730567243, 47507972247, 47576118134, 48442898028 | 47989119927, 48472555981 |
| `fb-folders.spec.ts:141` | 48442898028, 48472555981 | -- |
| `fp-export-popover.spec.ts:88` | 47989119927, 48472555981 | 48442898028 (same commit as 48472555981) |
| `my-toolbar.spec.ts:8` | 47989119927, 48472555981 | 48442898028 |
| `fp-quiet-scroll.spec.ts:159` | 48442898028 | 48472555981 |
| `scrollspy.spec.ts:493` (k) | 45321404647, 45730567243 | later runs did not reach it |

  All pass locally at the Wave 3 gate. These are the reason for `retries: 2` under CI; they are the top of the "first run" list.
- The keystroke budgets of `performance.spec.ts` passed on the runner in 42173300401 (7.6 s, 9.1 s, 10.3 s per test). The 0.6.0 budget tests (`rp-lists` (h), `rp-tables` (i), `rp-footnotes` (b)) have never run on GitHub.

## Numbers and arithmetic

**Runner speed against this Mac.** 921 tests passed both in GitHub run 48442898028 (1 worker, idle runner) and in the local Wave 3 gate (`GATE-3-logs/e2e-final.log`, 3 workers, load 5 to 17). Sum of their per-test times: local 55.8 min, runner 41.4 min, ratio **0.74** (script `CI-1-scratch/ratio.py`). The whole local suite sums to 130.4 min of per-test time (1830 tests); 130.4 x 0.74 = **~96.5 min** of test time on one runner worker. That is why one job cannot fit.

**Parts.** Playwright 1.64.1 shards by count of non-skipped tests, whole files in file-name order (`filterForShard` in `node_modules/playwright/lib/runner/index.js`), not by time. Exact part contents from `npx playwright test --list --shard=i/N` (files `CI-1-scratch/list-*-of-*.txt`), each test's local time from the gate log, times 0.74 (`CI-1-scratch/shardsim.py`):

| N | per part (runner estimate, min) | slowest part |
|---|---|---|
| 4 | 24.6 / 19.1 / 22.5 / **30.4** | part 4 (`revisions` .. `zotero`: `rp-tables` 5.7 local min, `rp-keys`, `rp-lists`, `ruler`) |
| **5** | 21.2 / 14.7 / 14.4 / **25.0** / 21.2 | part 4 (`ob-outline` .. `rp-print`; `pages-gap.spec.ts` 5.6 local min is its slowest file) |
| 6 | 19.6 / 12.2 / 11.9 / 14.9 / **26.3** / 11.7 | part 5 (`rp-tables` with `rp-keys`, `rp-lists`, `ruler` in one part) |

5 parts it is (6 is worse because the `rp-*` and `ruler` files fall into one part). Part sizes under `CI=1`: 348 + 441 + 353 + 349 + 340 = 1831 tests = the full list (`CI-1-logs/shard-list-ci.log`). The internal `PWTEST_SHARD_WEIGHTS` was not used.

**Time limit per part:** slowest part 25.0 min + set-up (checkout 6 s, npm ci 7 s, build 31 s, Chromium 10 s in the old run; call it 2 min) = ~27 min; retries of flaky tests add a few minutes (each listed test takes 1 to 9 s; `pages-gap` fuzz cases 1.7 min). Limit **50 min**: headroom ~1.8x. Caveat: most `rp-*`, `pages-gap` cases and every 0.6.0 spec never ran on GitHub, so for them 0.74 is extrapolated.

**Jobs at once:** unit + 5 parts + rust = 7 macOS jobs; a free account runs 5 at once, so two wait a few minutes. `timeout-minutes` counts from the job's start, not its queueing. `release.yml` asks for any `ci.yml` run on the commit with `conclusion == "success"`: that is the run's overall conclusion, which is success only when every job and every matrix part succeeds, so the check still holds.

**Unit tests:** once, in `unit` (they passed on the runner in every run, 68 s in 48442898028; locally 258 s on the loaded Intel Mac). Limit 25 min.

**Rust:** coordinator's cold run here (`FU-logs/cargo-cold.log`, Intel i5, `--jobs 1`, empty debug cache): `Finished ... in 15m 26s`, 442 `Compiling` lines, 278 tests, `ELAPSED 1056s`. Local single-threaded test run at the Wave 3 gate: 419.74 s. On the runner before Typst: 253 crates in 71 s at its default 3 jobs. Estimate for the first run: compile a few minutes (442/253 crates, the Typst ones heavy) + tests one at a time ~4 to 7 min + poppler ~1 to 2 min = ~10 to 15 min. Limit **45 min** (3x). `--test-threads=1` matches Decision 10's CARGO: the 0.6.0 Typst tests (and the 60-second debug ceiling in `tests_speed`) have only been run one at a time.

**Does the Rust job need `dist/`?** No (inferred from runs before Typst): the job never ran `npm run build` and compiled and passed in every run; a debug build without the `custom-protocol` feature uses `devUrl`, not `frontendDist`. No `rust-toolchain*` file and no `rust-version` in `src-tauri/Cargo.toml` (edition 2021): the runner's stable Rust is used, as before.

**release.yml 60-minute limit:** each part is `npm ci` + a cold `tauri build --target ... --config tauri.release.conf.json` (release profile, no custom LTO). No cold release timing exists here (the gate's warm release build took 2m 18s). Cold debug on this Mac at one job was 15.5 min; a runner with 3 to 4 cores should build a cold release in roughly 10 to 25 min. Left at 60 (not proved).

## Gates (tests skipped or relaxed under CI)

**None added -- a decision for the reviewer to rule on** (the launch message expected gates). Reasons, test by test:
- `performance.spec.ts` keystroke budgets: passed on the runner (above).
- `rp-lists` (h), `rp-tables` (i), `rp-footnotes` (b): fail here only when the Mac is busy (3 workers, load 5 to 17); on the runner each part has one worker on an idle machine, and the runner ran the shared tests 26 percent faster. No evidence they fail there; retries cover noise. If the first run shows them failing 3 of 3, gate them then (item 4 below).
- Unit timing tests (`src/research/apa/timing.test.ts`, `quoteMatch`, `pdf/search`, `docxContentsNumbers`, `languageViews`): ceilings of 1 to 20 s; unit tests passed on the runner in every run.
- Rust `tests_speed`: debug ceiling 60 s; it runs alone (`--test-threads=1`).
A gate added with nothing to show it is needed would only hide a test, so the card's fail-first for gates has nothing to show. Workflow timing cannot be shown failing here either.

## Other checks of step 4

- **Intel-only npm packages:** none. `package-lock.json` has darwin-arm64 and darwin-x64 twins for `@esbuild/*`, `@napi-rs/canvas`, `@rollup/rollup`, `@tauri-apps/cli`. `@napi-rs/lzma-linux-x64-gnu` (an optional of `rollup`) is Linux-only and skipped on macOS, as in every past run.
- **Local paths / tools:** `src-tauri/src/typst_export/tests_fonts.rs:131` runs `/usr/local/bin/pdffonts` by that path (Intel Homebrew). Code says that; card says only "install poppler". The workflow links it (`sudo ln -sf "$(brew --prefix)/bin/pdffonts" /usr/local/bin/pdffonts`) instead of editing Rust nobody here may compile. Better later: that test should use `find_tool("pdffonts")` like every other poppler call (told to the coordinator). Other poppler calls go through `find_tool` (`/usr/local/bin`, `/opt/homebrew/bin`, then `PATH`).
- **Fonts:** the Typst engine reads `/System/Library/Fonts/Supplemental/{Times New Roman, Arial, Courier New}*.ttf`, `GeezaPro.ttc`, `ArialHB.ttc`: macOS system fonts, expected on the runner image (not proved).
- **Local `CI`:** unset in this shell; `scripts/test-slot.sh` does not set it.
- **Untracked test inputs:** `git status --short --ignored` over `src tests src-tauri/src scripts research` shows only other tasks' edits and `scripts/__pycache__/`: a clean clone lacks nothing a test needs.
- **Pixel and layout baselines:** only `tests/rp-units.spec.ts-snapshots/rp-units-boundaries-darwin.json` (per platform, recorded on Intel). The Chicago snapshot's PDF hash (`src/export/chicagoUnchanged.test.ts:209`) does not read system fonts: `defaultFontSource` (`src/export/fontSource.ts`) asks `systemFontFile` (`src/fonts/system.ts`), which returns `null` outside the native app (`if (!native()) return null`), so the unit test never embeds a font file from the Mac. It is closed and unchanged. `src/fonts/fontInfo.test.ts` reads `/System/Library/Fonts/Supplemental` and has passed on the runner since November.
- **Tests that read the edited files:** `src/productName.test.ts` scans `.github` for the old product name (still passes: GUARDS below ran after the edits); `tests/markdown-roundtrip.spec.ts` only mentions `playwright.config.ts` in a comment. No test reads the job names, `retries` or the `safe()` text.
- **Ignored files under `src-tauri`:** `src-tauri/gen/` (written by `tauri_build` at compile time; the runner compiled without it in every run) and two SQLite `-shm`/`-wal` side files of a fixture (made when a test opens it).
- **`pdffonts -v`** exits 0 here (`pdffonts version 26.04.0`), so the workflow's check line fails only if the link is wrong.

## The manifest finding (HANDOFF line 8)

In a clone (`git clone --no-hardlinks`, HEAD `adef424`) at `CI-1-scratch/clone`:
- **The workflow's own manifest passes.** `release.yml` block 1 (fixed), run as the workflow runs it (`mkdir -p candidate-evidence` first): 3222 paths, then `source_evidence(manifest, "0.6.0")` from `scripts/verify-release.py`:
  ```
  release.yml block 1 (fixed), run as the workflow runs it after mkdir -p candidate-evidence: wrote 3222 paths
  source_evidence PASSED 3222 adef4242cba9b1c7398d8770ea372f3f23ab6ca4
  ```
  (A plain `git ls-files` manifest without the `safe()` assertion also passes: `CI-1-logs/source-evidence-workflow-manifest.log`.)
- **The `package-source.py` manifest fails**, reproducing HANDOFF line 8. Its own `safe_member` and loop (without the archive and cargo steps):
  ```
  package-source.py-style manifest (its own safe_member and loop, without the archive/cargo steps): 3221 paths; filtered: ['src/designTokens.test.ts']
  source_evidence FAILED: CheckFailure source manifest paths do not exactly match the tracked source files
  ```
  Cause: `scripts/package-source.py` `safe_member` still matches `token` as a substring (`any(term in lower for term in ("credential", "private-key", "private_key", "secret", "token"))`). It does not stop the release job: a filtered path becomes a "distribution blocker" in its JSON and the script exits 0. Not my file (the card lists only `verify-release.py` and its test); left for the coordinator.
- `verify-release.py` itself was not changed: the workflow's path passes.

## The inline `safe()` finding (fail-first)

Script: both blocks' `denied` and `safe()` copied out of `release.yml` (`CI-1-scratch/inline_safe_*.py`), run over this tree's `git ls-files`.

Before (`CI-1-logs/inline-safe-before.log`):
```
block 1: 3222 tracked paths, 1 refused
  REFUSED src/designTokens.test.ts
block 2: 3222 tracked paths, 1 refused
  REFUSED src/designTokens.test.ts
```
After (`CI-1-logs/inline-safe-after.log`, same for block 2):
```
block 1: 3222 tracked paths, 0 refused []
    accepted src/designTokens.test.ts
    REFUSED  x/api_token.json
    REFUSED  secrets/a
    REFUSED  my-secret.txt
    REFUSED  a/credentials.json
    REFUSED  client_secret.txt
    REFUSED  id_rsa
    REFUSED  .env.local
    REFUSED  k/private-key.txt
    REFUSED  server.pem
    REFUSED  tokens/x
    REFUSED  node_modules/a.js
    accepted src/tokenizer.ts
```

## Acceptance check output

- **Both workflow files parse** (`ruby -ryaml`, `CI-1-logs/yaml-parse.log`):
  ```
  .github/workflows/ci.yml: parsed, jobs=unit,browser,rust, permissions={"contents"=>"read"}
  .github/workflows/release.yml: parsed, jobs=candidate, permissions={"contents"=>"read", "actions"=>"read"}
  ```
- **Retries only under CI** (`npx playwright test tests/layout.spec.ts --list --reporter=json`, `CI-1-logs/retries-check.log`):
  ```
  CI=unset -> retries [0] workers 3
  CI=1 -> retries [2] workers 3
  ```
  (`--workers=1` on the command line overrides the config's 3 in CI, as before.)
- **Parts** (`CI=1 npx playwright test --list --shard=i/5 --workers=1`): `Total: 348 tests in 53 files`, `441 in 52`, `353 in 44`, `349 in 37`, `340 in 42`; unsharded `Total: 1831 tests in 228 files`.
- **TSC:** `npx tsc -b` -> `TSC EXIT 0` (`CI-1-logs/tsc.log`).
- **GUARDS:** `Test Files 3 passed (3)`, `Tests 33 passed (33)` (`CI-1-logs/guards.log`).
- **`scripts/test_verify_release.py`** (`python3 -B`, unchanged script): `Ran 3 tests ... OK`.
- **PINNED:** `Test Files 1 passed (1)`, `Tests 12 passed (12)`; `git status --short src/export/__snapshots__` empty (`CI-1-logs/pinned.log`).
- Gated tests: none, so none to run with and without `CI`. No spec changed, so no E2E run on slot 2 (slot 2 was not used).

**Written dry run of each job against this tree:**
- `unit`: checkout, Node 22, `npm ci` (lock has arm64 twins), `npm run build` (TSC passes here), `npm test` (passed on the runner in every run; the 0.6.0 units passed at the Wave 3 gate apart from a known busy-Mac case).
- `browser` part N: same set-up, Chromium, `npm run test:e2e -- --workers=1 --shard=N/5` with `PLAYWRIGHT_PREVIEW=1`: the config starts `npm run preview -- --port 1420 --strictPort` on the built `dist/`; each part a fresh runner, so port 1420 is free. On failure, `test-results/` and `playwright-report/` upload under a name unique to the part.
- `rust`: checkout, `brew install poppler` (no auto-update), link `pdffonts`, print its version (fails the step early if the link is wrong), `cargo test --locked --manifest-path src-tauri/Cargo.toml -- --test-threads=1` (no `--offline`: the runner downloads crates, as it did before).
- `release.yml` (not run, never started): block 1 passes in a clone (above); block 2's `safe()` accepts all 3222 paths; `verify-release.py --source-manifest` passes its source part; `package-source.py` exits 0 with one more blocker listed.

## What only the first real GitHub run can prove (most likely failure first)

1. **The flaky browser tests** (`hs11-font-focus:81` above all: failed 5 of 7 runs; then `fb-folders:141`, `fp-export-popover:88`, `my-toolbar:8`, `fp-quiet-scroll:159`, `scrollspy:493` (k)). If one fails 3 of 3 even with retries, the run is red. The fix then is in the test, not here.
2. **0.6.0 unit tests that never ran on GitHub** (308 test files at the Wave 3 gate against 69 in the November green run), the Chicago snapshot test among them (its PDF hash uses no system font, checked above; its Word and model parts are text).
3. **0.6.0 browser specs that never ran on GitHub** (about 320 more tests than the last runner run: `ap-*`, `ch-*`, `pv-*`, `rp-*`, `ty-*`, `ed-*` files): any arm64/runner difference in them is unknown; `rp-units`' layout baseline `...-darwin.json` was recorded on Intel.
4. **The 0.6.0 keystroke budgets** (`rp-lists` (h), `rp-tables` (i), `rp-footnotes` (b)): expected to pass on an idle one-worker runner; if they fail 3 of 3, gate them under `CI` with the reason beside the gate.
5. **Part 4's time** (estimated 25 min of tests; its files are mostly never-measured `ob-*`, `pages-*`, `rp-*`): the 50-minute limit has ~1.8x room, but the ratio is extrapolated there.
6. **Rust job**: poppler installs and links as written; the Typst tests find the system fonts; the cold compile with Typst fits 45 minutes on 3 cores (estimate 10 to 15 minutes in all).
7. **Queueing**: 7 macOS jobs against the 5-at-once limit; expected to add minutes, not failures.
8. **release.yml** (only after a green `ci.yml` run, and only if the owner starts it): a cold release build fits 60 minutes on `macos-15-intel` and `macos-15`; `verify-release.py`'s notice and bundle checks on a real candidate (not reachable here).

## Left out on purpose (card defaults and other owners' files)

- `src-tauri/src/typst_export/tests_fonts.rs:131` should use `find_tool("pdffonts")` (test-only edit, but nobody here may compile Rust); the workflow link covers it for now.
- `scripts/package-source.py` `safe_member`: same substring problem as the inline checks; it causes the manifest mismatch in HANDOFF line 8 when its manifest is used. Not on this card's file list.
- No new action (no `Swatinem/rust-cache`), no `permissions` change, nothing new uploaded by the release workflow, no test deleted or gated.

## Mac-only check

None (this card changes no app behaviour).

## Document lines

- `docs/validation.md` (CI section, FIN-owned): "On GitHub the browser suite runs in five parts (`--shard=N/5`, one worker each) beside one unit job and one Rust job; under `CI` a failing browser test is retried twice and reported as flaky if it then passes. Locally nothing is retried."
