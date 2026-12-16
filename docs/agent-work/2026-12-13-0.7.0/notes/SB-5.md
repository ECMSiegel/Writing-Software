# SB-5 — A rule above Read manuscript, as "Floating layout" names

Status: **CLAIMED**

## What changed
- `src/styles.css`:
  - Added `.sidebar-bottom-groups .sidebar-group:first-child:not(:last-child)` to the existing `.sidebar-bottom-groups .sidebar-group + .sidebar-group { border-top: 1px solid var(--line); }` rule so the first bottom row (`Read manuscript` by default) gets a 1 px `--line` top border inset by `--edge`, matching rows 1 and 2 (`:not(:last-child)` preserves the current look when only Settings is visible). No other declaration added; the Settings `:last-child` edge-to-edge rules and comment are untouched.
- `src/components/floating.css`:
  - Added `.sidebar-shell.is-floating .sidebar-bottom-groups .sidebar-group:first-child:not(:last-child)` to the matching transparent rule (`border-top-color: transparent;`) so all four bottom rules are transparent in floating mode while keeping the docked row heights.
- `tests/sb-bottom-rules.spec.ts` (new):
  - 3 tests:
    1. `SB-5: docked at 1240 x 840, row 0 has a 1 px --line top border inset like rows 1-2 and row 3 keeps its edge-to-edge rule` (selects rows by position 0..3, verifies row 0 `1px` in `--line`, rows 0–2 share `left: 16, right: 263`, and row 3 keeps its untouched `left: 0, right: 279` and `1px` `--line` border).
    2. `SB-5: floating at 1600 x 900, all four bottom rules are 1 px transparent and the floating sidebar is unboxed` (all 4 rows `1px rgba(0, 0, 0, 0)`, `.sidebar-shell.is-floating` and `.sidebar` transparent with no border or box shadow).
    3. `SB-5 shots: 2560 (docked + floating + floating note peek), 1240, 862, light/dark, Plain/Color` (17 shots).
- Existing specs (`tests/sidebar-selection.spec.ts`, `tests/sidebar-context-menu.spec.ts`, `tests/floating.spec.ts`, `tests/fp-headings.spec.ts`, `tests/my-bottom-rows.spec.ts`, `tests/layout-invariants.spec.ts`): all passed unchanged.

## Fail-first evidence
Log: `node_modules/.cache/personal-word-beta/v7/SB-5-logs/fail-first.log`
Ran `tests/sb-bottom-rules.spec.ts` on the untouched tree (`SB-5-ff`):
```text
SB5_DOCKED_ROWS: {"lineColor":"rgb(220, 221, 226)","rows":[{"borderTopWidth":"0px","borderTopColor":"rgb(36, 36, 40)","left":16,"right":263},{"borderTopWidth":"1px","borderTopColor":"rgb(220, 221, 226)","left":16,"right":263},{"borderTopWidth":"1px","borderTopColor":"rgb(220, 221, 226)","left":16,"right":263},{"borderTopWidth":"1px","borderTopColor":"rgb(220, 221, 226)","left":0,"right":279}]}
Error: row 0 border-top-width -> Expected: "1px", Received: "0px"
Error: floating row 0 border-top-width -> Expected: "1px", Received: "0px"
```

## Checks run
- **TSC**: `npx tsc -b` -> exit 0 (0 errors).
- **Spec type-check**: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/sb-bottom-rules.spec.ts` -> exit 0 (0 errors).
- **BUDGET + GUARDS + RATCHET**: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts` -> 5 test files passed, 38 tests passed (`src/styles.css` and `src/components/floating.css` budgets unchanged).
- **E2E (full 7-file suite, log: `node_modules/.cache/personal-word-beta/v7/SB-5-logs/e2e.log`)**:
  `scripts/test-slot.sh "SB-5" -- bash -c 'mkdir -p node_modules/.cache/personal-word-beta/v7/SB-5-logs && npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/sb-bottom-rules.spec.ts tests/sidebar-selection.spec.ts tests/sidebar-context-menu.spec.ts tests/floating.spec.ts tests/fp-headings.spec.ts tests/my-bottom-rows.spec.ts tests/layout-invariants.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/SB-5 | tee node_modules/.cache/personal-word-beta/v7/SB-5-logs/e2e.log; exit ${PIPESTATUS[0]}'`
  ```text
  10 skipped
  163 passed (3.7m)
  ```
  - 10 skipped (= BASELINE):
    - 4 in `tests/sidebar-context-menu.spec.ts` (`screenshots {light,dark} {plain,color}: menu on a section and a group heading; floating without dividers`)
    - 6 in `tests/layout-invariants.spec.ts` (`T8 screenshots`: comments, fragments, revision and read in light/dark)
  - Follow-up `tests/sb-bottom-rules.spec.ts` re-run after fixing the note-peek hover trigger (`node_modules/.cache/personal-word-beta/v7/SB-5-logs/sb-bottom-rules.log`): **3 passed (9.7s), 0 skipped**.
    `SB5_DOCKED_ROWS: {"lineColor":"rgb(220, 221, 226)","rows":[{"borderTopWidth":"1px","borderTopColor":"rgb(220, 221, 226)","left":16,"right":263},{"borderTopWidth":"1px","borderTopColor":"rgb(220, 221, 226)","left":16,"right":263},{"borderTopWidth":"1px","borderTopColor":"rgb(220, 221, 226)","left":16,"right":263},{"borderTopWidth":"1px","borderTopColor":"rgb(220, 221, 226)","left":0,"right":279}]}`

## Pictures inspected
Saved under `node_modules/.cache/personal-word-beta/v7/SB-5/sb-bottom-rules-SB-5-shots-daf24--862-light-dark-Plain-Color/`:
- `sb5-2560-docked-{plain,color}-{light,dark}.png`, `sb5-1240-docked-{plain,color}-{light,dark}.png`, `sb5-862-docked-{plain,color}-{light,dark}.png`: Question: Is there a thin 1 px rule above each bottom row (`Read manuscript`, `Comments`, `Snapshots & history`, `Settings`), inset on the first three and edge-to-edge on `Settings`? **Yes** — all four rules are crisp and aligned across all sizes, schemes, and palettes.
- `sb5-2560-floating-{plain,color}-{light,dark}.png`: Question: Are there no visible rules above any of the four bottom rows in floating mode? **Yes** — all four bottom rules are transparent and the floating sidebar stays bare text.
- `sb5-2560-floating-note-peek-light.png` (`2560 x 1415`, floating on, footnote note peek open in right margin): Question: Does the peek cover the bottom rows or their rules? **No** — the note peek (`1 Charles Yu, [Untitled source].`) sits in the right margin, completely clear of the floating sidebar and its bottom rows.

## Mac-only check
Verify hand-test line 5 in the built Mac app: at `1240 x 840`, confirm the thin rule sits above `Read manuscript`, `Comments`, and `Snapshots & history` (inset equally) and edge-to-edge above `Settings`; switch Floating sidebar on at `2560` and confirm no rules show.

## Document lines
- **Sidebar selection** (after the bottom-rows bullet): Each bottom row has a 1 px `--line` rule above it; the first one's (Read manuscript by default; the rows can be reordered) sits between the list and the bottom rows. Read, Comments and Snapshots & history are inset by `--edge`; the Settings row's rule runs edge to edge and meets the footer's rule (on purpose). In floating mode all four are drawn transparent.
