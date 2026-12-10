# CB-5 -- "Delete now" question on one line; Words column lines up (T597)

Worker: wk-CB-5 (haiku, low). Status: finished by wk-CB-5b (sonnet), in review. The "Handoff" section below is history.

## What changed
- `src/library/Trash.tsx`: the question text is now `Send to the Mac's Trash?`; the name cell gets `title={item.title}` (full title on hover).
- `src/library/trash.css`: `.trash-name` drops `overflow-wrap: anywhere` and uses `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`.
- New test `tests/cb-trash-look.spec.ts` (four tests: height and Words alignment, at 900 and 1280 px; screenshots through `testInfo.outputPath`).

## Fail-first (untouched tree)
Log: `node_modules/.cache/personal-word-beta/v6/CB-5-logs/fail-first.log`
- Row height: before 49, after "Delete now" asked 65 (both widths fail). The row grows when the question wraps.
- Words alignment: heading right edge 12.6 px right of the number's right edge (both widths fail).

## After the step 2 fix
Log: `node_modules/.cache/personal-word-beta/v6/CB-5-logs/after-fix.log`
- Row height test: PASSES at 900 and 1280 px (the wrap is gone).
- Words alignment test: still FAILS at both widths, 12.6 px off. Measured:
  - 900 px: heading text right 521.84, number text right 509.25; item action buttons 82 px wide, right edges 603 and 697.
  - 1280 px: heading 711.84, number 699.25; actions 82 px, right edges 793 and 887.
- Gap between the two action buttons is 12 px (`gap-3`). The offset is exactly one gap, so the heading row appears to be one gap further right than the item rows. Cause not yet found.

## Card says / code says
- Card step 3 says the heading and number cells "do not share" an inline-size; the code says both use the same `.trash-words` rule (`inline-size: 7ch; text-align: end`). Both already match, so the cause is elsewhere (likely the header row's empty action spans or its gap; not confirmed).

## Handoff
- Done: step 1 (fail-first) and step 2 (question text, title, ellipsis). Height fixed and verified in Chromium.
- Next action: measure the header row's child rects (`.trash-head > *`) against an item row's children, same width, in the same test run, then fix the one that differs. Do not change `inline-size` on the number cells until that is known.
- Files: `src/library/Trash.tsx`, `src/library/trash.css`, `tests/cb-trash-look.spec.ts`, this notes file.
- Do not redo: the fail-first run; the title and ellipsis change.
- Not yet done: the light and dark screenshots are written by the test but not yet listed here; the Acceptance check (TSC, `my-trash-open`, `my-projects-extras`, `my-trash-sweep`, BUDGET, GUARDS) has not been run.
- Mac-only check: owner reopens Recently deleted with a long title, presses "Delete now" and checks the row does not grow, and that the Words heading sits over its numbers.

## Finish (wk-CB-5b)
- Real cause: `.trash-act` is `inline-size: 10ch`. In item rows it is a `<button>` (button font size, larger); in the heading row it is an empty `<span>` at `--type-small`. Same `ch`, different font, so the two action columns differed by about 6.3 px each (12.6 px for two) and the heading row's Words column sat that far right. Card step 3's premise (heading/number cells differ) was wrong; the numbers' cell was never the problem.
- Fix: `src/library/trash.css`, `.trash-act` gets `font-size: var(--type-small)` (buttons and heading spans now size `10ch` alike). No margin, padding, gap or height added; layoutBudget untouched.
- Card says / code says: card step 3 "give the heading and number cell the same inline-size" -- code already had that.
- Checks (log `node_modules/.cache/personal-word-beta/v6/CB-5b-logs/run.log`): E2E cb-trash-look + my-trash-open + my-projects-extras + my-trash-sweep: 11 passed (the Words test, failing before at 900 and 1280, now passes). TSC clean. BUDGET + GUARDS (layoutPrimitives, nativeControls, testEvidence, productName): 36 passed.
- Screenshots (under `node_modules/.cache/personal-word-beta/v6/CB-5/cb-trash-look-*/`): trash-rest-{900,1280}-{light,dark}.png, trash-asking-{900,1280}-{light,dark}.png.
- Mac-only check: reopen Recently deleted with a long title, press Delete now: row does not grow; Words heading sits over its numbers; Restore/Delete buttons' text is now the small size.
- Document lines: none.
