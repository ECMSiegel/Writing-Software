# ST-1 -- Settings > Writing never draws “This document”

## Test added

- Added a compact-window test to `tests/my-settings-tabs.spec.ts`. It opens Settings > Writing, scrolls the tab panel to its end at 1240x840 and 862x682, and checks that the “This document” heading and `page.toc` row are in view and the panel is within one pixel of its scroll end.
- NOT RUN: Chromium E2E. Browser port 1421 previously failed with `EPERM`; per owner direction, do not retry browser tests from this seat. R3's previous Chromium run reported the existing DOM-only test passes, but that does not establish visibility at the end of the panel.

## Step 2 static reading

- Font-family list: `TypefaceDropdown` calls `useDocumentFontOptions`, which combines user and installed families. `Dropdown` maps all options to rows and keys them with `value + index`; it doesn't virtualize. Odd family names do not enter a selector; focus uses the numeric `data-index`. This leaves many options as a possible workload when the menu mounts, but there is no evidence that it prevents the final group from painting.
- Flex/container sizing: `.tabs-panel` is a column flex child with `min-height: 0` and `overflow-y: auto`; `.project-settings .settings-section` uses `container-type: inline-size`. This is a plausible WebKit interaction but remains unproven.
- Dialog height: `.settings-dialog` uses `height: min(720px, calc(100vh - 80px))`; this gives 720px at 1240x840 and 602px at 862x682. No evidence from source reading alone that this clips the final section.
- Scroll fade: the fade rules exclude a scroll container containing `.popover` or `.modal-backdrop`. This changes the mask only while one is mounted; it does not establish a missing heading or a short scroll range.
- R3's earlier reading still matches current `SettingsPage.tsx`: `THIS_DOCUMENT` is exactly “This document”; `rowsOf` filters by registered tab/reach/draw status; the Writing content places the group after Templates. The 2026-12-13 review found no mismatch or hidden selector. Its stale-bundle check only covered the 0.6.0 `dist` bundle dated Dec 12; this seat has not established the identity of the user's current built app.

No cause is established. No product CSS or settings behavior was changed; do not make a fix until WebKit or the owner's app measurement identifies a cause among the card's suspects.

## Required next measurement and hand-test

In the built Mac app, open a project, open Settings > Writing, and scroll the panel to the very end. Record whether the “This document” heading and `page.toc` row exist in the DOM, the panel's `scrollTop`, `scrollHeight`, and `clientHeight`, and the heading and row `getBoundingClientRect()` top/bottom relative to the panel's visible box. Also report whether the last settings row is reachable by scrolling and any console error. If the heading is absent, capture the rendered Writing groups and identify whether font menus were opened. Do not infer the cause from a screenshot alone.

Mac-only check: Settings > Writing, scroll to the end: “This document” with Type, Page numbers and notes, Contents is there.

## Outstanding

- PASS: `npx tsc -b --pretty false` (exit 0, no output).
- PASS: `npm test -- src/layoutPrimitives.test.ts` (3 passed; no budget raised).
- Run `E2E(tests/my-settings-tabs.spec.ts tests/my-document-fonts.spec.ts)` once in a browser-capable slot and record whether the new Chromium test reproduces.
- Run `WEBKIT(tests/my-settings-tabs.spec.ts)` with the card's measurements, or have the owner perform the Mac measurement above. Then name a cause before any fix.
- Acceptance screenshots: 2560x1415, 1240x840, 862x682, light and dark, Settings > Writing at its end. This seat did not capture them.

