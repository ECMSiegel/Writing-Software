# SB-8 -- A cut section, fragment or source name in the sidebar shows whole in the shared tip

Task: T1006 | Worker: w2-sonnet-a | State: CLAIMED (Chromium only; not the Mac app).

## What changed
- `src/components/ProjectSidebar.tsx`: the title `<span>` of the section/fragment rows and of `collectionRow` (fragments, Research sources, Bibliography, Comments, History rows) is wrapped in `<OverflowTip label={title} rowFocus>`; class and text untouched; one import added.
- `tests/sb-row-tip.spec.ts` (new), 1240 x 840: cases (a), (b), (c), (d), (e), (f), (g), (g2), (h) of the card and a pictures case.
  (d) builds its own edge title in the page from the measured widths at rest and with the row hovered (canvas measure of the span's font), so no number is typed in.

## Card says / code says
- (e) "a second Escape does what it does today": asserted only that after one Escape the tip is gone, focus stays and nothing opens (a second Escape's effect is unchanged code, not tested).
- Sources in the sidebar are named "<author> -- <title>"; (g2) finds the row by the title text and compares the tip to the row's own text.

## Fail-first
Wrappers taken out of the src file (announced on the board; restored byte-identical, cmp; second removal ran while waiting for a slot, restored 12:04 UTC), `v7/SB-8-logs/failfirst2.log`: 9 of 10 fail ((a), (b), (d), (e), (f), (g), (g2), (h), pictures: no `role="tooltip"`); (c) passes, as it must. (The first doctored run, `failfirst.log`, had (g) and (g2) failing on my own test bug (ArrowDown on the last row); fixed and re-shown in `failfirst2.log`.)

## Checks (logs in node_modules/.cache/personal-word-beta/v7/SB-8-logs/)
- `npx tsc -b`: no output. Test tsc of sb-row-tip: no output.
- BUDGET `src/layoutPrimitives.test.ts`: `Tests  3 passed (3)`. GUARDS: `Tests  33 passed (33)`. RATCHET `src/fileSize.test.ts`: `Tests  2 passed (2)`. No budget number changed.
- E2E card command on final code, clean build (`final.log`): `4 skipped` / `99 passed (1.6m)`, 0 failed. The 4 skips are the sidebar-context-menu screenshot-gated cases (the same family that skipped in KB-17's run). New spec alone: `run2.log` `10 passed (49.7s)`.
- New case titles: "(a) arrowing onto a cut section row ...", "(b) resting the pointer ...", "(c) a short row shows no tip ...", "(d) a name that fits at rest but is cut once ...", "(e) Escape hides the tip ...", "(f) a tip shows only while the title span is cut", "(g) a cut fragment row ...", "(g2) a cut source row in the sidebar ...", "(h) after the tip hides ...", "pictures: the second long row ...".

## Pictures
`node_modules/.cache/personal-word-beta/v7/SB-8/sb-row-tip-pictures-*/tip-<light|dark>-<Plain|Color>-<keys|pointer>.png`, 1240 x 840 (the card names no other size): 8 pictures. Start: Long 1, Long 2, Notes (open), a long fragment, a long source. Action: Tab into the section, Home, Down x3 (second long row, keys); then pointer resting on it. Question: can you read the whole name, and tell the two long names apart? Looked at dark Color keys: the tip shows the whole second name, the row has the ring, the open row stays Notes. The tip is drawn under the focused row and covers the row below it (the shared tip's placement, WS-4).

## Mac-only check
In the built app: arrow onto a cut section name: the whole name appears at once, Escape hides it and keeps focus; rest the pointer on one: it appears after a short pause.

## Document lines
None.

## Repair (rejection by w2-rev-d; case (e) and the 300 ms checks; no app code changed)
1. What one Escape on a focused sidebar row does without the tip (run, not guessed; case (e) first half, row "Notes" is not cut so no tip): `useClearPicksOnEscape` clears the picked rows. The unpinned-sidebar hide did not happen in this setup (probe: shell stayed `is-pinned is-revealed` after both Escapes).
2. (e) now: pick Notes (Shift+Enter), Escape with no tip -> picks 0. Then pick again, ArrowUp onto the cut second long row (tip shows), Escape #1: tip gone, focus stays, picks still 1, open section and title unchanged; Escape #2: picks 0, focus stays.
3. Doctored copy where the tip takes the Escapes (src/components/OverflowTip.tsx edited 12:11:52 to 12:12:26 UTC: Escape listener always on, announced, restored, cmp identical), `v7/SB-8-logs/doctored_e.log`: `(e)` fails, `Expected: 0  Received: 1` (picks not cleared); `1 failed`. Note: that doctoring swallows every Escape, so it fails at the first (no-tip) step of (e), not only the second.
4. Whole new spec on clean build, unmodified code (`repair1.log`): `10 passed (41.6s)`.
5. The "no tip yet" checks in (b), (g), (g2) (and (f)) now wait 300 ms before asserting none.
