# LK-1 -- Text-field prompts take the look's muted colour

Task: T856 | Worker: w1d-sonnet-g (finished the work w1b-codex-a left) | State: CLAIMED.

## What changed
- `src/styles.css`: one global rule after the `input` base rule: `::placeholder { color: var(--muted); opacity: 1; }`. `command-palette.css` untouched; no spacing.
- `tests/lk-placeholder.spec.ts`: 4 colour cases (Paper, Sepia, High contrast light; Default dark): each reads `getComputedStyle(el, "::placeholder").color` of "Search project" (sidebar) and "DOI, ISBN, or web address" (Research lookup) and expects the root's resolved `--muted`. Plus 18 picture cases (9 looks/modes x 2 sizes).
- No existing spec asserts a prompt colour (grep of tests for placeholder + toHaveCSS/::placeholder: only my-appearance.spec.ts:153, which reads the editor's `::before`, unrelated).

## Fail-first (same slot run, log node_modules/.cache/personal-word-beta/v7/LK-1-logs/run.log, "LK-1 r3")
Built with the rule removed (restored by script, `cmp` -> RESTORED_IDENTICAL), ran `-g "text prompts"`:
```
✘ text prompts use --muted in paper (1.5s)     Expected "rgb(98, 94, 83)"   Received "rgb(117, 117, 117)"
✘ text prompts use --muted in sepia            Expected "rgb(102, 85, 58)"  Received "rgb(117, 117, 117)"
✘ text prompts use --muted in high-contrast    Expected "rgb(43, 43, 43)"   Received "rgb(117, 117, 117)"
✘ text prompts use --muted in Default dark     Expected "rgb(165, 165, 175)" Received "rgb(117, 117, 117)"
  4 failed
```
(the browser's grey, as the card says).

## Checks
- `npx tsc -b` -> exit 0, no output. Spec TSC (brief's long command, tests/lk-placeholder.spec.ts) -> exit 0, no output.
- `npm test -- src/layoutPrimitives.test.ts` -> Test Files 1 passed, Tests 3 passed.
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> Test Files 3 passed, Tests 33 passed.
- E2E real phase (slot 2): `6 skipped` / `45 passed (56.3s)`, 0 failed. The 6 skips are my-looks.spec.ts's 6 (BASELINE: my-looks 17 passed... 6 skipped; the dark-scheme writing page screenshot cases). my-defaults 6, no skips. lk-placeholder: 22 executed (4 + 18), all passed.

## Pictures (node_modules/.cache/personal-word-beta/v7/LK-1/lk-placeholder-pictures-*/<look>-<scheme>[-color]-<WxH>-<find|lookup>.png)
Looks: default light, default dark, paper, sepia, night light/dark, high contrast light/dark, default light Color; sizes 2560x1415 then 1240x840. The sidebar field is photographed before the Research panel opens (it tucks the sidebar away at 1240).
Looked at: sepia-light-2560x1415-find (prompt "Find in project" in a muted brown, readable) and night-dark-1240x840-lookup ("Paste a DOI, ISBN, or web address" in the soft blue-grey muted, readable on the dark field).
Contrast of --muted against the look's own background (computed from the token values, builtin.ts): Paper 6.2 on --paper (5.28 on --sidebar); Sepia 6.1 on --paper (5.17 on --sidebar). Both above 4.5.

## Mac-only check
Look at the prompt colour of both fields in each look in the Mac app (WebKit) next to their labels.

## Slip to disclose
During the first slot run my restore step failed (a wrong anchor in my script) and the `::placeholder` rule was missing from src/styles.css for about ten minutes (09:23 to about 09:33) until I put it back by hand and killed that run; any other agent's build in that window had no placeholder rule. The file now equals my saved real copy (cmp 0).

## Document lines
- "Every text-field prompt is `--muted`, one global rule (`::placeholder` in `src/styles.css`); a prompt never has its own grey."
