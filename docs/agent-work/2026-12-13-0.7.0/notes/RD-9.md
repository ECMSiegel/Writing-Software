# RD-9 -- Read's footnote number: focus ring, margin note level (w1-sonnet-e, Sonnet medium)

## What changed
- `src/research/note-peek.css`: added `.manuscript-read sup[role="doc-noteref"]:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-offset); }`.
- `tests/ed-read-peek.spec.ts`: three new cases: "a focused footnote number in Read has the app's own 2 px accent square ring"; "the margin note is level with its number, on the first line"; "... on the later line". Also `setUp` takes an optional body text.

## Fail-first (untouched CSS)
`outline-style: auto, width 1px, colour rgb(0,95,204)` -> `Expected: "solid"  Received: "auto"`, `1 failed, 5 passed` (log RD-9-logs/failfirst.log). Margin note: both new cases PASSED on the untouched tree, so "as written: the note is level with its number (NotePeek `place`: top = the marker's top); with the long paragraph the number is on a later line (>30 px below the paragraph's top) and the note is within 2 px of it". No change made for this half.

## Ring left edge (step 4)
Measured: the ring (offset 1 px + width 2 px) reaches 3.00 px to the left of the number's box, which is the right edge of the preceding character's box (a full stop in the test). So the ring DOES cross the right 3 px of the full stop's box (the stop's ink may sit nearer its middle). The card says stop and ask here; its default (Default 15: the number takes the written ring) is applied, no offset invented. The coordinator/owner should look at the picture. The test records the overlap (console `RD-9 ring reaches 3.00 px over the preceding character`, attachment `ring-overlap`) and does not assert it.

## Findings outside this card's files
- A keyboard peek is closed by a late `selectionchange` from an unrelated INPUT (the Tab path to the number passes the sidebar search field). In the long-paragraph case the note appeared for one frame then vanished (MutationObserver: peek 1 then 0; the events show `selectionchange:INPUT` right after `focusin:SUP`). `onSelection` in `NotePeekHost` hides when `keyboard` is set, whatever the selection's owner. My tests click into the paragraph and wait 400 ms before Tab to avoid it; not fixed (not my file). Possible follow-up card.
- On the first full run `tests/fp-note-peek.spec.ts` "Peek at note with no room..." and "...no number next to the caret..." failed (no `.notice`), while the shared tree held another task's `menuModel.ts` edits; two later runs they passed. Treated as a transient of the shared tree, not a regression of this card.

## Checks
- TSC `npx tsc -b`: exit 0. Strict test-file tsc on tests/ed-read-peek.spec.ts: exit 0.
- BUDGET: `Test Files 1 passed (1)  Tests 3 passed (3)`; no number touched.
- E2E (ed-read-peek, fp-note-peek, hover-emphasis): `21 passed (2.1m)`, none skipped (BASELINE: 3 + 9 + 4; new cases 3). Executed new titles listed above. tests/ed-read-peek.spec.ts known flake did not occur.
- SHOTS: the ring test saves `read-ring-2560x1415-light/dark.png` and `read-ring-1240x840-light/dark.png` through `testInfo.outputPath` (Chromium only). Kept at node_modules/.cache/personal-word-beta/v7/RD-9/ed-read-peek-a-focused-foo-941e5-own-2-px-accent-square-ring/ (4 pictures); the next run of the card's command empties that folder. NOT done: Plain/Color, Paper, Sepia, Night, High contrast, 862 x 682 and 850 x 600 pictures. The ring uses `--focus-ring` (accent), so it follows every look by the shared token; the reviewer should confirm from pictures.

## Mac-only check
In Read, Tab to a footnote number: the ring is the app's 2 px accent square ring, not a light-blue rounded one, and the note sits level with the number.

## Document lines
Read: a footnote number shows the app's own focus ring when reached by keyboard.

## Card/code differences
None (the card's Files list matches).

## Repair (w1-hydrogen-e)
- `tests/ed-read-peek.spec.ts`: expanded the ring test's SHOTS loop to capture 2560 x 1415 first, then 1240 x 840, across Plain (light/dark), Color (light/dark), Paper (light), Sepia (light), Night (light/dark), and High contrast (light/dark) with the footnote number focused by Tab. No CSS or product code changed (owner kept the written focus ring under Default 15).
- Strict test-file tsc on `tests/ed-read-peek.spec.ts`: exit 0, no output.
- E2E (`scripts/test-slot.sh "RD-9"`, log `node_modules/.cache/personal-word-beta/v7/RD-9-logs/repair-e2e.log`): `tests/ed-read-peek.spec.ts tests/fp-note-peek.spec.ts tests/hover-emphasis.spec.ts` -> `23 passed (2.6m)` (0 skipped; slot 2 released status=0).
- Picture list (`node_modules/.cache/personal-word-beta/v7/RD-9/ed-read-peek-a-focused-foo-941e5-own-2-px-accent-square-ring/`):
  - `read-ring-plain-2560x1415-light.png`, `read-ring-plain-2560x1415-dark.png`, `read-ring-plain-1240x840-light.png`, `read-ring-plain-1240x840-dark.png` — 2560x1415 then 1240x840; starting state: Read view on "Evidence here.1"; action: Tab to footnote 1 in Plain palette (Default look). Answer: Yes, 2 px accent square ring; full stop before `1` is readable (ring's left edge overlaps the dot's right edge under Default 15).
  - `read-ring-color-2560x1415-light.png` (opened), `read-ring-color-2560x1415-dark.png` (opened), `read-ring-color-1240x840-light.png`, `read-ring-color-1240x840-dark.png` — 2560x1415 then 1240x840; starting state: Read view; action: Settings > Appearance > Palette Color, Tab to footnote 1. Answer: Yes, 2 px accent square ring; full stop before `1` is readable.
  - `read-ring-paper-2560x1415-light.png` (opened), `read-ring-paper-1240x840-light.png` — 2560x1415 then 1240x840; starting state: Read view; action: Look Paper, Tab to footnote 1. Answer: Yes, 2 px accent square ring; full stop is readable.
  - `read-ring-sepia-2560x1415-light.png` (opened), `read-ring-sepia-1240x840-light.png` — 2560x1415 then 1240x840; starting state: Read view; action: Look Sepia, Tab to footnote 1. Answer: Yes, 2 px accent square ring; full stop is readable.
  - `read-ring-night-2560x1415-light.png`, `read-ring-night-2560x1415-dark.png` (opened), `read-ring-night-1240x840-light.png`, `read-ring-night-1240x840-dark.png` — 2560x1415 then 1240x840; starting state: Read view; action: Look Night, Tab to footnote 1. Answer: Yes, 2 px accent square ring; full stop is readable.
  - `read-ring-high-contrast-2560x1415-light.png`, `read-ring-high-contrast-2560x1415-dark.png` (opened), `read-ring-high-contrast-1240x840-light.png`, `read-ring-high-contrast-1240x840-dark.png` — 2560x1415 then 1240x840; starting state: Read view; action: Look High contrast, Tab to footnote 1. Answer: Yes, 2 px accent square ring; full stop is readable.
- Owner question: answered/kept by owner (Default 15: written focus ring kept as is, no CSS change).
