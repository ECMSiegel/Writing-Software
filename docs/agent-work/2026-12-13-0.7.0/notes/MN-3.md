# MN-3 -- The Saved popover and the dates in the App folder (T976; started by agent-af27, taken over and finished by w1d-opus-n)

## Takeover (coordinator, 2026-12-15)
agent-af27 stalled after its last run. Its edits were in the tree; I reviewed them as possibly wrong. Found:
- `src/app/HealthPopover.tsx` and `tests/my-shell.spec.ts` were edited at 18:06:12, after af27's last acceptance run (`MN-3-logs/acceptance-final.log`, released 18:05:19), so its "9 passed" did not cover the tree as left.
- The spec's long-value case read `long.savedRowBottom` / `long.nextRowTop`, which its evaluate did not return (would fail at runtime); repaired.
- The spec's layout case compared the right edges of the values *except* "Last saved" (`values.slice(1)`); the card asks for "Last saved" against the others. Now all five.
- af27's product edit froze the popover at its first measured width and capped each value at 50% of its row. Measured (my run `accept-opus.log`): at 1240 and 850 the popover was 253 px, so "Dec 15, 2026, 6:46 PM" and "None yet" each broke onto two lines (picture `health-1240x840-light-normal.png` of that run). Repaired below.

## Base for the reviewer (Decision 3)
- `src/app/HealthPopover.tsx` vs `notes/approved/KB-14/src/app/HealthPopover.tsx` (KB-14 already holds the Escape-returns-to-Saved change).
- `src/app/EditorArea.tsx` vs `notes/approved/KB-13/src/app/EditorArea.tsx` (the diff is only the `formatDate` import and the Kept-from line).
- `src/app/paneWriter.tsx`, `src/app/health.test.ts`, `tests/my-shell.spec.ts`, `tests/of2-fragment-title.spec.ts`: no approved copy; HEAD is the base.

## Cause (step 2)
- **Flush right edge:** the popover is `position: fixed` with `left = anchor.left` and no width, so its width is shrink-to-fit in the room between the Saved mark and the window's right edge: it ends exactly at the window edge (1240 -> right 1240; 850 -> 850; fail-first below) and, where that room is under its natural width (289 px), it is squeezed (253 px at 1240), so labels wrap.
- **Values not at the right:** **not reproduced** in Chromium. On the untouched tree every value already ends at one x (fail-first log: `valueRights [1227,1227,1227,1227,1227]` at 1240, the same at 2560 and 850), because `.row-label` is `flex: 1 1 auto` and pushes each value to the row's end. Neither suspect showed. Hand-test line below; no fix was made for it.

