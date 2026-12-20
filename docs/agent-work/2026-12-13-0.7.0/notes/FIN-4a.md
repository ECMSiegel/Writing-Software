# T1079 / FIN-4a -- sidebar overlay dismissal

CLAIMED, 2026-12-17, Codex agent-fddf. Rung 5 (tested in headless browsers). Coordinator review and native confirmation remain open.

## What changed

The old shell leave handler kept the overlay open for any focused sidebar control, including a mouse-clicked row. Once the pointer had left, pressing the page moved focus without another leave event.

- In `src/components/ProjectSidebar.tsx`, leaving a normal overlay now keeps it open for keyboard-visible focus, focused text fields, an open sidebar menu or a held mouse button. Docked and floating panels retain the previous focus check.
- Only a revealed, non-floating overlay listens for document pointerdown in capture. It ignores the shell, menus and dialogs. It neither cancels the press nor moves focus. The keyboard reveal, tuck, Escape and edge handlers are unchanged. No styles, settings or project writes changed.
- In `tests/ws-overlay-closes.spec.ts`, the pointer waits on the edge until the sidebar reaches x=0. The draft moved into the page before the sliding panel reliably covered that point. The search placeholder was correct. Row checks target the heading or entry button. The draft's combined keep-open test also required a page click to close the broken overlay before it tested the menu. These checks now run independently.
- Both 850 x 600 tucked and 1400 x 900 unpinned exercise Read manuscript, Comments, Opening, Research, keyboard and mouse reveal followed by a page press, search and Tab focus, a section context menu, leaving with the button held and a Settings dialog tab click. The keyboard reveal test checks dismissal on mouse down and editor focus after release.

## Before changing the component

Node 22, slot 2, Vite preview, isolated browser storage. The sandbox first refused the preview listener (EPERM on 127.0.0.1). The permitted slot runs below started normally. Logs are under `node_modules/.cache/personal-word-beta/v7/FIN-4a-logs/`.

Chromium `npx playwright test tests/ws-overlay-closes.spec.ts --timeout 8000 --trace off --output node_modules/.cache/personal-word-beta/v7/FIN-4a` (before1.log). Four row leaves and one keyboard-open page press per mode reached the close assertion. The held-button case failed in the opposite direction in both modes. Search/keyboard, menu and dialog passed in both. Selected output from the two modes, with repeated messages omitted

```text
Error: expect(locator).not.toHaveClass(expected) failed
Locator: locator('.sidebar-shell')
Expected pattern: not /is-revealed/
Received string: "sidebar-shell is-overlay is-tucked is-revealed"
Received string: "sidebar-shell is-overlay is-revealed"

Error: expect(locator).toHaveClass(expected) failed
Received string:  "sidebar-shell is-overlay is-tucked"
Received string:  "sidebar-shell is-overlay"
12 failed
6 passed (1.5m)
```

Still before the fix, added the separate mouse-opened page press and checked actual search and Tab focus. Chromium with `-g 'mouse-opened|keyboard.focus.inside|search.field' --timeout 9000` (before2.log). Both focus cases passed again. Both mouse-opened page presses failed at dismissal

```text
Error: expect(locator).not.toHaveClass(expected) failed
Received string: "sidebar-shell is-overlay is-tucked is-revealed"
Received string: "sidebar-shell is-overlay is-revealed"
2 failed
2 passed (19.1s)
```

## After the fix

All browser checks ran through `scripts/test-slot.sh "FIN-4a"` with a fresh `npx vite build --outDir "$PW_OUTDIR"`, PLAYWRIGHT_PREVIEW=1, trace off and the brief's output directory. WebKit used PW_BROWSER=webkit.

```text
npx tsc -b
(no output, exit 0)
npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/ws-overlay-closes.spec.ts
(no output, exit 0)
npm test
Test Files  339 passed | 2 skipped (341)
     Tests  4502 passed | 3 expected fail | 3 skipped (4508)
Chromium ws-overlay-closes: 20 passed (29.3s)
WebKit ws-overlay-closes: 20 passed (35.8s)
Chromium related.log: 4 skipped, 300 passed (3.2m)
WebKit related-webkit.log: 1 failed, 78 passed (3.0m)
WebKit isolated.log: 1 failed
  tests/floating.spec.ts:1072:3 › citation card › keyboard only: manual entry, Cite here, Add another, Escape returns focus
  Error: never reached Enter manually
```

Chromium covered ws-fit, ws-reveal-focus, ws-narrow-return, ws-narrow-split, ws-tucked-row-settles, floating, motion, layout, my-find, my-multiselect-sidebar, sidebar-context-menu, sb-bottom-rules, sb-list-cut, sb-scroll-open, scrollspy, st-group-name, kb-swatches, rd-controls and w9-open-beside. Four sidebar-context-menu screenshot cases require E4_SHOTS and skipped by design. I viewed the 850 x 600 light and dark rd-controls page screenshots before the next run. Both showed Font, Section headings and Export plain text unobstructed.

## For the coordinator

WebKit passed ws-fit 21/21, ws-reveal-focus 4/4 and floating 53/54. The citation card opened and its DOI field took focus, then 40 Tabs did not reach Enter manually. Same error alone with `PW_BROWSER=webkit npx playwright test tests/floating.spec.ts:1072` and the same preview/output flags. Chromium passed this case. This keyboard-only case exercises no mouse leave or pointer press. Its pre-fix WebKit status is unknown. Left untouched as requested.

The fault matched the brief. The draft's locator hypothesis was unnecessary for search. Waiting for the slide and separating the page-press assertion resolved the setup issues. Ignored the extra comma-joined board path per the handoff. No Mac build, launch or owner data access.

## Open native check for the next Mac build

1. In a disposable blank project at 850 x 600 and 900 x 700, move to the left edge, click Read manuscript and move onto the page. Check that Font and Export plain text are uncovered. Repeat with Comments, Opening and Research. Check that editor controls are reachable on return to Opening.
2. Reveal again, click Find in project and move away. The sidebar should stay until pressing the document. Check that the first press places the caret. Repeat with keyboard Show sidebar and check Escape inside it.
3. Repeat unpinned in a wide window. Check that the sidebar stays during a row or width drag and while using its context menu.
