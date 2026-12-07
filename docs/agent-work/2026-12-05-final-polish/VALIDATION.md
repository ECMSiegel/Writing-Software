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
| Full browser suite, 3 workers | 1299 passed, 200 skipped (env-gated), 3 failed under load: `drop-target.spec.ts:123` (also flaky at gate 1), `performance.spec.ts:179`, `t10-dropdown-label.spec.ts:63`. Re-run alone, 3 times each: 18 passed, 0 failed. Read as load flakes, not regressions |
| docs/ written by the run | none (the only new docs file, `GALLERY-COMPARE.md`, was written by the reviewer) |
| `@layer` under src | none |
| PARITY | re-recorded after Wave 4, check 48/48 (old baseline kept in `fp/parity-before-wave4/`). 48 rather than 50 because FP37 removed the sidebar-cards state |

## README pictures (step 2)
- `tests/readme-gallery.spec.ts` brought up to date with these card changes:
  - FP30: Settings is a modal popover with six tabs, closed with the X; snapClean no longer presses Escape inside it;
  - FP37: no card view;
  - Writing and Appearance replace the Page and Sidebar tabs;
  - colour settings are chosen through their dropdown;
  - FP36: Recently deleted.
- `README_SHOTS=1`: 21 of 21 groups pass. Pictures re-made under `docs/evidence/readme/gallery/`.
- `INDEX.md` is fixed. The six pictures of removed screens were moved to `gallery/retired/`, not deleted.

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
See the "Build" section added below once `npm run tauri build` finishes.