## What changed
- `src/app/HealthPopover.tsx`: after mount (and on its own resize and the window's) the popover's `left` is clamped to `Math.max(8, Math.min(anchor.left, innerWidth - width - 8))` (step 3); inline `width: max-content` (its own content width, so the clamp, not the window edge, decides where it sits) and `maxWidth: calc(100vw - 16px)`; each row `flex-shrink: 0` (a short window scrolls the popover rather than squashing rows); each label `flex-shrink: 0` and each value `min-width: 0; overflow-wrap: anywhere` (a value too long for the window wraps; the label stays whole). `when` = `formatDate(new Date(iso), true)` (step 4). No layout-budget declaration (no margin, padding, gap or height).
- `src/app/health.test.ts`: its `when` helper expects `formatDate(..., true)`.
- `src/app/paneWriter.tsx`, `src/app/EditorArea.tsx`: the "Kept from" date is `formatDate(new Date(removedAt))` (step 5).
- `tests/of2-fragment-title.spec.ts`: asserts the Kept-from line ends `/-- [A-Z][a-z]{2} \d{1,2}, \d{4}$/`.
- `tests/my-shell.spec.ts`: the existing health case checks the values' right edges and that Escape returns focus to Saved; new case "the Saved popover stays under its mark and wraps a long value at narrow window sizes" (2560 x 1415, 1240 x 840, 862 x 682, 850 x 600, light and dark: left >= 8, right <= innerWidth - 8, top below the mark, all five values end within 1 px, every label and value on one line (text line boxes counted with a Range); at 1240 and 850 a 240-character "Last saved" (DOM stress, nothing saved): stays inside the window, the value wraps inside (`scrollWidth <= clientWidth`), its row ends above the next, "Last saved" whole; Escape returns focus to Saved). Pictures through `testInfo.outputPath` (the old `MY_SHOTS` folder switch removed).

## Fail-first (my run: the three product files at their base for the build only, restored at once and cmp-checked; slot 1, got 18:43:18, built 29.30 s, released 18:44:08; log `MN-3-logs/ff-opus.log`)
```
RESTORED HealthPopover.tsx cmp ok
RESTORED EditorArea.tsx cmp ok
RESTORED paneWriter.tsx cmp ok
  ✘  1 tests/of2-fragment-title.spec.ts:58:3 › OF2 floating title › the title sits in the same place in a section and in a fragment
      Expected pattern: /-- [A-Z][a-z]{2} \d{1,2}, \d{4}$/   Received string: "Kept from “Opening” -- 12/15/2026"
  ✘  6 tests/my-shell.spec.ts:86:1 › the Saved popover stays under its mark and wraps a long value at narrow window sizes
      initial.right  Expected: <= 1232  Received: 1240   (and <= 854 / 862, <= 842 / 850; light and dark)
      long.right     Expected: <= 1232  Received: 4057.890625   (850: 3667.890625)
      long value     Expected: <= 2973  Received: 3001   (scrollWidth over clientWidth)
  2 failed
  7 passed (18.6s)
```
(af27's own fail-first logs `fail-first*.log` exist; which product state they ran against is unknown, so this run is the evidence.) The one-line check was added after this run; it guards my repair of af27's squeeze, not a base-tree fault.

## Checks (Decision 18)
- TSC `npx tsc -b`: exit 0.
- `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts src/app/health.test.ts` (BUDGET, GUARDS, RATCHET, UNIT): `Test Files 6 passed (6)`, `Tests 46 passed (46)` (health.test.ts alone: 8 passed).
- Test-file tsc on `tests/my-shell.spec.ts` (and of2): no output, exit 0.
- E2E, the card's command, final state (slot 1, got 18:52:38, built 1m 1s, released 18:54:01, log `MN-3-logs/accept-opus3.log`, output `v7/MN-3`):
  ```
  Running 30 tests using 3 workers
    21 skipped
    9 passed (18.3s)
  ```
  Per file: my-shell 8 passed (BASELINE 7 + the new case), of2-fragment-title 1 passed, readme-gallery 21 skipped (= BASELINE's 21; that file runs only under its switch). New case title: "the Saved popover stays under its mark and wraps a long value at narrow window sizes".
  Earlier runs of mine: `accept-opus.log` (af27's product, my spec fix: 9 passed, but the pictures showed the squeeze), `accept-opus2.log` (first repair: 1 failed -- the spec measured the long popover before its ResizeObserver re-placed it; the spec now polls for that).

## SHOTS (`v7/MN-3/my-shell-the-Saved-popover-a83f5-alue-at-narrow-window-sizes/`)
`health-{2560x1415,1240x840,862x682,850x600}-{light,dark}-normal.png` and `health-{1240x840,850x600}-{light,dark}-long.png`; also `my-shell-the-Saved-mark-op-*/health-popover-light.png` and `my-shell-the-health-popove-*/health-popover-900x600-light.png`. Start: a saved project; action: click Saved; then the 240-character value injected. Questions: does the popover keep a gap from the right edge, do the values line up at the right, does a long value wrap inside it?
Looked at: 850 dark normal -- 8 px gap at the right, values end at one x, every row one line; 850 light long -- the popover spans 8 to 842, the W's wrap in five lines inside it, "Last saved" whole, the other rows unchanged.

## Hand-test lines (Mac-only check)
- On the Mac at 1240 x 840 and 850 x 600: click Saved; the popover keeps a gap from the right edge, sits under the mark, values end at one x on one line each; Escape returns to Saved. WebKit not run.
- MN-p "values not at the right" was not reproduced in Chromium: check it on the Mac with a real saved project (the 0.6.0 picture's state).

## Document lines
Dates read Dec 12, 2026; with a time, Dec 12, 2026, 7:19 PM; never seconds. The Saved popover keeps 8 px from the window's edge.

## Status
CLAIMED (Chromium).
