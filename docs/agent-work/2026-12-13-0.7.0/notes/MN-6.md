# MN-6 -- "Copy link" (worker w1-haiku-a)

## Progress
- Done: unit assertion added to `src/actions/targetActions.test.ts` (describe "copy link labels"): both `project.copyLink` and `section.copyLink` menuLabel is "Copy link". Fail-first: FAIL, "expected 'Copy Link' to be 'Copy link'" (1 failed, 4 passed before the change).
- Done: `src/actions/defs/links.ts` both menuLabels "Copy link" (2 replacements). Unit test: 5 passed.
- Done: "Copy Link" -> "Copy link" in `tests/sidebar-context-menu.spec.ts` (2), `tests/fb-folders.spec.ts` (1), `tests/my-multiselect-projects.spec.ts` (1, a comment).
- Not changed: `src/native/links.ts` line 10 has "Copy Link" in a comment only (not in the card's list; not a label). Left as is.
- Running: E2E `fb-folders`, `sidebar-context-menu`, `my-multiselect-projects` (log `v7/MN-6-logs/e2e.log`).
- Document lines for the FIN card (not edited): `docs/user-guide.md:172` ("choose **Copy Link**") and `docs/limitations.md` (check the line naming Copy Link).

## Checks
- `TSC` (`npx tsc -b`): exit 0, no errors.
- `UNIT + GUARDS` (`npm test -- src/actions/targetActions.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): `Test Files  4 passed (4)`, `Tests  38 passed (38)` (`targetActions.test.ts` 5/5, `GUARDS` 33/33).
- Types: test files checked with tsc (noEmit, strict): 0 errors in `fb-folders.spec.ts`, `my-multiselect-projects.spec.ts`, `sidebar-context-menu.spec.ts` (1 pre-existing error in `tests/layout-helpers.ts:14`).
- `E2E` (`scripts/test-slot.sh "MN-6" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/fb-folders.spec.ts tests/sidebar-context-menu.spec.ts tests/my-multiselect-projects.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/MN-6'`): outstanding (cannot open ports 1420/1421 for browser tests in this sandbox; `w1-haiku-a`'s `v7/MN-6-logs/e2e.log` never got a slot).
- Handed off by `w1b-gemini-c`: all non-browser steps complete; only the browser E2E run remains.

## Takeover continuation (agent-c321, 2026-12-15)

- Reviewed the registered changes and acceptance card; no further non-browser edits were needed.
- Reconfirmed the FIN document references: `docs/user-guide.md:52` and `:172`, plus `docs/limitations.md:50`.
- The board handoff already includes the exact remaining test-slot command. Browser port 1421 previously failed with `EPERM`; per owner direction, do not retry the E2E here. The listed unit, guard, project TSC, and focused test-file type checks are reported as passing above; E2E remains outstanding.

## Take-over (w1c-haiku-a, 2026-12-15)
- Checked the registered paths with git diff: links.ts (both menuLabel "Copy link"), targetActions.test.ts ("copy link labels" describe), and the three specs (fb-folders line 115, sidebar-context-menu lines 107 and 177, my-multiselect-projects comment line 197) carry the MN-6 edits. The same spec files also hold other cards' uncommitted work (KB-8 and multi-select tests); those are not part of this card and were not touched.
- Fail-first (from the earlier pass, kept): the new unit assertion failed on the untouched tree with "expected 'Copy Link' to be 'Copy link'" (1 failed, 4 passed before the change).
- Checks run now: `npx tsc -b` exit 0. `npm test -- src/actions/targetActions.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 4 passed (4)`, `Tests 38 passed (38)` (log MN-6-logs/unit-guards.log). Spec type check (tsc noEmit, strict) on fb-folders, my-multiselect-projects, sidebar-context-menu: only the pre-existing `tests/layout-helpers.ts(14,72)` TS2367, which is not in this card.
- E2E: `scripts/test-slot.sh "MN-6"` run in the background, log MN-6-logs/e2e.log (result pasted below when it finishes).
- Document lines for the FIN card (not edited): docs/user-guide.md:52 and :172, docs/limitations.md:50 name "Copy Link".
- Not changed: src/native/links.ts line 10 has "Copy Link" in a comment only.
- E2E result (log MN-6-logs/e2e.log, slot run): `48 passed (2.3m)`, `6 skipped`, 0 failed. Skips per file equal BASELINE.md: fb-folders 1, my-multiselect-projects 1 (MY_SHOTS switch), sidebar-context-menu 4 (screenshot cases). The "Copy link" menu-name assertions (sidebar-context-menu lines 107 and 177) and fb-folders line 115 are among the passing cases.
- Checks: `npx tsc -b` exit 0; `npm test -- src/actions/targetActions.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> `Tests 38 passed (38)`; `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks MN-6` run.
- Mac-only check: open the sidebar right-click menu on a project and a section: the item reads "Copy link"; the Mac menu bar is not part of this card (MN-9 owns it).
