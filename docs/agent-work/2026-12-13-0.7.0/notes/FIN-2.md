# T1029 -- FIN-2: version 0.7.0 and the changelog (w3-haiku-a, Haiku 5.5)

Status: CLAIMED (documents and version numbers only; nothing run in the Mac app; no browser run; no sub-agents).

## What changed
- Version 0.6.0 -> 0.7.0, one line each, checked with `git diff` (no other line changed):
  - package.json (line 3)
  - package-lock.json (root line 3 and packages[""] line 9; the dependency at line 46 untouched)
  - src-tauri/tauri.conf.json (line 4)
  - src-tauri/Cargo.toml (line 3, package "folio")
  - src-tauri/Cargo.lock (line 1161, the entry for package "folio" only; "urlpattern" 0.6.0 untouched)
- docs/changelog.md: "## 0.7.0" above "## 0.6.0", with "### Highlights" (8 lines) and "### Everything in 0.7.0" (plan link, CLAIMED sentence, grouped lines). Facts taken from docs/user-guide.md "New in 0.7.0" and the two "Changelog highlights" lists in FIN-1 notes. No release or download claim.
- tests/my-updates.spec.ts: no change needed. It reads VERSION from package.json at run time and contains no literal "0.6.0".

## Step 2: the failing test
- The vitest tests that mention the changelog (src/updates/changelog.test.ts, src/updates/check.test.ts) do not compare the changelog with the app version. They parse fixtures. Run after the version bump and before the 0.7.0 entry was written: `npx vitest run src/updates/changelog.test.ts` -> 7 passed, 0 failed. Message: none (no failure).
- The test that does compare the version (tests/my-updates.spec.ts, "shows this version's bundled changelog once...") is a Playwright browser spec. Rules forbid browser tests, so it was not run and no failure was observed. Not verified.

## Check results
- `npx tsc -b`: exit 0.
- `npm test` (vitest run): 339 files passed, 2 skipped; 4502 tests passed, 3 expected fail, 3 skipped; 0 failed.
- `grep -c '"version": "0.7.0"' package.json src-tauri/tauri.conf.json`: 1 and 1.
- `git diff --check`: clean.
- Node 22 used via PATH. No npm install, npm ci or cargo run.

## Open
- The Playwright spec tests/my-updates.spec.ts has not been run against 0.7.0 (browser tests not allowed in this task).

## Changelog rewritten by the coordinator (2026-12-17)
The first entry listed features of 0.4.0 to 0.6.0 as new (Recently deleted, Dock icon, What's new, RIS import, readable web copies, columns and others). The entry now says only what docs/user-guide.md, "New in 0.7.0", says. Also removed there: "(the owner has not ruled on this)" in the Find line.
