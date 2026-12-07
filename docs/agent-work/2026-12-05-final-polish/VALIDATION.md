# Final polish -- final validation (FP43), 2026-12-07

Status: CLAIMED. Nothing in this round is VERIFIED until the owner works through `HANDTEST.md` in the rebuilt app.

## Gate (Decision 14), run on the Wave 4 tree (base b280302 plus Wave 4, not yet committed)
Script: `node_modules/.cache/personal-word-beta/fp/GATE4-run.sh`. Summary and logs are in the same folder (`GATE4-*`).

| Step | Result |
|---|---|
| `npx tsc -b` | exit 0 |
| `npm test` | 194 files, 2703 passed, 1 skipped |
| BUDGET (`src/layoutPrimitives.test.ts`) | 3 passed. Total 289 -> 272 across the round, and no file rose (Fable review) |
| GUARDS (`src/testEvidence.test.ts`, `src/nativeControls.test.ts`) | 2 passed |
| CARGO (`cargo test --locked --offline`) | 152 passed |
| Full browser suite, 3 workers | 1299 passed, 200 skipped (env-gated), 3 failed under load: `drop-target.spec.ts:123` (also flaky at gate 1), `performance.spec.ts:179`, `t10-dropdown-label.spec.ts:63`. Re-run alone with `--repeat-each=3`: all 9 runs of the three failed tests passed, and the rest of `t10-dropdown-label.spec.ts` ran with them (18 passed, 0 failed in all). Read as load flakes, not regressions; drop-target:123 also failed at every earlier gate |
| docs/ written by the run | none (the only new docs file, `GALLERY-COMPARE.md`, was written by the reviewer) |
| `@layer` under src | none |
| PARITY | re-recorded after Wave 4, then checked 48/48 against that record from the same run. This proves only that the record is stable, not that nothing changed since Wave 3: the old baseline is kept in `fp/parity-before-wave4/`, and the 4 states that differ from it show the new logo (FP40). 48 rather than 50 because FP37 removed the sidebar-cards state |

## README pictures (step 2)
- `tests/readme-gallery.spec.ts` brought up to date with these card changes:
  - FP30: Settings is a modal popover with six tabs, closed with the X; snapClean no longer presses Escape inside it;
  - FP37: no card view;
  - Writing and Appearance replace the Page and Sidebar tabs;
  - colour settings are chosen through their dropdown;
  - FP36: Recently deleted.
- `README_SHOTS=1`: 21 of 21 groups pass. Pictures re-made under `docs/evidence/readme/gallery/`.
- `INDEX.md` is fixed. The six pictures of removed screens were moved to `gallery/retired/`, not deleted.
- The six pictures in README.md itself (`docs/evidence/readme/*.png`, made by `tests/readme-shots.spec.ts`; handed to FP43 by notes/FP30.md) were re-made after the FP43 review.
  - The spec now waits for the Settings tabs and opens the Appearance tab, matching the README caption.
  - Its picture helper no longer presses Escape while Settings is open (Escape closes the popover).
  - `README_SHOTS=1`: 1 passed. customise-light.png and projects-light.png were looked at: they show the Settings popover and the Writing Software logo.

## Layout gallery (step 3)
- `GALLERY=1`, light and dark, made from the working tree and from a worktree at c952999 (Wave 0).
- The Opus comparison is in `GALLERY-COMPARE.md`:
  - 39 differences: 35 meant by a task and 4 already on the owner's look list;
  - 0 unexplained, 0 regressions.

## Name checks
- `src/productName.test.ts` now also scans `.github/*.yml` (board ruling "Final polish ruling: productName test scans .github").
- It also catches the joined forms `Personal-Word` and `PersonalWord`, matched case-sensitively so the saved `personalword` scheme is not caught (Fable ruling B).
- Fail-first: a temporary `.github/zz-failfirst.yml` failed the test once for each form (1 failed, 30 passed). Removed afterwards: 31 passed.

## Independent review
`REVIEW-FABLE.md`: READY FOR FP43. Its medium finding (Restore "asks") and four wording slips are fixed in `docs/user-guide.md`, `docs/changelog.md` and `HANDTEST.md` 2.21.

## Build (steps 4-5)
- `touch src-tauri/src/lib.rs && npm run tauri build`: exit 0. Log: `node_modules/.cache/personal-word-beta/fp/FP43-tauri-build.log`, read in full.
  - One Rust warning: `health_of` is never used (`src-tauri/src/health.rs:20`). It was already there at b280302; it is used only by tests.
  - The Vite chunk-size note is unchanged.
- App: `src-tauri/target/release/bundle/macos/Writing Software.app`, 16.5 MiB. Its Info.plist: CFBundleIdentifier `com.folio.writing`, CFBundleName `Writing Software`, version 0.5.0. Executable: `folio`.
- `scripts/package-source.py` at 2fe9674: provisional, 80 distribution blockers, as before.
- `scripts/verify-release.py --arch x86_64 --version 0.5.0`: fails with "bundled THIRD_PARTY_NOTICES.txt is missing". The script stops at its first failed check, so only the checks before `verify-release.py:295` ran, and they passed. The notices and licences are bundled only by the release configuration (`src-tauri/tauri.release.conf.json`, used by `.github/workflows/release.yml`). The plain local build the card asks for is not a release candidate, so this is expected and not a defect (board ruling "Final polish ruling: verify-release on the plain local build").
- Not done: a local release-config build. It would also make a disk image, which opens Finder windows, and it would replace the app the owner is about to test.
- The build matches the Wave 4 commit 2fe9674: no source changed between the build and the commit.
