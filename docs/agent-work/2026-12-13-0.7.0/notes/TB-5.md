# TB-5 -- The width table says what the bar measures at 1440 (measure, then correct)

Task: T932 | Worker: w1d-sonnet-g | State: CLAIMED.

## What changed
Only `tests/tb-bar-width.spec.ts` (new, one case): at 2560 x 1415 it reads the bar's content width in Page view and in Continuous view (`formatBarContentWidth`), then for each window width 1440, 1280, 1240, 1180, 1100, 1040, 980, 920, 862 reads which groups folded into More (a group is "in More" when its fingerprint, the names of its controls, is missing from the bar), asserts they are exactly the first n of the fold order (outline, colour, align, view, aids, setup, spacing, indent, insert, lists, link, size, font, paragraph, zoom, marks; marks last per TB-4), that a narrower window with the sidebar shown never folds fewer, that the whole bar does not fit at 1440 with the sidebar (stop-and-ask case), and finds the window width where the first fold appears. No `src` change.

## Measures (run log node_modules/.cache/personal-word-beta/v7/TB-5-logs/run.log, "TB-5 r4"; slot 2)
`formatBarContentWidth` at 2560 x 1415: Page view 1260 px, Continuous 1260 px (difference 0; the 40 px stop-and-ask is not met), 18 groups, hasMore false.
Window height 900, one pane, sidebar shown at 270 px unless it tucks away (WS-1: it does below about 1,000 px):

| window | sidebar | bar room | More holds (first folded first) |
|---|---|---|---|
| 1440 | 270 px | 1122 px | outline (Headings), colour (Text colour), align (Alignment), view (Page view) |
| 1280 | 270 px | 962 px | + aids, setup, spacing |
| 1240 | 270 px | 922 px | + indent |
| 1180 | 270 px | 862 px | + insert |
| 1100 | 270 px | 782 px | + lists |
| 1040 | 270 px | 722 px | + link |
| 980 | tucked away | 932 px | outline, colour, align, view, aids, setup, spacing, indent |
| 920 | tucked away | 872 px | + insert |
| 862 | tucked away | 814 px | + lists |

(Each "+" row lists the previous row's groups first, exactly as the log prints them: e.g. 1280 is "outline, colour, align, view, aids, setup, spacing".) Bar room = window - 270 sidebar - 48 (the bar's two paddings) with the sidebar shown.
Where the first fold appears, narrowing in 6 px steps with the sidebar shown: `nothing folds down to a window of about 1532 px ... the first fold is at 1526 px`. So the whole bar needs about 1,214 px of room (1532 - 270 - 48), which is the card's "about 1,215", and more than the 1,122 px at 1440: the bar is right, the written table is wrong (default TB-D7). Note `formatBarContentWidth` says 1260, 46 px more than the 1,214 the bar's own fit needs; the difference is unexplained (the helper sums group widths plus gaps plus paddings; fitToolbar's fit works at about 1,214), so the 1,260 is the baseline measure, not the fit threshold.
No fold at 1440 would be a bug in the bar; it folds 4 groups, so that case did not arise.

## Fail-first (a measurement card; the card allows a doctored copy)
`TB5_DOCTOR=1` makes the spec expect `marks` at rank 9 instead of 14. Same slot run, after the real run:
```
✘ tb-bar-width.spec.ts › the formatting bar's width and what folds into More from 1440 down to 862
  Error: expect(received).toEqual(expected) // deep equality
    "indent",
  - "marks",
  + "insert",
  tb-bar-width.spec.ts:93  expect(folded).toEqual(EXPECTED.slice(0, folded.length));
  1 failed
```
The real run: `1 passed (16.9s)`. I doctored the spec's expected list, not `src/toolbar/groups/marks.tsx` (not mine); marks never folds in the measured range, so this shows the order assertion can fail (at the 1180 px step, where insert is the ninth to fold), not that marks moved.

## Checks
- `npx tsc -b` -> exit 0, no output.
- Spec TSC (brief's long command, tests/tb-bar-width.spec.ts) -> exit 0, no output.
- E2E: `scripts/test-slot.sh "TB-5 r4" ...` -> `1 passed (16.9s)` (tests/tb-bar-width.spec.ts: the one case "the formatting bar's width and what folds into More from 1440 down to 862"; nothing skipped). New spec, no BASELINE row.

## Mac-only check
Resize the real Writing Software window to 1440 px wide with the sidebar open: Headings, Text colour, Alignment and Page view are in More; widen it to about 1,540 px: nothing is.

## Document lines (replace the table in design-system.md "Toolbar"; FIN-1 reads this)
Measured with the sidebar shown at 270 px, one pane:

| Window | Bar room with the sidebar shown | In More |
|---|---|---|
| 1440 | 1,122 px | Headings, Text colour, Alignment, Page view |
| 1280 | 962 px | those four, Focus mode and the other aids, Page setup, Spacing |
| 1240 | 922 px | and Indent |
| 1180 | 862 px | and Insert |
| 1100 | 782 px | and Lists |
| 1040 | 722 px | and Link |
| 980 and 920 and 862 | the sidebar tucks away: 932, 872, 814 px | as 1240, 1180, 1100 |

"At 1440 with the sidebar open, Headings, Text colour, Alignment and Page view are in More; with the sidebar hidden (the whole bar then needs about 1,270 px: 1,214 plus the 48 px of padding, inferred, not measured), or on a window of about 1,540 px or more with the sidebar open (measured: 1,532), nothing is."
