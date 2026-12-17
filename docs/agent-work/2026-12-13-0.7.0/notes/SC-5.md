# SC-5 (T1009) -- Which sections scroll, and when the mode is on or paused
Agent `w2-opus-b` (Opus 5.5). State: sent to review. CLAIMED, not VERIFIED. Pure functions only; nothing in the app imports them yet (SC-7 does), so nothing a writer can see changed.

## Progress
- 2026-12-16 05:00 claimed and started after SC-4 (T1008) was approved.
- Stop-and-ask checks (none met):
  - `normalizeOrder` (`src/organization/groups.ts`) only reorders `p.order`; `Entry.kind` is `"section" | "fragment"` (`src/model.ts`), so no other kind can appear. `scrollSections` filters `kind === "section"` anyway.
  - Can a custom header hold fragments? The sidebar offers "Move to <header>" only on manuscript rows (`ProjectSidebar.tsx`, the `ms &&` menu items), and `addSectionEntry`/`moveEntryToGroup` are section paths. A stored file could still tag a fragment with a group; `scrollSections` drops it by kind whatever its group.
  - Surfaces that replace the writer (`src/app/MainPane.tsx`): `preview` (VersionPages), Bibliography, Comments, Read, else `EditorArea` when `item`, else the empty page. App's `writing` = `!!item && mode !== "read" && destination` not `"comments"`/`"bibliography"` (`src/App.tsx`), so `writing` plus `preview` cover every one.
- Tests written first; fail-first below; then implemented; all checks pass.

## What changed
- `src/app/sectionScroll.ts`: `scrollSections(project)` (ids of `normalizeOrder(project)` in order, kind "section" only, each once, missing ids dropped; reads only), `type ScrollState`, `scrollState(input)` (the precedence table, first match wins). No storage, no `mutate`, no React.
- `src/app/sectionScroll.test.ts`: 11 new cases (below). The project passed to `scrollSections` is deep-frozen and its JSON compared before and after.
- Card/code note: `normalizeOrder` itself does not drop duplicate ids; `scrollSections` keeps the first occurrence ("each once").
- Interpretation recorded, not chosen beyond the card: `activeKind` `undefined` falls to row 5 ("on"), as the table reads. In practice it cannot happen with `writing` true (`writing` needs `item`). If the reviewer wants `undefined` to read "inactive", it is a one-line change.

## Fail-first
Before the two functions existed (`npm test -- src/app/sectionScroll.test.ts`):
```
 FAIL  src/app/sectionScroll.test.ts > scrollSections (SC-5) > lists manuscript sections in order, with no fragments, each once
TypeError: scrollSections is not a function
 Test Files  1 failed (1)
      Tests  11 failed | 6 passed (17)
```

## New cases (11)
scrollSections: "lists manuscript sections in order, with no fragments, each once"; "drops order ids with no entry, and an id listed twice shows once"; "includes empty sections"; "puts custom-header sections in sidebar order, and an unknown group id under Manuscript"; "an empty project gives no sections".
scrollState: "row 1: not wanted is off, whatever else is set"; "row 2: Read, Comments or Bibliography (not writing) is inactive, even with two writing panes"; "row 2: a version shown or compared is inactive, even with two writing panes or a fragment"; "row 3: two or more writing panes pause it, even with a fragment active"; "row 4: the sole writer holding a fragment is inactive"; "row 5: one manuscript writer is on (alone, a custom-header section, History, Research, Fragments or a PDF beside)".
Row 5 is one input set on purpose: History, Research, Fragments and a PDF beside are not inputs (the card's Interfaces), so App passes the same values as alone; SC-7's mapping and SC-15 prove that side.

## Check output (Decision 18; `plancheck.py --checks SC-5`)
1. TSC `npx tsc -b`: `tsc=0`, no output.
2. GUARDS: `Test Files  3 passed (3)` / `Tests  33 passed (33)`.
3. RATCHET: `Test Files  1 passed (1)` / `Tests  2 passed (2)` (no number raised).
4. UNIT `src/app/sectionScroll.test.ts`: `Test Files  1 passed (1)` / `Tests  17 passed (17)`, 0 skipped (6 from SC-4, 11 new).

## Mac-only check
None: pure functions, no interface.

## Document lines
- In the mode, the scroll holds every manuscript section (Manuscript and custom headers) in sidebar order, empty ones included; fragments never.
- The mode is off unless the setting is on; it is inactive in Read, Comments, Bibliography, while a version is shown or compared, and when the one writing pane holds a fragment; it pauses while two or more writing panes are open; otherwise on, also with History, Research, Fragments or a PDF beside.
