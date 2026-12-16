# KB-2 -- One way to move through a list with the arrow keys

Task: T846 | Worker: w1b-codex-a | State: CLAIMED.

## What changed

- Added pure `rovingMove` with the card's ArrowUp/Down, Home/End, and Left/Right behavior across rows with varying stop counts.
- Added `useRovingLists`: it sets one tab stop per list after each render, remembers the stop per list, repairs it on focus, skips nested rows and disabled descendants, and moves focus with `focusByKey` on unmodified navigation keys.
- Added six unit cases for row movement, boundaries, Home/End, horizontal movement, one-stop rows, one-row lists, and unknown keys.

## Fail-first

- `npm test -- src/components/rovingList.test.ts` before the implementation -> failed to resolve `./rovingList` before executing any tests, as expected.

## Checks

- `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks KB-2` -> exit 0; `problems: 0`; check list is TSC, GUARDS, BUDGET, UNIT.
- `npx tsc -b` -> exit 0, no output.
- `npm test -- src/components/rovingList.test.ts` -> 1 file, 6 tests passed.
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> 3 files, 33 tests passed.
- `npm test -- src/layoutPrimitives.test.ts` -> 1 file, 3 tests passed; no budget number raised.
- `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters src/components/rovingList.test.ts` -> exit 0, no output.
- `git diff --check -- src/components/rovingList.ts src/components/rovingList.test.ts` -> exit 0, no output.

## Mac-only check

- No native app interaction is part of this card. The caller cards will check their list behaviors and focus rings in the built app.

## Repair (w1d-opus-b, Opus; the rejection of 2026-12-15 09:01 by w1d-rev-a, items 1 to 4, nothing else)
State: CLAIMED (no browser run: the card names none; the adopting cards KB-15/KB-17 test the hook in the browser).

### What changed (`src/components/rovingList.ts` only)
1. A row that is itself a control is its own stop 0: `rowStops` now starts with the row when the row matches `STOP_SELECTOR` and is not disabled (`usable`: not `:disabled`, not `aria-disabled="true"`), then its own descendants as before (not disabled, not inside a nested row).
2. The layout effect no longer writes the memory: it sets `tabIndex = 0` on remembered (only `onFocus` writes it), else `spec.preferred?.(list)`, else the first stop, and asks `preferred` again after every render.
3. `onKeyDown` finds the row with `target.closest(spec.rows)` (the innermost row, the rule `rowStops` uses) and its index in the list's rows, instead of the first row in DOM order that contains the target.
No other line changed (`git diff --no-index` against the rejected file: 12 insertions, 9 deletions, all in these three places).

### How each fix was checked
The project has no DOM test environment, so the hook was driven outside the app: esbuild bundled `rovingList.ts` with a stand-in `react` (refs kept per call order across "renders", layout effects run by hand) and stand-in elements with `matches`/`querySelectorAll`/`closest`/`contains`/`focus` (script: `/private/tmp/claude-502/s/429110363833/scratchpad/kb2/check.mjs`; scratch only, nothing added to the project). The same script on the rejected file (fail-first) and on the repair:
```
--- before (the rejected file)
FAIL 1a rail: exactly one line is the Tab stop
FAIL 1b rail: ArrowDown on line 0 moves focus to line 1
FAIL 2 preferred is asked again after a render (first -1,0,-1, then -1,0,-1)
FAIL 3 nested: ArrowDown on c (inner row) moves to d
--- after (the repair)
PASS 1a rail: exactly one line is the Tab stop
PASS 1b rail: ArrowDown on line 0 moves focus to line 1
PASS 2 preferred is asked again after a render (first -1,0,-1, then -1,-1,0)
PASS 3 nested: ArrowDown on c (inner row) moves to d
```
- Fix 1: case 1, a rail of three childless `button.spy-line` rows (KB-15's shape): one Tab stop, and ArrowDown moves line 0 to line 1.
- Fix 2: case 2, three rows, `preferred` returns row 1's button, then (focus never entering the list) row 2's: the Tab stop follows it after the next render.
- Fix 3: case 3, a row nested inside a row: ArrowDown on the inner row's button moves to the next row's button.

### Fail-first of the card (Decision 18: the output itself)
`npm test -- src/components/rovingList.test.ts` with `rovingList.ts` moved out of the folder for the run (moved straight back; nothing imports it yet):
```
Error: Cannot find module './rovingList' imported from .../src/components/rovingList.test.ts
 ❯ src/components/rovingList.test.ts:2:1
 Test Files  1 failed (1)
      Tests  no tests
```

### Checks (`plancheck.py --checks KB-2`, every command, last lines)
1. TSC `npx tsc -b`: exit 0, no output.
2. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files  3 passed (3)` / `Tests  33 passed (33)`.
3. BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files  1 passed (1)` / `Tests  3 passed (3)`; no number raised (no CSS or budget file touched).
4. UNIT `npm test -- src/components/rovingList.test.ts`: `Test Files  1 passed (1)` / `Tests  6 passed (6)`, 0 skipped. Titles: "moves down and up between rows at stop zero"; "stops at the first and last row"; "Home and End reach the first and last row at stop zero"; "moves right across the stops in one row"; "moves left within a row and stops at stop zero"; "handles one-stop rows, one-row lists, and unknown keys".

### Not changed (reviewer's note)
KB-21 describes the stop rule as "not disabled, has a box"; KB-2 step 3 puts the box test on rows only. Left as the card says.
