# RS-2 -- A click or Enter on a rail line opens that source (T956)
Worker: w1d-opus-s (Opus). State: CLAIMED (Chromium only).

## What changed
- `src/research/useResearchRail.ts`: the hook takes a second argument, `useResearchRail(body, openSource: (id: string) => void)`. `onActivate` reads `behavior` as before (auto for a key press, `event.detail === 0`, and under Reduce Motion; smooth otherwise), calls `openSource(row.id)` first, then scrolls the row into view (`block: "start"`) in `requestAnimationFrame`, because the row grows when its source opens.
- `src/research/ResearchPanel.tsx`: it passes `(id) => { if (sourceIds.includes(id)) setOpenId(id); }`, which sets and never toggles, so another open source closes as it would on a row click. Footnote, note, group and "From this folder" lines (their ids are not source ids) only scroll. The `useResearchRail` call moved below `sourceIds` so it can read them.
- `tests/rs-rail-open.spec.ts` (new, 5 cases), run at 1240 x 600 so six closed sources overflow and the rail shows. The Notes case runs at 1240 x 840.

## Specs found
None.

## New cases
1. a click on source 4's rail line opens it and shows it inside the body
2. from the end of the body, a click on source 4's line opens it and scrolls back to it
3. with source 2 open, a click on source 4's line opens 4 and closes 2, as a row click would (it also clicks again: still open, so the line sets and never toggles)
4. Enter on a focused rail line opens that source (step 4; the Reach by key)
5. Notes: the Text-only notes line shows the group heading and its first control at once (step 6: five notes plus one text-only footnote inserted at the caret. A guard: the heading and "Insert footnote at cursor" are both inside `.research-body`'s box.)
Every case checks the return journey (step 7). The editor's own selection (`editor.view.state.selection`), the `.writer-scroll` scrollTop and every local-storage entry are the same before and after the rail click. The "before" read waits until two reads 300 ms apart agree, so a save left pending by the set-up is not counted as the click's.

## Fail-first (tree after RS-1, product code untouched)
Log: `node_modules/.cache/personal-word-beta/v7/RS-2-logs/failfirst.log`
```
  ✘  1 ... a click on source 4's rail line opens it and shows it inside the body
  ✘  2 ... from the end of the body, a click on source 4's line opens it and scrolls back to it
  ✘  3 ... with source 2 open, a click on source 4's line opens 4 and closes 2, as a row click would
  ✘  4 ... Enter on a focused rail line opens that source
  ✘  5 ... Notes: the Text-only notes line shows the group heading and its first control at once
    1-4) Error: expect(locator).toHaveAttribute(expected) failed  Expected: "true"  Received: "false"   (stays collapsed)
    5)   Error: expect(received).toEqual(expected) -- local storage differed: a project save from the footnote insert landed during the click.
  5 failed
```
Cases 1 to 4 fail for the card's reason: the source stays collapsed. Case 5's deep-jump assertion passed on the old tree (it is a guard, as the card expected). Its storage comparison failed because of a save still pending from the set-up, not because of the click. The spec now waits for storage to settle before the "before" read. Case 5 has not been run again on the old tree.

## Checks (`plancheck.py --checks RS-2`)
1. TSC `npx tsc -b`: no output, exit 0.
2. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 3 passed (3)`, `Tests 33 passed (33)`.
3. E2E `tests/rs-rail-open.spec.ts tests/fp-research-rail.spec.ts tests/research.spec.ts`, slot 2. Log: `node_modules/.cache/personal-word-beta/v7/RS-2-logs/e2e-1.log`
```
  31 passed (51.7s)
test-slot: 20:12:50 slot 2 released (RS-2) status=0
```
   31 = `fp-research-rail` 6 + `research` 20 (`BASELINE.md`) + 5 new. None skipped.
4. Spec type-check (the brief's line) on `tests/rs-rail-open.spec.ts`: no output, exit 0.

## Pictures (SHOTS)
- `node_modules/.cache/personal-word-beta/v7/RS-2/rs-rail-open-Notes-the-Tex-6cb20-d-its-first-control-at-once/notes-text-only-group-1240x840-light.png`. Size 1240 x 840, light. Start: the Notes tab with five notes and one text-only footnote. Action: a click on the "Text-only notes" rail line. Q: "Are the group heading and its first control both visible?" Yes: "Text-only notes" and "Insert footnote at cursor" are both in view, with the footnote below them.

## Stop-and-ask items
- A drag or reorder moved by a click: no. The handler only sets `openId` and scrolls. Drag code is untouched.
- The sidebar rail changed: no. `SpyRail` and `ProjectSidebar` are untouched; only the Research hook's `onActivate` changed.

## Mac-only check
- In the Mac app, open Research with several sources, all closed. Click a rail line at the right: that source opens and scrolls to the top of the list. Tab to a line and press Enter: the same happens. The caret in the manuscript does not move.

## Document lines
- "Quiet scrolling": a click or Enter on a Research panel line opens that source and scrolls it into view (owner, 2026-12-13).