## Take-over (w1d-opus-b, Opus, 2026-12-15)
### Progress
- 10:42 Claimed and started T924. Read the card (PLAN-ST.md), the hand-off above and the test it added. The test's diff in `tests/my-settings-tabs.spec.ts` is the hand-off's case "Writing can scroll to the end of This document at compact window sizes"; the `gapUnderStrip` hunk above it in the same file is ST-4's, not this card's.
- Spot-checked the hand-off's step 2 reading against the files: `.settings-dialog` `height: min(720px, calc(100vh - 80px))` (settings-dialog.css:5); the scrolling panel `overflow-y: auto` with `min-height: 0` (settings-page.css:18-19); `container-type: inline-size` on the section (settings-page.css:156). They match.
- Spec additions (step 3): the hand-off's case now prints, at each size, the panel's `scrollTop`, `scrollHeight`, `clientHeight` and the "This document" `h2` and `page.toc` row boxes relative to the panel (`ST1-MEASURE <w>x<h> {...}`), before its expects; new SHOTS case "ST-1 shots: Settings > Writing scrolled to its end at <w> x <h>, light and dark" at 2560 x 1415, 1240 x 840, 862 x 682 and 850 x 600 (`st1-writing-end-<w>-<scheme>.png`). Spec tsc exit 0, no output.
- Slot run queued (log `v7/ST-1-logs/r1.log`): E2E (Chromium) `tests/my-settings-tabs.spec.ts tests/my-document-fonts.spec.ts`, then WEBKIT `tests/browser-identity.spec.ts tests/my-settings-tabs.spec.ts`.
- 11:20 Chromium E2E done (log `v7/ST-1-logs/r1.log`, slot 1 from 05:56, output `v7/ST-1`): `12 failed` / `4 skipped` / `35 passed (17.8m)`, `E2E-EXIT 1`. The 4 skipped are BASELINE's ("MY09b shots 800/1440 light/dark").
  - 9 failures wait 90 s for the "Settings" button at 440 to 900 px wide (`:212` at 850, `:407`/`:416` at 440 and 480, `:440`/`:449` at 520, the two "picture: Settings Appearance and Writing ... 900", and my two new shots at 862 and 850): every error page shows "Show sidebar", i.e. the sidebar that holds Settings is tucked at these widths in the current tree. That is WS-1's tuck (T939); the card WS-17 "The specs the tuck changes" exists for exactly these specs. Not this card's cause.
  - `:503` (the hand-off's test) failed on `toBeInViewport` of the "This document" heading, "viewport ratio 0", after printing `ST1-MEASURE 1240x840 {"scrollTop":2552,"scrollHeight":3005,"clientHeight":453,"h2":{"top":-323,"bottom":-305},"toc":{"top":337,"bottom":369}}`. Read: the heading IS drawn, inside the scroll range (content offset 2552 - 323 = 2229 of 3005), and the last row is in view at the end; the group is taller than the 453 px panel, so at the end its heading has scrolled above the panel's top. The test's expectation was wrong, not the page. Fixed in the spec: at the end, the last row in view and nothing left to scroll; the heading drawn, its top and bottom inside the scroll range, and in view once scrolled to. The shots now open Settings at 1240 x 840 and then set the window size (the WS-17 situation above). Spec tsc exit 0.
  - So in Chromium: NOT reproduced (as the card expected).
- 11:40 WEBKIT done (same log, output `v7/ST-1-wk`, after the spec fix): `Running 46 tests using 2 workers`, `browser: webkit`, `10 failed` / `4 skipped` / `32 passed (15.1m)`, `WK-EXIT 1`; slot released 06:30 `status=0`.
  - The measures (step 3), pasted:
    ```
    ST1-MEASURE 1240x840 {"scrollTop":2552,"scrollHeight":3005,"clientHeight":453,"h2":{"top":-323,"bottom":-305},"toc":{"top":337,"bottom":369}}
    ST1-MEASURE 862x682 {"scrollTop":2724,"scrollHeight":3059,"clientHeight":335,"h2":{"top":-441,"bottom":-423},"toc":{"top":219,"bottom":251}}
    ```
    `✓ 34 tests/my-settings-tabs.spec.ts:503:1 › Writing can scroll to the end of This document at compact window sizes (2.6s)`; `✓ 33 ... Writing ends with This document under three small headings, and its rows still change their setting`.
  - Read: in WebKit too the "This document" heading is drawn (not absent: no render fault) and lies inside the scroll range (content offset 2229 of 3005 and 2283 of 3059: no layout rule pushes it past the end); the last row is in view at the end and nothing is left to scroll. NOT REPRODUCED in WebKit.
  - The 10 WebKit failures: 9 are the tucked-sidebar ones listed for Chromium (WS-17's); 1 is `:220` "Reset shows only on row hover or keyboard focus..." (`toBeFocused` after Tab from a field: received "inactive"): WebKit's Tab does not stop on buttons unless the Mac's keyboard navigation is on, a test-browser difference; it passed in Chromium; not this card's.
- Step 2 reading, my own pass against the measures: (a) font lists: the panel's rows render (the measures and pictures show every row of the group, so nothing in `Dropdown` stops the group from drawing in these browsers; the Mac's hundreds of installed families are not in the test browsers: unknown there); (b) `container-type: inline-size` in a column flex scroller: in WebKit the scroll range is whole (`scrollHeight` holds the heading and the last row); (c) `height: min(720px, calc(100vh - 80px))`: the panel is 453 px at 1240 x 840 and 335 px at 862 x 682 and scrolls to its end; (d) scroll-fade mask: no popover was open; not seen; (e) R3's ruled-out list still holds (the hand-off above).
- One thing the measures show that the card's suspects do not name: the "This document" group is taller than the panel (its heading sits about 330 to 440 px above the panel's top when scrolled to the end), so a writer who scrolls straight to the end sees "Page numbers and notes" and "Contents" but not the "This document" heading itself. Whether that is what the owner saw is UNKNOWN (inferred only).
- Pictures looked at (WebKit, `v7/ST-1-wk/my-settings-tabs-ST-1-shot-*/`): `st1-writing-end-2560-light.png` -- at the end the panel shows "Page numbers and notes" (footer text, number style, body starts at, citation style, note placement, note numbering) and "Contents" (Table of contents, Section headings); the "This document" and "Type" headings are above, scrolled out; `st1-writing-end-862-dark.png` -- the same, from "Body starts at" down to "Section headings". Question "is This document there with Type, Page numbers and notes, Contents": the group is there; at the end only its last two small headings are in view. Chromium pictures exist at 2560 and 1240 (`v7/ST-1/...`); its 862 and 850 ones failed on the tucked sidebar before the spec fix.
- Checks: TSC `npx tsc -b` exit 0; BUDGET `npm test -- src/layoutPrimitives.test.ts` `Tests 3 passed (3)`; spec tsc on `tests/my-settings-tabs.spec.ts` exit 0. E2E/WEBKIT as above. No product file changed.

