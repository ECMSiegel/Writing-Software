# W0-W notes (T800, w0-sonnet-c)

## What changed
- `tests/browser-identity.spec.ts` (new, 1 test: "browser identity matches PW_BROWSER").
- `playwright.config.ts`: one property in `use`: `browserName: process.env.PW_BROWSER === "webkit" ? "webkit" : "chromium"` plus a one-line comment.
- `BASELINE.md`: new section "WebKit" only.
- Installed WebKit (`npx playwright install webkit`, log `node_modules/.cache/personal-word-beta/v7/W0-W-logs/install.log`): Playwright 1.64.1, WebKit 27.2 (playwright webkit v2370), 84.5 MiB, into ~/Library/Caches/ms-playwright/webkit-2370. `git status --short package.json package-lock.json` printed nothing.

## Step 1 outputs
`npx playwright --version` -> Version 1.64.1
`npx playwright install --dry-run webkit` -> WebKit 27.2 (playwright webkit v2370), install location /Users/ethansiegel/Library/Caches/ms-playwright/webkit-2370, download https://cdn.playwright.dev/dbazure/download/playwright/builds/webkit/2370/webkit-mac-15.zip (and FFmpeg v1013, already present).

## Fail-first
1. Before the config line, `PW_BROWSER=webkit` on browser-identity (`node_modules/.cache/personal-word-beta/v7/W0-W-logs/ff1.log`): FAILED: `Expected: "webkit"  Received: "chromium"` at browser-identity.spec.ts:6.
2. Config line added, WebKit not yet installed (`node_modules/.cache/personal-word-beta/v7/W0-W-logs/ff2.log`): FAILED: `browserType.launch: Executable doesn't exist at /Users/ethansiegel/Library/Caches/ms-playwright/webkit-2370/pw_run.sh`.

## Check output
1. TSC: `npx tsc -b` exit 0. Isolated tsc on tests/browser-identity.spec.ts: exit 0, no output.
2. E2E (`node_modules/.cache/personal-word-beta/v7/W0-W-logs/e2e.log`): `5 passed (8.4s)`, printed `browser: chromium`. Executed: browser identity (1), accessibility (4) = BASELINE's 4, 0 skipped.
3. SKIPPED (`node_modules/.cache/personal-word-beta/v7/W0-W-logs/skipped.log`): `1 skipped`, exit 0 (w07-baseline "the 72 before-pictures, the manifest and the counts").
4. WEBKIT (`node_modules/.cache/personal-word-beta/v7/W0-W-logs/webkit.log`): printed `browser: webkit`; `4 failed`, `24 passed (1.3m)`, 0 skipped; counts per file in BASELINE.md "WebKit" (identity 1, accessibility 4, editor-toolbar 17 = 14+3, pages 6 = 5+1, all equal to BASELINE's totals). Failures are findings: see BASELINE.md.
5. Diff-free: package.json / package-lock.json untouched.

## plancheck --checks W0-W (Decision 18), last lines
```
open cards (other tools may claim these): 24
  FX-10 FX-14 FX-16 FX-19 FX-22 KB-12 KB-20 LK-5 LK-6 MN-21 PD-6 PJ-7 PJ-10 RD-9 RS-11 SB-6 SB-7 SC-20 ST-9 TB-4 TB-5 WS-21 WS-9 WS-13
problems: 0
```
It printed the four commands (TSC, E2E, SKIPPED, WEBKIT) which I ran as above. New case titles: "browser identity matches PW_BROWSER" (new spec, 1 test).

## Specs found
none.

## Mac-only check
WebKit in Playwright is not the Mac app. Hand-test: open the built app, press Tab into the format bar and confirm Bold takes focus (the two WebKit toBeFocused failures), and confirm Tab indents a paragraph with the caret kept in the editor.

## Document lines
none (no user-visible change).
