# MY44d -- small written defects, shell (agent-6113, Claude Code (Haiku), T394)

Files I may touch: src/components/floating.ts, src/editor/side-ruler.css. No edits made to either.

## (44) Project-tabs toggle leaves the floating sidebar's top stale -- already gone (code reading, not browser-tested)
- The project tabs bar (src/components/ProjectTabs.tsx, rendered at src/App.tsx:2326) is always mounted above `.app` in `.app-shell` (src/styles.css:1352-1362). It has no toggle in the current code (the only tab setting is "Restore open project tabs at launch", src/settings/defs/general.ts), and its height is fixed by `.bar-compact`.
- `.app` is `flex: 1` inside a 100vh column, so `.workspace` (the measured host in useMarginFit, src/components/floating.ts `observer.observe(host)`) changes height whenever the bar changes size; the ResizeObserver re-measures then. Nothing in the current code moves the workspace down without a size change.
- Not verified in a browser. No test added. Defect reported as likely gone.

## (65) Side ruler clipped 8 px at 150 percent -- NOT fixed here (fix is in a file outside my task)
- Cause (inferred by arithmetic from CSS, not browser-measured): `.side-ruler` is `left: -16px; width: 16px` inside the zoomed `.editor-paper` (src/editor/side-ruler.css). At 150 percent it draws 24 px outside the paper's edge. In page view `.is-paged` (src/editor/editor.css:555-558) gives the viewport `padding: 16px` with `overflow-x: clip`, so only 16 px of room is drawn and the outer 8 px is clipped. This matches the reported 8 px.
- A fix needs the page-view gutter or clipping changed in src/editor/editor.css (`.is-paged` padding or overflow-x), which is not in my task. A change inside side-ruler.css alone would need a spacing or width declaration, which the task forbids.
- Failing test to add (not written or run, since the fix is out of my files): in a Playwright spec, at page view with setZoom(150) and the side ruler on, assert that `.side-ruler` getBoundingClientRect().left >= the `.editor-viewport` getBoundingClientRect().left. Expected to fail now.
- Routed to the coordinator via msg.

## Checks run
- `npx vitest run src/components/floating.test.ts src/layoutPrimitives.test.ts`: 2 files passed, 14 tests passed.
- No CSS or TS changed, so no screenshots and no build or Playwright run.
