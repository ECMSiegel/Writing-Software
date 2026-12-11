# ED-9 -- Shift+Cmd+Z and the toolbar Redo redo project changes, and Cmd+Z works from any focus
Task T692, worker w1b1-ed9 (Sonnet), 2026-12-10. Status: CLAIMED (in review). Never VERIFIED: nothing here ran in the Mac app.

## What changed
- New `src/undo/undoKeys.ts`: `UndoKeyEnv` and `handleUndoRedoKey(event, env)`. The whole old Cmd+Z capture handler body moved in (Replace-all-in-the-find-bar case, text-field case, slider/toolbar-panel case, stack case) with two additions:
  - (a) the Redo chord (`"redo"`): taken, and `env.run("redo")` called, only when `canRedo(project.id, project.revision)`; never from a text field outside the editor, never from behind a `[role="dialog"]` or `[role="menu"]`. Otherwise the key is left to the editor's own redo.
  - (b) the A6 rule: from "elsewhere" (not the editor, not a layout control, not a dialog/menu), Cmd+Z is also taken when `!stackCanUndo && editorCanUndo && editorIsNewer` (`edit.undo`'s own `run` then undoes the editor's step). This is the card's step 2(b); the default-if-unanswered (leave it out) was not needed because the test showed it matters (see fail-first).
  - The module uses no `instanceof Node/Element`, only `.closest` and `.contains` on the target, so it runs in the node unit-test environment.
- `src/app/useGlobalKeys.ts`: the second effect now builds the `env` from the same refs as before (`current`, `editorRef`, `active`, `shortcuts`, `runAction(id, getCtx())`) and calls `handleUndoRedoKey`. Unused imports (`find`, `stack`) removed. The first effect (actions list) is unchanged.
- `src/App.tsx`: NOT edited. What `useGlobalKeys` is given did not change. `wc -l` 2599, number in `src/fileSizeBudget.json` untouched (2699).
- `src/actions/defs/edit.ts`: `redo.enabled` = `canRedo(...) || editor.can().redo()`; `redo.run` calls `redoLast(ctx)` then `ctx.notify("")` when `canRedo(...)`, otherwise the editor redo as before. Id, label and chord unchanged.
- `src/toolbar/groups/history.tsx`: Redo `disabled` = `!editor.can().redo() && !canRedo(...)`.
- Tests: `src/undo/undoKeys.test.ts` (14 cases), `tests/ed-redo.spec.ts` (4 cases).

## Fail-first
Browser, on the untouched tree (build checked: the built bundle held the old inline handler and the old toolbar `disabled:!t.can().redo()`), `scripts/test-slot.sh ... tests/ed-redo.spec.ts`, log `node_modules/.cache/personal-word-beta/v6/ED-9-logs/failfirst.log`:
```
1) (a) Cmd+Z, Shift+Cmd+Z and Cmd+Z again after a sidebar delete, focus on a sidebar row
   tests/ed-redo.spec.ts:48  await expect(titles(page)).toHaveText(["Opening", "Bee"]);   (Shift+Cmd+Z did nothing)
2) (b) the toolbar Redo ... -> that run failed on a test bug (strict mode: two "Undo" buttons, the notice's and the toolbar's); fixed to scope to `button.toolbar-icon[aria-label="Undo"]`. The Redo step itself is shown failing by the toolbar line in the old bundle (`disabled:!t.can().redo()`) and passes only with the change.
2 failed, 2 passed ((c) and (d) passed on the untouched tree)
```
(d), the Replace-all case, passed on the untouched tree with a real `page.keyboard.press("ControlOrMeta+z")`. Cause found: on macOS Playwright's keyboard also sends the browser's own Undo command with Cmd+Z (it adds editing commands for Meta+Z), so Chromium undoes by itself without the app's handler; the log of that run printed `ED9-DIAG ["BUTTON prevented=false","BUTTON prevented=false"]` (the app's handler did not take the key, yet the text came back). The card's wording "must fail" was therefore not met by the card's own key press, so the spec now sends a made-up `KeyboardEvent` (`keydown`, `key: "z"`, `metaKey: true`) at the focused sidebar row, which triggers no native undo. With that, on a doctored copy equal to the old behaviour (the A6 clause in `undoKeys.ts` replaced by plain `stackCanUndo`), log `doctor.log`:
```
  1 failed
    tests/ed-redo.spec.ts:83:1 › (d) Cmd+Z from a sidebar row takes back a Replace all after the bar is closed with its X
    Expected substring "The cat sat. The cat ran."  Received "The dog sat. The dog ran."
```
and it passes with the real code. Unit, same doctored copy: `src/undo/undoKeys.test.ts > is taken from a sidebar row when only the editor can undo and its edit is newer` failed (`expected false to be true`); passes with the real code. The doctor edit was removed by hand (`grep -c DOCTOR` prints 0).

## Check output
- TSC (`npx tsc -b`): no errors.
- `npm test -- src/undo src/actions src/fileSize.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: 15 files, 136 tests passed (UNIT, RATCHET, GUARDS).
- E2E (slot, log `ED-9-logs/accept.log`): `tests/ed-redo.spec.ts tests/fp-undo-sidebar.spec.ts tests/my-undo.spec.ts tests/my-undo-steps.spec.ts tests/my-page-setup-undo.spec.ts tests/my-find.spec.ts` -- 47 passed, none skipped, none failed.
- Chicago snapshot test: not run (Decision 20, Wave 1); this card changes no export code.

## Differences between the card and the code
- Card step 3 says App.tsx's handler is replaced; after Wave 0 the handler was already in `useGlobalKeys.ts`, so App.tsx is untouched (the coordinator's "After Wave 0" line covers this).
- Card says the replace-all case must fail on the untouched tree with a key press; it does not in Chromium on a Mac (native undo, above). Reported, not hidden; the test as written fails on the old behaviour.

## Chicago output lines
None.

## Screenshot list
None (no visible styling change; the toolbar Redo only changes when it is enabled).

## Mac-only check (for the hand-test sheet)
1. In the Mac app: delete a section from the sidebar, click nothing else, press Cmd+Z (section back), press Shift+Cmd+Z (section gone again), Cmd+Z again (back).
2. After a project undo (button or key), the toolbar Redo button is dark (enabled); clicking it puts the change back; any typing afterwards greys it out again.
3. Open a section, Find a word, Replace all, close the find bar with its X, Tab or click to the sidebar row of the open section (keep the text in place), press Cmd+Z: every replaced word comes back.
4. Edit menu > Redo (AppKit's item): does it reach the page and redo a project change? Unknown (menu.rs skips `redo` because AppKit supplies the role); if not, only the keyboard and toolbar route work.
5. Cmd+Z / Shift+Cmd+Z in a toolbar panel's text field ("Page header text") still do that field's own undo and redo.

## Document lines
- `docs/user-guide.md` (Undo section): "Shift+Cmd+Z, or the Redo button in the toolbar, puts back a change you just undid, including a deleted section, a moved ruler or a Replace in project. Making any other change after an Undo clears what could be redone."
- `docs/limitations.md`: none (nothing is removed unless hand test 4 shows the Edit menu Redo does not redo project changes; then add "The Edit menu's Redo item redoes typing only; use Shift+Cmd+Z or the toolbar Redo for a project change.").
