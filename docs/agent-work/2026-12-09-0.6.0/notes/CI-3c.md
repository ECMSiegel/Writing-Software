# CI-3c -- Enter on a focused Align row did nothing (my-toolbar-more:49) (T790, fu3-c)

Verdict: **TEST race** at real speed (one frame). A product hardening is offered to the coordinator (below), not made.
No product code changed. CLAIMED, not VERIFIED.

## Cause, in plain words
When the Align menu opens, it moves focus to its checked row (Align left in a new document) on the NEXT animation
frame: `src/toolbar/groups/align.tsx:39`, `openMenu` = `setOpen(true); requestAnimationFrame(() => <checked row>.focus())`.
The test pressed Enter on the Align button, then at once `.focus()`ed "Align right" and pressed Enter. When that frame
came late (a busy runner), it landed between the test's `.focus()` and its Enter: focus jumped back to "Align left",
and Enter ran Align left -- already the alignment, so nothing changed, and "Align right" stayed `aria-checked="false"`.

## Evidence
- Runner (`v6/CI3-logs/run1-plain.txt:2853-2919`, `run2-plain.txt:4921-4946`; part 3, not part 2): every failing try
  stops at line 58, `toHaveAttribute("aria-checked","true")`, Received "false", 14 resolutions -- never in `openMore`
  (line 13) or at line 54. So after the second Enter the More menu was CLOSED (line 56's `openMore` opened it), which
  only an Align row's `onClick` does (`setPanel(null)`, align.tsx:104). Enter on the trigger, the popover or the body
  would have left More open and line 56's click would have toggled it shut. So a row ran, and it was not Align right.
  Which row, and why the frame came late on the runner, is inferred (no trace: the test passed on a retry).
- Code read: `PanelButton` focuses the More popover in a `useEffect` on `open` (`src/editor/ToolbarControls.tsx:81`);
  under React 19 a discrete (click) update flushes its passive effects at the end of that commit, and `usePresence`
  mounts the popover in the same render, so More's own focus is in place before `openMore`'s `toBeVisible` returns.
  Lines 51-52 and 62-63 (focus a More row, Enter) are therefore not exposed. The Escape pairs (37-38, 59-60) are
  handled by the Align menu's capture-phase document listener (align.tsx:26-35), which does not depend on focus.
- Probe (temporary test, removed; `v6/CI-3c-logs/failfirst.log`): time from the Enter keydown to `focusin` on the
  checked row, 4 samples per setting per repeat, 3 repeats x 2 Reduce Motion settings, on a Mac busy with the other slot:
  CPU 1x **4-37 ms** (24 samples) -- one frame; simulated CPU throttle 4x **up to 183 ms**; 8x **up to 462 ms**.

## Ruling (product or test)
By the card's rule (a window a person could hit, over about 100 ms) this is a **test race**: at real speed the window
is one frame (under 40 ms). Only under a simulated 4x-8x slower CPU does it pass 100 ms. Told the coordinator at once
(message #3432). What a person's key in that window would do (read from code, not run): an arrow on the Align trigger
inside More is ignored by Align (align.tsx:69) and goes to the More menu; Enter would toggle the Align menu shut.
**Coordinator to decide:** harden `align.tsx` by focusing the checked row in a layout effect on open instead of on the
next frame (closes the window entirely). I did not touch `align.tsx`.

## What changed
`tests/my-toolbar-more.spec.ts`, the "pressing Enter on More-menu buttons works" test only (both Reduce Motion
describes): after Enter on Align, wait until the menu's own focus is on its checked row ("Align left"
`toBeFocused`), then ArrowDown twice as a keyboard user does, `expect` "Align right" `toBeFocused`, then Enter. No
blind wait, no raised timeout, nothing skipped.

## Fail-first (doctored ordering)
A plain timed frame delay does not reproduce it (focus and Enter both land inside the delay, Enter hits Align right),
so the doctoring holds the ORDER: a temporary hook in the spec (`holdFramesTEMPCI3C`, armed just before the first
Enter) held every `requestAnimationFrame` callback until focus landed on an unchecked Align row (released in a
microtask, so before the test's next key) or 300 ms passed, and logged the focused element at each key. Removed by
hand afterwards: `grep -nE "TEMP-CI3C|holdFrames|__ci3c|__gap" tests/my-toolbar-more.spec.ts` prints nothing;
`git diff` shows the one hunk above. Run `CI=1 --workers 1 --retries 0 --repeat-each 3 --trace retain-on-failure`
(`v6/CI-3c-logs/failfirst.log`):
- Old test (exact copy + hook): **6 of 6 FAILED** (3 per Reduce Motion setting), each with the runner's message:
  `Expected: "true"  Received: "false"` at `toHaveAttribute("aria-checked", "true")` on "Align right". Key log, every try:
  `keydown Enter on "Align"`, `release 2 frame(s) (focusin); focus before "Align right"`,
  `after release focus "Align left"`, `keydown Enter on "Align left"`.
- Fixed test + the same hook: **6 of 6 passed**. Key log: `release 1 frame(s) (300 ms)`, `after release focus
  "Align left"`, `keydown ArrowDown on "Align left"`, `keydown ArrowDown on "Align center"`, `keydown Enter on "Align right"`.

## Checks
- Repeats (`v6/CI-3c-logs/repeats.log`, `CI=1 --workers 1 --retries 0 --trace retain-on-failure`, as GitHub):
  the fixed test alone (`-g "pressing Enter"`) `--repeat-each 30`, both Reduce Motion settings: **60 passed (5.4m)**;
  the whole file in order `--repeat-each 3`: **24 passed (1.4m)** (8 tests x 3). Nothing failed, nothing skipped,
  undoctored. This Mac never reproduced the runner's failure undoctored; the doctored run above is what shows the
  fix holds when the menu's frame comes late.
- TSC: `npx tsc -b` exit 0 (`v6/CI-3c-logs/guards.log`). Note: `tsconfig.json` does not include `tests/`, so this
  says nothing about the spec; the Playwright runs above are what show the spec compiles.
- GUARDS: 3 files, 33 tests passed (`guards.log`).

## Card step 3 (same race elsewhere)
- `tests/my-format.spec.ts` Align keyboard tests (:148 Home/End/Tab, :162 ArrowDown/ArrowUp on the trigger) already
  wait for the menu's own focus with `toBeFocused` before any key: clean. `pickAlign`/`expectAlign` click rows: not
  focus-dependent.
- For the coordinator (not fixed, other files): `tests/my-appearance.spec.ts:212` focuses the context menu's
  "Custom colour" row right after a right-click and presses Enter -- same shape; whether `ContextMenu` moves focus on
  a later frame was not checked. `src/` places that focus something inside a `requestAnimationFrame` callback (the
  product side of this pattern; each a candidate for the sweep): `src/App.tsx:259`, `src/components/CommandPalette.tsx:72`,
  `src/components/ProjectLibrary.tsx:274, 1021, 1201`, `src/export/ExportMenu.tsx:103`, `src/library/Outline.tsx:255`,
  `src/research/CitationCard.tsx:81`, `src/settings/FooterItemsList.tsx:39, 47`, `src/toolbar/CustomiseToolbar.tsx:79`,
  `src/toolbar/groups/align.tsx:39`.

## Mac-only check
None for the product (no product change). For the hand-test sheet (already holds): in the Mac app, at a width where
Align sits in More formatting, open More, Tab to Align, press Enter, then Down Down Enter: the paragraph is right-aligned
and reopening Align shows "Align right" checked.

## Document lines
None.
