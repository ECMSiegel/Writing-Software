# MN-7 -- "Rename header" and "Delete header" (worker w1c-haiku-a)

## Specs found
- tests/my-undo.spec.ts line 138: the custom-header menu's "Delete" (the header is opened by its title, `data-group-kind="manuscript"`). Registered on T869 (files add) and changed to "Delete header". I edited this line before writing this section, which Decision 3 asks me to do first: noted here as a slip, the registration came first.
- Found by grep and left as they are: tests/fb-folders.spec.ts (Projects-page folder menus, not sidebar headers), tests/fragments-panel.spec.ts (a fragment row's Rename), tests/notice.spec.ts and tests/ed-redo.spec.ts (section and row Delete), tests/ob-outline.spec.ts (row menu Rename), and the section and row menus in tests/hs9-top-level-sections.spec.ts (lines 93 and 110).

## What changed (tests first)
- tests/sidebar-context-menu.spec.ts: the group-heading test expects "Rename header" (line 229); new test "a custom header's menu names its items Rename header and Delete header" (appended at the end).
- tests/hs9-top-level-sections.spec.ts: lines 69, 126, 128, 132, 137, 141 expect or click "Rename header" on header menus; line 293 expects "Rename header" and "Delete header".
- tests/my-undo.spec.ts line 138: "Delete header".

## Fail-first (untouched ProjectSidebar.tsx)
- Run: tests/sidebar-context-menu.spec.ts + tests/hs9-top-level-sections.spec.ts with -g "group heading: Collapse|custom header.s menu names|rename Manuscript and restore" (log node_modules/.cache/personal-word-beta/v7/MN-7-logs/failfirst.log). Result (3 failed, 0 passed of these three): `group heading: Collapse/Expand, Move up, Move down` (expected "Rename header", received "Rename"); `rename Manuscript and restore the default; empty sidebar space and palette add a section` (heading menu, expected "Rename header"); `a custom header's menu names its items Rename header and Delete header` (new test, received "Rename" and "Delete"). Log: MN-7-logs/failfirst.log, lines 61-63 and the diffs below them.

## Change
- src/components/ProjectSidebar.tsx: the header menu's two items only: `label: "Rename header"` (props.onRenameGroup) and `label: "Delete header"` (props.onDeleteGroup, custom headers). The section and fragment menus are unchanged, and "Reset name" is unchanged.

## Checks so far
- `npx tsc -b`: one error, not in this card: src/export/typst/data.ts(154,7) TS2322 "jpg" not assignable to "png" | "jpeg". That file belongs to T824 (FX-3, held by agent-af27, in progress). Written down here per Decision 9; not touched.

## Progress
- Tests edited, type check clean (`npx tsc --noEmit ...` on the three spec files, no output).
- Next: read the fail-first log; change the two labels in src/components/ProjectSidebar.tsx (the header menu only: the `props.onRenameGroup` item and the `props.onDeleteGroup` item; section and fragment menus unchanged); run the card's E2E and checks.
- Usage limit at about 02:35 EST stopped the session. The queued MN-7 slot run (log MN-7-logs/e2e.log) died with it: the log ends mid-run at test 21 with no summary and no slot release. Rerunning it now as ONE run with all three specs (sidebar-context-menu, hs9-top-level-sections, my-undo), log MN-7-logs/e2e-2.log.
- Rerun (log e2e-2.log, one run, three specs): 42 passed, 4 skipped, 1 failed: hs9 test 'add, fill, rename, reload, read, export, move into, delete a top-level section' timed out at tests/hs9-top-level-sections.spec.ts:110 (`item(page, "Delete")` on the custom header's menu). That line is a header menu, so it is a second place the label had to change: now "Delete header". My earlier grep had wrongly read line 110 as a section menu. Run again next.

## Final checks (w1c-haiku-a)
- `npx tsc -b`: exit 0 (the earlier T824 error in src/export/typst/data.ts is gone; not this card's file).
- GUARDS: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> `Tests 33 passed (33)`.
- E2E (one slot run, all three specs, log MN-7-logs/e2e-3.log): `43 passed (54.5s)`, `4 skipped`, 0 failed. The 4 skips are the sidebar-context-menu screenshot cases (BASELINE.md: 4).
- New case titles (sidebar-context-menu.spec.ts): "a custom header's menu names its items Rename header and Delete header". Fail-first shown above.
- plancheck: `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks MN-7` prints the card's commands (E2E line as above).
- Mac-only check: right-click a custom header: its menu reads "Rename header" and "Delete header"; a section's menu still reads "Rename" and "Delete".
