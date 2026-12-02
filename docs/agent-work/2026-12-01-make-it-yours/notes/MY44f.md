# MY44f (T419) -- side ruler clipped 8 px at 150 percent in page view (defect 65)
Agent: agent-d8a2 (Claude Code (Haiku)). Files: tests/my-defects-ruler.spec.ts (new), this notes file. No CSS or TS edited.

## Cause (read from code, confirmed by test and screenshot)
- The zoom is CSS `zoom` on `.editor-paper` (src/components/PagedSheet.tsx:93 sets `zoom: fit`; src/Writer.tsx passes the layout zoom through `pageStyle`).
- `.side-ruler` is `left: -16px` inside that zoomed paper (src/editor/side-ruler.css), so it draws about 16 x zoom px left of the paper.
- `.is-paged` (src/editor/editor.css ~555) has a fixed `padding: 16px` and `overflow-x: clip`. At 150 percent the outer part of the ruler lies past the viewport's padding edge and is clipped.
- A CSS-only fix in src/editor/editor.css cannot see the zoom factor. Padding that grows with zoom needs the zoom value as a CSS variable, set on `.editor-viewport` or `.is-paged` from src/Writer.tsx or src/components/PagedSheet.tsx. Neither file is registered to T419.
- Any fixed padding increase in editor.css would shift the page at 100 percent (the paper is centred with auto margins), which the task forbids.

## Test (tests/my-defects-ruler.spec.ts)
Test 1 "page view at 150 percent: the side ruler is not clipped on the left": FAILS now.
  Output: `Expected: >= 269.5  Received: 263.6875` (side-ruler left vs editor-viewport left = 270).
Test 2 "page view at 100 percent": passes (ruler left >= viewport left at 100 percent).
Command: `npm run build` then `PLAYWRIGHT_PREVIEW=1 PLAYWRIGHT_PORT=1420 npm run test:e2e -- tests/my-defects-ruler.spec.ts --trace off --output node_modules/.cache/personal-word-beta/MY44f-out`
Log: node_modules/.cache/personal-word-beta/MY44f-fail2.log ("1 failed, 1 passed").
Earlier run (log MY44f-fail.log) failed in the test helper (the Page setup button was behind More formatting); fixed in the helper, not the product.

## Screenshots (node_modules/.cache/personal-word-beta/MY44f-shots/)
- side-ruler-light-100.png, side-ruler-dark-100.png (100 percent, control)
- side-ruler-light-150.png, side-ruler-dark-150.png (150 percent: the ruler's left edge and tick numbers are cut at the viewport edge)
Log: node_modules/.cache/personal-word-beta/MY44f-shots.log ("4 passed").

## Status
Not fixed. Blocked on a file outside this task's paths (see the coordinator message). Proposed change, for the owner of Writer.tsx and PagedSheet.tsx (or the coordinator to allow it):
1. Writer.tsx / PagedSheet.tsx: expose the paper's total zoom as a CSS variable on the viewport, for example `--paper-zoom` = `(layout.zoom/100) * fit` (the same value passed to `zoom:` on the paper).
2. editor.css, `.is-paged`: `padding-left: calc(16px * max(1, var(--paper-zoom, 1)))`. Zero change at 100 percent.
Then the 150 percent test should pass and the 100 percent screenshots should be byte-identical to today's.

## Worker update (agent-c738, Claude Code (Haiku)), 2026-12-01
- Coordinator ruling was: set --paper-zoom in src/components/PagedSheet.tsx and do not edit src/Writer.tsx.
- Checked the ruling against the code before editing. It does not reach the failing case:
  - The editor's page view is src/Writer.tsx line 1386 (`.editor-viewport.is-paged`) and the zoomed paper is src/Writer.tsx line 1446 (`.editor-paper`, style `pageStyle`, zoom = (layout.zoom/100) * fitScale, line 1104).
  - src/components/PagedSheet.tsx is used only by src/App.tsx and src/research/BibliographyPage.tsx (Read and Bibliography).
  - So a --paper-zoom set in PagedSheet.tsx never reaches the editor's .is-paged box, and the 150 percent test stays failing.
- editor.css alone cannot fix it: a fallback `var(--paper-zoom, 1)` gives 16px, so the edit would be a no-op.
- No code edited. PagedSheet.tsx and editor.css are untouched. Held for the coordinator's decision.
- Needed to finish: one line on the editor viewport in src/Writer.tsx (line 1386), for example `style={{ "--paper-zoom": String(pageStyle.zoom) }}`, plus the editor.css padding line from the ruling. Coordinator to allow the Writer.tsx line, or re-route T419.

## Fix (agent-18ad, Claude Code (Haiku)), 2026-12-01
Follows the binding ruling in team/DECISIONS.md, "rulings from the T385/T392/T393/T394 reviews" item (1). Writer.tsx already sets `--paper-zoom: layout.zoom / 100` in pageVars (line 1102), on `.editor-viewport.is-paged` (line 1402), the same element as `.is-paged`, so the variable reaches the rule.
- src/editor/editor.css `.is-paged`: the existing `padding: 16px` became `padding: 16px calc(16px * max(1, var(--paper-zoom, 1)))` (top and bottom unchanged, sides scale). No new line.
- src/editor/editor.css `.is-paged .ruler-strip`: `margin: 0 -16px` became `margin: 0 calc(-16px * max(1, var(--paper-zoom, 1)))`; `padding: 0 16px` became `padding: 0 calc(16px * max(1, var(--paper-zoom, 1)))`.
- PagedSheet.tsx not touched (not needed per ruling). Writer.tsx not touched.

Checks:
- `npx vitest run src/layoutPrimitives.test.ts`: 1 file passed, 3 tests passed.
- `npm run build`: BUILD EXIT 0 (under the serial lock, agent-18ad).
- `npm run test:e2e -- tests/my-defects-ruler.spec.ts tests/ruler.spec.ts tests/fb-paged-read.spec.ts --trace off --output node_modules/.cache/personal-word-beta/MY44f-out`: 46 passed (3.1m), TEST EXIT 0. Log: node_modules/.cache/personal-word-beta/MY44f-run.log. Includes my-defects-ruler 150 percent (was failing: 263.7 vs 270), 100 percent control, and the 4 screenshot tests.
- Screenshots retaken: node_modules/.cache/personal-word-beta/MY44f-shots/side-ruler-{light,dark}-{100,150}.png. Checked light-150 and dark-150: ruler left edge at about x 272 (viewport 270), tick numbers 1-5 whole, page centred (about 24 px gutter each side). Checked light-100: paper centred at 447-1263 in a 270-1440 viewport, ruler at x 431, nothing cut.
- Not verified: byte-identity of the 100 percent screenshots against the pre-fix set (the old files were overwritten, so no before copy exists). The 100 percent padding is unchanged in value (16px * 1).
