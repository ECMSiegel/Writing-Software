# MY29b (T427): Image caption and resize repairs

## Changes

- PDF caption room now reserves 12 pt plus two full body line heights. The PDF text wrapper uses the body size as the line height even though the caption run is one point smaller.
- The full-height PDF regression uses a 648 pt page area and a caption that the real text wrapper breaks into two lines.
- Image dragging uses `totalZoom` and `reportsUnzoomedRects` from the shared floating-layout helpers. When WebKit reports the image rectangle in unzoomed coordinates, pointer travel is divided by the element's total CSS zoom.
- Keyboard resizing uses the node's stored width when the image cannot load and has no measurable width. If neither width exists, the shortcut does nothing.

## Verification

- Fail-first: before the fixes, `npx vitest run src/editor/media.test.ts -t 'pointer travel|stored image width|two-line caption' --reporter=dot` failed all three checks. The caption failure showed one caption line on the image page instead of two; the helper checks failed because the resize scale and stored-width fallback were absent.
- Pass: `npx vitest run src/editor/media.test.ts --reporter=dot` -- 1 file, 30 tests passed.
- Pass: `npx tsc -b --pretty false` -- exit 0.
- Pass: `git diff --check -- src/export/document/images.ts src/editor/media.ts src/editor/media.test.ts` -- no whitespace errors.
- Pass: `PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/my-images.spec.ts --trace off --output node_modules/.cache/personal-word-beta/T427-out` -- 5 tests passed, including the 150% zoom drag and light/dark screenshot cases. The preview loaded the fresh `dist` assets. The first sandboxed attempt was blocked with `listen EPERM`; the successful retry used the approved local-network escalation.
- Broader affected check: `npx vitest run src/editor/media.test.ts src/export/document.test.ts --reporter=dot` passed all 30 media tests but failed one unrelated endnotes-order test in `src/export/document.test.ts:498`. Re-running `npx vitest run src/export/document.test.ts --reporter=dot` alone reproduced the same failure: `all.indexOf("Endnotes")` is `-1`. That file is outside T427 ownership and was left unchanged.

## Not exercised

- The Playwright run used Chromium, not native macOS WebKit. The 150% drag check confirms the built preview behavior in Chromium; native WebKit event coordinates remain unexercised.
- `npx vite build --outDir dist` emitted fresh assets, and the preview loaded them successfully, but the build command's exit code was not captured when the foreground call yielded after 30 seconds. The browser run is verified; a standalone successful build exit is not.

## Opus audit, 2026-12-01
Verdict: FAIL (one required change). Scratch files: node_modules/.cache/personal-word-beta/T427-audit/.

Checked and fine:
- F2: the 648 pt test fails with the old room (12 + (bodySize - 1) * lineSpacing * 2): scratch copy images.old.ts through vitest.old.mts, "expected ... to have a length of 2 but got 1". The same plugin with the new formula (images.ctrl.ts) passes, so the failure is the formula, not the harness.
- F3: the drag uses totalZoom and reportsUnzoomedRects from src/components/floating.ts (media.ts pointerdown). Checked by reading and the helper unit test only; native WebKit is NOT proven (no native run).
- F4: the keyboard step uses imageResizeStartWidth(picture.offsetWidth, stored width); a missing file hides the img (offsetWidth 0), so the stored width is used. Read and helper unit test only; no browser test covers a missing file.
- No-caption exports: hasCaption false keeps the old scale and adds no fields. `npx vitest run src/editor/media.test.ts src/export`: 252 passed, 1 failed (document.test.ts:498 endnotes order). That failure also happens with the old caption room (vitest.old.mts), so T427 did not cause it (T374 area).
- tests/my-images.spec.ts in slot 1, fresh `npx vite build --outDir "$PW_OUTDIR"`: 5 passed (21.8s) (node_modules/.cache/personal-word-beta/T426-audit/r3-T427-images.log).

Required change:
1. src/export/document/images.ts:14. The room is an exact fit: image line (h + 12) plus two caption lines (bodySize * lineSpacing each) adds up to the page's text height exactly. paginate (src/export/pdf/geometry.ts) adds the line heights one by one, and floating-point rounding pushes the sum just past the page height for some settings, so the caption's second line still moves to the next page. Reproduce: `npx vitest run --config node_modules/.cache/personal-word-beta/T427-audit/vitest.sweepctrl.mts`, which sweeps font size, line spacing and margins on Letter with captions of several lengths: 75 of 700 two-line cases fail, for example 11 pt / 1.2 spacing / 1 in margins, 13 pt / 1.15 / 1 in, 14 pt / 1.8 / 1 in (sweep.out lists all; "needed" equals the page height, "over" is 0, it is only rounding). Fix: give the room a little slack, for example `12 + bodySize * lineSpacing * 2 + 1` (with +1 the same sweep has 0 failures: vitest.sweepslack.mts). Add a unit case in src/editor/media.test.ts next to the 648 test with 11 pt, line spacing 1.2 and a two-line caption (it must fail before the fix).

Notes (not blocking):
- The 648 test still passes with keepNext removed (images.nokeep.ts): a page-tall image always starts a new page, so it never tests keepNext. keepNext is covered only by the synthetic paginate test and the block test.
- The older test "a captioned image keeps room..." still uses fontSize - 1 for the room (weaker than the code).
- A two-line caption under an image placed mid-page can still lose its second line: keepNext looks only one line ahead (geometry.ts:52-54, not a T427 path).
- Follow-up outside T427: src/export/document/index.ts:106-107 computes textWidth/textHeight from marginInches, while the PDF uses exportMargins(s) (four-side margins). With four-side margins larger than marginInches a page-tall captioned image can still overflow.
- Follow-up: the drag start still uses raw img.offsetWidth, 0 when the file is missing (keyboard was fixed, drag was not asked).
