# ST-9 -- Checkbox lists: the written keyboard ring (T927, w1-sonnet-d)
State: CLAIMED (Chromium only).

## What changed
- `src/components/checkbox-list-row.css`: `.checkbox-list-row:focus-visible` is now `outline: var(--focus-ring); outline-offset: var(--focus-offset);` (was `1px solid var(--accent)`, offset 1px).
- Created `tests/st-list-rows.spec.ts` (2 cases: light, dark). `tests/fp-checkbox-rows.spec.ts` and `tests/my-toolbar.spec.ts`: no assertion read the 1 px ring, nothing to rewrite (searched `1px`, `outline`).
- Handles untouched (ST-h, owner question 3b).

## Fail-first (untouched tree, `v7/ST-9-logs/failfirst.log`)
```
Error: the ring the row draws  -  Expected width "2px", Received "1px"   (light and dark)
  2 failed
```

## Checks
- TSC `npx tsc -b`: exit 0, no output.
- BUDGET: 3 passed. GUARDS: 33 passed (run for ST-4 on the same tree; css change adds no spacing declaration).
- Test files tsc (strict): exit 0 for tests/st-list-rows.spec.ts.
- E2E (`v7/ST-9-logs/e2e2.log`): `Running 11 tests` ... `11 passed (27.7s)`, 0 skipped: st-list-rows 2 new ("ST-9: a Customise toolbar row reached by Tab wears the written ring (light)" / "(dark)"), fp-checkbox-rows 5, my-toolbar 4.

## Card / code difference (Decision 9)
- Card step 1 says the same check on a Footer items row. In the code only the Customise toolbar rows are Tab stops (`CustomiseToolbar.tsx` sets `tabIndex: 0`); Footer items and Prose check rule rows (`FooterItemsList.tsx`, `prose.ts`) have no `tabIndex`, so the row cannot take keyboard focus and `:focus-visible` on the row never applies there (their checkbox shows the native ring). So the spec covers the toolbar rows only and I took no Footer or Prose focus pictures. Tell the coordinator if the owner wants those rows focusable (a new card).
- Ring clipping at the Settings panel edge (checklist 8): the picture of row 2 of the list shows the ring whole at 2560 and 1240 (inspect `toolbar-row-ring-*.png`).

## Pictures (`node_modules/.cache/personal-word-beta/v7/ST-9/st-list-rows-ST-9-a-Custom-*/`)
`toolbar-row-ring-2560-<light|dark>.png` (2560 x 1415) and `toolbar-row-ring-1240-<light|dark>.png` (1240 x 840 after resizing the same window): Settings > Writing, Customise toolbar, second row reached by Tab. Question: is the ring 2 px, in the accent, with a 1 px gap, and whole at the panel edge?

## Mac-only check
- Settings > Writing > Customise toolbar: Tab onto a group row; the ring is the same 2 px ring as every other control. Footer items rows show no row ring (see difference).

## Document lines
- design-system "States / Focus": no change needed (the checkbox-list rows now follow the written ring); optionally add "checkbox-list rows (Customise toolbar) use the written ring".
- Hand-test line (Unknowns 3b): "Unchecked footer items keep a hidden handle so checkboxes line up; owner to say whether a dimmed handle should show."
