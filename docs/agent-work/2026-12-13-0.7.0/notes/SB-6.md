# SB-6 -- The bottom rows' open look, measured (w1-sonnet-e, Sonnet medium)

## What changed
Created `tests/sb-bottom-open.spec.ts` (two tests, Plain and Color). No product code changed. Result: the look is as written.

## Readings (1440 x 900, light, pointer at (0,0), focus blurred; text = rgb(36,36,40), muted = rgb(108,108,116), Color tint = rgb(0,98,205))
| palette | row | rest (weight, colour, text-shadow) | open (weight, colour, text-shadow) |
|---|---|---|---|
| Plain | read | 500, text, none | 600, text, none |
| Plain | comments | 500, text, none | 600, text, none |
| Plain | history | 500, text, none | 600, text, none |
| Plain | settings | 500, text, none | popover open: 500, text, none |
| Color | read | 500, text, none | 600, tint rgb(0,98,205), none |
| Color | comments | 500, text, none | 600, tint, none |
| Color | history | 500, text, none | 600, tint, none |
| Color | settings | 500, text, none | popover open: 500, text, none |
No `data-open` on any bottom group in any reading. The 478-against-435 ink is the written 500 to 600 step.

## Fail-first
n/a (measures a written look). Shown to fail by editing the expected open weight to "700" in the spec (the card said scratch copy; Playwright only runs files under tests/, so the registered file itself was edited and put back by hand, verified identical to the good copy): `Expected: "700"  Received: "600"` for both palettes, `2 failed`, exit 1 (log SB-6-logs/e2e-failfirst.log). The passing run came first, the failing run second; the file now holds "600".

## Checks
- TSC `npx tsc -b`: exit 0, no output.
- Test-file TSC (strict flags of the brief) on tests/sb-bottom-open.spec.ts: exit 0, no output.
- GUARDS: `Test Files 3 passed (3)  Tests 33 passed (33)`.
- E2E: `2 passed (30.7s)`; executed: "bottom rows keep their own open look (plain)", "... (color)"; skipped none (new spec; at least 2 tests).

## Mac-only check
In the Mac app, click Read, Comments and History in turn in both palettes: the open row is semibold, normal text colour in Plain, blue in Color, no glow. With Settings open its row looks the same as at rest.

## Document lines
A bottom row whose page is open is drawn semibold in the normal text colour (in the tint in Color). That is its own look; it is not the lit state of the three sections.

## Card/code differences
None.