## Stop (card: "Stop and ask if: the cause is not one of the suspects in step 2"; default "none -- must ask")
- No suspect in step 2 reproduces in Chromium or WebKit; the cause is not named. Blocked on the board with the question below, per the brief.

## For the coordinator
1. ST-1 question (on the board as the block reason): (A) the owner runs the one-off measurement in the built app (the hand-off's "Required next measurement", plus: does "Type" show above "Page numbers and notes" when scrolled up a little?); (B) treat the report as the group's heading scrolling out of view in a group taller than the panel, and open a card for a fix (for example a sticky group heading; a change outside the card's suspects); (C) close ST-1 as not reproduced in Chromium or WebKit, with the Mac-only check line kept.
2. `tests/my-settings-tabs.spec.ts`: 9 cases at 440 to 900 px wide fail on WS-1's tucked sidebar (WS-17's job, w1d-opus-a has it).

Mac-only check: Settings > Writing, scroll to the end: "This document" with Type, Page numbers and notes, Contents is there.

- 12:05 Handed off (Q065 open). Correction: the Chromium run happened before the spec fix, so the corrected `:503` case and the 862/850 shots have passed only in WebKit; Chromium has one measure (1240 x 840, above). A Chromium run of the fixed spec is still owed.

## Close-out (w1d-sonnet-h, 2026-12-15)
### Progress
- Coordinator ruling on Q065: option C. ST-1 is finished as NOT REPRODUCED in Chromium or WebKit, with NO product change. The corrected test in `tests/my-settings-tabs.spec.ts` stays. The Mac-only check line stays for the owner's hand test.
- Chromium run of the fixed spec (the one thing owed). Command: slot run of `npx vite build` then `npm run test:e2e -- tests/my-settings-tabs.spec.ts`, log `node_modules/.cache/personal-word-beta/v7/ST-1-logs/r2.log`, output `v7/ST-1-c2`. Result: `9 failed` / `4 skipped` / `32 passed (14.6m)`, `E2E-EXIT 1`, slot 1 released 09:59:09 `status=0`. The 4 skipped are BASELINE's.
  - Passed in Chromium: `:503` "Writing can scroll to the end of This document at compact window sizes" and `:489`; all four ST-1 shots cases (2560 x 1415, 1240 x 840, 862 x 682, 850 x 600, light and dark).
  - Measures: `ST1-MEASURE 1240x840 {"scrollTop":2552,"scrollHeight":3005,"clientHeight":453,"h2":{"top":-323,"bottom":-305},"toc":{"top":337,"bottom":369}}` and `ST1-MEASURE 862x682 {"scrollTop":2724,"scrollHeight":3059,"clientHeight":335,"h2":{"top":-441,"bottom":-423},"toc":{"top":219,"bottom":251}}` (same as WebKit). Heading drawn and inside the scroll range; last row in view at the end.
- The nine failures are WS-17's (T940), the tucked sidebar (the "Settings" button is not found for 90 s at these widths); not fixed here:
  `:212` at 850 px strip scrolls / keyboard-chosen end tab; `:407` 440 px and `:407` 480 px strip scrolls and fades; `:416` 440 px and `:416` 480 px clicked end tab; `:440` 520 px ArrowRight; `:449` 520 px clicked middle tab; `:582` "picture: Settings Appearance and Writing" light 900 and dark 900.
- TSC: `npx tsc -b --pretty false` exit 0, no output. BUDGET: `npm test -- src/layoutPrimitives.test.ts` `Tests 3 passed (3)`. WEBKIT: see the take-over section above (`10 failed / 4 skipped / 32 passed`, `browser: webkit`; `:503` passed; failures are WS-17's nine plus the `:220` WebKit Tab-key difference).
- Not run again: `tests/my-document-fonts.spec.ts` in Chromium (ran in r1, 12 failures there were all the nine narrow cases plus ST-1's old wrong expectation, fixed since).
- Pictures: `v7/ST-1-c2/*st1-writing-end-<w>-<light|dark>.png` for 2560, 1240, 862, 850 (question: is "This document" with its headings in the scroll range and the last row in view at the end).

Mac-only check: Settings > Writing, scroll to the end: "This document" with Type, Page numbers and notes, Contents is there.
