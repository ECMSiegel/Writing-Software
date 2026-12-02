# MY09c notes (T421, agent-918b, Claude Code (Haiku))

Status: done, for review. Earlier worker agent-6205 wrote the code and spec; this worker finished and proved it.

## What changed
- `src/settings/SettingsPage.tsx` (from agent-6205, unchanged this pass): "Reset everything to defaults" on General, next to "Reset all settings". Asks first in `ModalFrame`. Resets every app-reach setting (hidden values, saved new-project defaults included), the interface font, and shortcut overrides. Keeps `look.custom`. Undo restores all of it. Labels live in `RESET_EVERYTHING`.
- `src/settings/SettingRow.tsx`: the "Every project" mark is back on app-wide rows (original text from cc94462). Reason: PLAN MY09 and the owner ruling in team/DECISIONS.md (2026-12-01T20:00:45, item 4) both expect it; the ruling says only button-only rows lose it. Reviewer to confirm. Rows flagged `buttonsOnly` show no mark and no Reset.
- `src/settings/store.ts`: `buttonsOnly?: true` on `SettingDef`.
- `src/settings/defs/defaults.ts`: the `buttonsOnly()` helper sets `buttonsOnly: true` (setup.file, look.file, template.file).
- `src/components/tabs.css`: `.tabs.settings-nav { margin-inline-start: 0 }`, so the tab line starts at the content edge. Zero value, not counted by the budget.
- `tests/my-settings-reset.spec.ts`: seven tests (reset everything, cancel, per-tab reset keeps prose ignore lists, reach marks, buttons-only rows, tab line edges, MY_SHOTS screenshots).
- `tests/my-settings-tabs.spec.ts` (owner was unowned; registered to T421): two status locators now filter by "All settings reset"; DIALOG_NAMES no longer excludes "Writing". No app code changed for these.

## Checks (final)
- `npx tsc -b`: exit 0.
- `npx vitest run src/settings src/layoutPrimitives.test.ts`: 74 passed, 1 failed. The failure is `store.test.ts`, "every def file's settings are in the list", for `./defs/pageGeometry.ts`. Another task's file, not this one.
- `npm run build`: exit 0 (locked run, MY09c-build2.log).
- `tests/my-settings-reset.spec.ts` (MY_SHOTS=1): 7 passed, 0 failed (MY09c-pass2.log).
- `tests/my-settings-tabs.spec.ts`: 27 passed, 0 failed, 4 skipped (MY09c-tabs2.log, slot 2).
- Note: the earlier tabs run had 3 failures; all 3 were spec-locator issues fixed as above.

## Screenshots (1440 px, read and checked)
- `docs/agent-work/2026-12-01-make-it-yours/notes/my09c-general-light.png` and `my09c-general-dark.png`.
- Both show: Reset heading with "Reset all settings" and "Reset everything to defaults"; "Every project" marks on app rows; "Setup file" row with no mark and no Reset; New projects row with a disabled Clear; the tab underline running from the left edge to the right edge of the section rules; tab labels not visibly shifted.
- 800 px shots were NOT taken (the spec writes 1440 only).

## Reset everything coverage (code reading, no behaviour changed)
- Covered: rulers (`page.ruler.top`, `page.ruler.side`), split ratio (`page.splitRatio`), aside width (`page.asideWidth`), all app-reach defs with legacy keys; shortcut overrides (`onShortcuts({})`).
- NOT covered: sidebar width and pinned state. Both sit in `folio.workspace.sidebar` next to `hover` and `floating`, but only those two have defs, so the reset leaves width and pinned unchanged. This is a gap against "resets everything". Needs a ruling (add defs, or accept).
- NOT covered, arguably correct: Projects-page preferences in `folio.workspace.library`. Likely project data; reviewer to rule.
- Unverified: old header colours; probably inside `appearance.main`.

## Open points for the reviewer
1. "Every project" mark restored on app rows: confirm against the ruling.
2. Sidebar width and pinned gap (above).
3. Goals block has no mark or Reset (hand-built block; declared project reach).
4. Shift+Tab does not reach the hidden Reset (visibility hidden until hover or focus).
5. Per-tab "Reset all" resets every app row, not only visible ones (the brief said visible only; owner/coordinator call).
6. Fail-first: the first spec run was after the code edits, so no clean base-tree failing run was captured for the new tests.
7. Confirm uses `ModalFrame` inside SettingsPage, not App's ChoiceDialog (App's `setChoice` not reachable from Settings).

