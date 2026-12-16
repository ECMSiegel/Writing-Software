# LK-6 -- Is the page's edge easy to find in the dark looks? (T861)
Worker: w1d-opus-s (Opus, as a filler card while RS-1 is reviewed). A measurement card: no product file changed. State: CLAIMED.

## What changed
- `tests/lk-page-edge.spec.ts` (new, 8 cases). For each look and scheme, it chooses the look through `folio.workspace.settings` `look.id`, as `tests/my-looks.spec.ts` does, with both rulers off (`folio.workspace.ruler` and `folio.workspace.side-ruler` set to `"false"`). It then creates a project, fills one section with prose, turns Page view on and blurs the editor. It reads the first `.is-paged .page-sheet` (background, box-shadow, top border) and the desk (`.is-paged`; the walk up to the nearest painted ancestor was not needed: `.editor-viewport.is-paged` paints the desk in every look), and computes the WCAG ratio. It asserts only that both colours were read and differ. Pictures are taken at 2560 x 1415, then 1240 x 840.
- Cases: `page edge in default (light)`, `page edge in default (dark)`, `page edge in paper (light)`, `page edge in sepia (light)`, `page edge in night (light)`, `page edge in night (dark)`, `page edge in high-contrast (light)`, `page edge in high-contrast (dark)`.

## Measurements (from the run's `LK-6 {...}` lines)
| Look | Scheme | Page | Desk | Shadow | Top border | Ratio |
|---|---|---|---|---|---|---|
| Default | light | rgb(255,255,255) | rgb(245,245,247) | none | 0px | 1.09 |
| Default | dark | rgb(32,32,35) | rgb(40,40,44) | none | 0px | 1.11 |
| Paper (reference) | light | rgb(255,255,255) | rgb(232,229,220) | none | 0px | 1.26 |
| Sepia | light | rgb(250,243,225) | rgb(224,211,176) | none | 0px | 1.34 |
| Night | light | rgb(255,255,255) | rgb(223,228,238) | none | 0px | 1.28 |
| Night | dark | rgb(26,29,37) | rgb(14,16,20) | none | 0px | 1.13 |
| High contrast | light | rgb(255,255,255) | rgb(224,224,224) | none | 0px | 1.32 |
| High contrast | dark | rgb(0,0,0) | rgb(31,31,31) | none | 0px | 1.27 |
Every ratio matches the card's arithmetic (1.26, 1.34, 1.28, 1.13, 1.32, 1.27). In no look do page and desk share a colour.

## Fail-first
n/a (card: a measurement card; the question is answered by looking).

## Checks
1. TSC `npx tsc -b`: no output, exit 0.
2. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 3 passed (3)`, `Tests 33 passed (33)`.
3. E2E `scripts/test-slot.sh "LK-6" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/lk-page-edge.spec.ts tests/my-looks.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/LK-6'`. Log: `node_modules/.cache/personal-word-beta/v7/LK-6-logs/e2e-1.log`
```
  6 skipped
  25 passed (23.9s)
test-slot: 20:08:06 slot 1 released (LK-6) status=0
```
   25 = `my-looks` 17 (`BASELINE.md`) + 8 new. The 6 skipped are `my-looks`' picture cases, which `BASELINE.md` lists (MY_SHOTS off).
4. Spec type-check (the brief's line) on `tests/lk-page-edge.spec.ts`: no output, exit 0.

## Pictures (SHOTS)
`node_modules/.cache/personal-word-beta/v7/LK-6/lk-page-edge-page-edge-in-<look>-<scheme>-/page-edge-<look>-<scheme>-<W>x<H>.png`, at 2560x1415 and 1240x840. Start: one section of prose in Page view, nothing selected, rulers off. Action: none, at rest. Question: where is the page's left edge, and is it as easy to find as in Paper?
My reading at 1240 x 840 (the reviewer rules):
- Paper (reference): findable. The white sheet starts at about x 347 on a warm grey desk.
- Night dark: **findable**, at the same x 347, but fainter than Paper (ratio 1.13, a dark navy sheet on a near-black desk). It is plain on this screen. On a dim or low-contrast display it may be harder: see the Mac-only check.
- High contrast dark: **findable**. The black sheet on a #1f1f1f desk is clear at x 347.
- Sepia and Night light, for comparison: findable.
Result: both dark looks are findable, so per step 3: **no change needed.** No token changed.

## For the owner
- Night dark has the lowest ratio of the chosen looks (1.13). The app's own Default is lower still (light 1.09, dark 1.11). If the owner finds Night's page edge hard to see on the Mac, the one-value proposal is Night dark `--desk: #08090c` (computed ratio 1.18 against the page `#1a1d25`). It is not applied: the card says change nothing unless asked.

## Mac-only check
- In the Mac app, choose Night with the Mac in dark mode, open a section in Page view with the rulers off, and look for the page's left edge at your usual brightness. Then do the same in High contrast dark. Is each as easy to find as in Paper?

## Document lines
None (a measurement; nothing a writer sees changed).
