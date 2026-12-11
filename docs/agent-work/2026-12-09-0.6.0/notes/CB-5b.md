# CB-5b (T746) notes -- b7-cb5b

## What changed
- `src/library/Trash.tsx`: while a row is asking "Send to the Mac's Trash?", a `<span className="visually-hidden" id={titleId}>` holds the project title (sibling of the question, out of flow, so no gap or height change). Cancel and Delete use `aria-describedby="<questionId> <titleId>"`, so a screen reader reads the question and then the title. Visible question text, 12 px buttons, one-line question unchanged. Reused existing class `.visually-hidden` (src/styles.css); no CSS added.
- `tests/cb-trash-look.spec.ts`: new case "the question's buttons say which project it is about, and the visible text is unchanged".
- Note: the question span itself stays "Send to the Mac's Trash?"; the name goes in the buttons' accessible description (the question has no role that takes a name).

## Fail-first (scratch copy of the tree with HEAD's Trash.tsx, outside the shared tree)
Expected pattern /Mac's Trash\?.*Long title .../ ; Received string: "Send to the Mac's Trash?" -> 1 failed.

## Checks
- TSC: clean. BUDGET + GUARDS (layoutPrimitives, nativeControls, testEvidence, productName): 4 files, 36 tests passed.
- E2E(cb-trash-look, my-trash-open, my-projects-extras): 11 passed (log v6/T746-logs/e2e.log).

## Mac-only check
Turn on VoiceOver, delete a project, open Recently deleted, press Delete now, tab to Cancel: VoiceOver should read the title after "Send to the Mac's Trash?". Chromium description is not VoiceOver.

## Chicago output lines
none.

## Document lines
none.

## Repair (b7-repair, 2026-12-11, after b7-rev-b's rejection)
The sections above describe the rejected first version (title in `aria-describedby` only). What the tree holds now:
- `src/library/Trash.tsx`: while a row asks, Cancel and Delete sit inside `<span className="cluster gap-3" role="group" aria-labelledby="<questionId> <titleId>">`, so the group's accessible name is "Send to the Mac's Trash? <project title>" (the visible question span, then the existing `.visually-hidden` title span). Layout primitives only (`cluster gap-3`: the same gap the row already uses, `flex: none`, no min-height); no CSS rule added. The buttons keep their names "Cancel" and "Delete" (so no spec that finds them by exact name had to change) and their describedby goes back to HEAD's `aria-describedby={questionId}`.
- `tests/cb-trash-look.spec.ts`: the new case is now "the question's buttons sit in a group named for the project, and the visible text is unchanged": visible text `toHaveText("Send to the Mac's Trash?")`, `row.getByRole("group")` `toHaveAccessibleName("Send to the Mac's Trash? " + title)`, and Cancel and Delete visible inside the group.

### Fail-first (scratch copy outside the shared tree, `scratchpad/b7-repair/copy`, built into the slot's outdir; spec from the shared tree; log `node_modules/.cache/personal-word-beta/v6/CB-5b-repair-logs/ff.log`)
```
=== fail-first against HEAD Trash.tsx ===
    Error: expect(locator).toHaveAccessibleName(expected) failed
    Locator: getByRole('dialog', { name: 'Recently deleted' }).locator('.trash-item:not(.trash-head)').first().getByRole('group')
    Expected: "Send to the Mac's Trash? Long title Long title Long title Long title Long title Long title"
    Error: element(s) not found
  1 failed
=== fail-first against describedby Trash.tsx ===   (the rejected version)
    Error: expect(locator).toHaveAccessibleName(expected) failed
    Expected: "Send to the Mac's Trash? Long title Long title Long title Long title Long title Long title"
    Error: element(s) not found
  1 failed
```

### Checks after the repair
- TSC: `npx tsc -b` exit 0.
- BUDGET + GUARDS: 4 files, 36 tests passed (no number raised; `src/layoutBudget.json` not touched by this task).
- E2E(tests/cb-trash-look.spec.ts tests/my-trash-open.spec.ts tests/my-projects-extras.spec.ts): 11 passed, none skipped, including both "asking Delete now does not change the row height" (900, 1280) and both "Words heading lines up" cases (log `CB-5b-repair-logs/e2e.log`).
- Extra, because the repair moves the buttons in the DOM: tests/fp-set-aside.spec.ts 5 passed (log `CB-5b-repair-logs/extra.log`).

### Mac-only check
Turn on VoiceOver, delete a project, open Recently deleted, press Delete now: as focus lands on Cancel, VoiceOver should say "Send to the Mac's Trash? <title>, group" (the group name), then "Cancel, button". Chromium's accessible name is not VoiceOver in WebKit; CLAIMED until heard.

### Screenshots
Unchanged list: `trash-asking-{900,1280}-{light,dark}.png` under `node_modules/.cache/personal-word-beta/v6/T746/` (the row-height case).