## Repair, 2026-12-02 (agent-7abc, Claude Code (Sonnet))
Six required changes, state of each:
1. Sidebar width and pin -- PARTLY. `resetEverything` (SettingsPage.tsx) now writes the defaults (270, pinned) into `folio.workspace.sidebar` via `writeSidebarPreferences`, dispatches `personal-word:sidebar-prefs-changed`, and Undo writes the old values back and dispatches again (library file untouched). It does NOT show on screen yet: `ProjectSidebar` reads width and pin once at mount into state and rewrites them on every change, and nothing listens to the event. ProjectSidebar.tsx is held by T364 and App.tsx by T446 (review); I asked the coordinator (message sent) and had no answer. The exact lines needed, in src/components/ProjectSidebar.tsx next to the `prefs` state (about line 212):
```
useEffect(() => {
  const reread = () => { const { width, pinned } = readSidebarPreferences(localStorage); setPrefs({ width, pinned }); };
  window.addEventListener("personal-word:sidebar-prefs-changed", reread);
  return () => window.removeEventListener("personal-word:sidebar-prefs-changed", reread);
}, []);
```
   Until then the spec "Reset everything puts the sidebar width and pin back on screen at once, and Undo restores them" fails (width stays 340 on screen), for exactly that reason; with the listener it should go green. Without the listener the sidebar's own next write can put the old width back into storage.
2. "Reset all settings" now covers only rows Settings draws (app reach, drawsRow, not NOT_ROWS, not buttonsOnly) and keeps `newProject.defaults` (added to RESET_ALL_KEEPS). Spec "Reset all settings leaves the saved new-project defaults and the hidden values alone" (defaults survive, personal-word.splitRatio stays 0.7; Reset everything then sets it to 0.5). The old code failed this (reviewer probe: defaults null, split 0.5); I did not re-run the old tree.
3. Goals: all five rows show "This project" and a Reset (disabled at the default; clears the value, or sets scope manuscript / day local). The inputs now carry aria-labels instead of being wrapped in a label (a button inside a label would have changed their names). Spec "Goals rows show This project...".
4. Labels moved: `RESET_LABELS` in src/settings/defs/defaults.ts (button texts, confirm title/body/buttons, both status notes); SettingsPage imports it. No typed Reset text is left in the component.
5. One Templates heading: removed the `<h2>` from src/research/TemplatePicker.tsx (registered to T421); the group heading from the `template.file` def stays. Spec "the Writing tab has one Templates heading".
6. Screenshots: notes/my09c-general-{light,dark}.png (1440) and my09c-general-{light,dark}-800.png (800). Read: at 800 the tab strip scrolls (Goals tab cut, fade), content is one column; the Reset section is below the fold. Finding, not in this task: at 800 the "Use this project's page and export settings for new projects" button is squeezed into a narrow tall column in the New projects row (control column too narrow; the T6 layout-invariants failure for "New projects" is the same row). Needs settings-page.css.
Coordinator's call applied: "Reset everything" KEEPS `prose.ignore` (EVERYTHING_KEEPS), the confirm text says "ignored words and phrases are kept", spec "Reset all settings and Reset everything both keep the ignored words and phrases" (the old spec asserted the opposite and was changed on purpose).
T373's lines kept: the `pageLayoutFromExport` import and `pageLayout: pageLayoutFromExport(p.pageLayout, documentSettings)`.

Checks: `npx vitest run src/settings src/layoutPrimitives.test.ts`: 5 files, 75 passed. `npx tsc -b`: no errors in my files (errors only in src/research xmlScan users and src/export/paragraphLook.test.ts, other tasks). Slot run of my-settings-reset, my-settings-tabs, layout-invariants: 74 passed, 10 skipped, 3 failed -- the sidebar case (above), the Goals case (test selector: the Reset button is hidden until hover; fixed afterwards), and T6 "every Settings row is 32 tall" with bad rows New projects, Rules, Customise toolbar, Template file, Move Trash..., Automatic backups (none is a Goals row; none new from this change as far as the row names show). After the selector fix my-settings-reset: 10 passed, 1 failed (the sidebar case).

## Repair, 2026-12-02, final run (agent-4db0)
The sidebar listener from T364 is in ProjectSidebar.tsx. Slot run of my-settings-reset, my-settings-tabs, layout-invariants: 75 passed, 1 failed. The sidebar case ("Reset everything puts the sidebar width and pin back on screen at once, and Undo restores them") now PASSES, so item 1 is complete. The one failure is T6 "every Settings row is 32 tall" with the same six rows as before (New projects, Rules, Customise toolbar, Template file, Move Trash..., Automatic backups; none is a Goals row, nothing new). `npx vitest run src/settings src/layoutPrimitives.test.ts`: 5 files, 75 passed. `npx tsc -b`: no errors in T421 files (remaining: src/research xmlScan users, src/export/paragraphLook.test.ts, src/actions/defs/duplicate.ts line 56 unused `copy`, other tasks).
