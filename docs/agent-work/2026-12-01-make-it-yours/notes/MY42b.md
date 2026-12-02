# MY42b (T446) -- links open a project or section; T430 follow-ups; Settings from the Projects page

## What changed
Part 1 (src/App.tsx, src/app/overlays/LinkOpener.tsx)
- `enter(p, pending, sectionId)` and `open(id, sectionId)`: a section id that is a section of the project is made active (split pane selected too), destination manuscript, mode write; otherwise the saved location is used. Passed through both recovery-choice dialogs.
- Startup effect sets `readyForLinks` in `.finally`; `appCommands.openProjectLink` exists only once ready.
- `openProjectLink`: refuses with "Finish what is open first -- then open the link again." while choice, name dialog, import preview, import/other busy, or the versions panel/version preview is showing; "Another project is opening -- ..." when `opening.current`; then inside `run()` it asks `storage.list()` afresh and requires an exact (===) id in the SAVED project list (not `library` state, which also holds journal-only recovered projects, so a trashed project with a leftover journal is never recreated); unknown/trashed gives "That project is not in your list (it may be in the Trash)."; then `open()` (flushes the current project first). A section id that is not in the project: "Opened the project -- that section was not found."
- LinkOpener: browser preview only, listens for the window event `personal-word:preview-open-link` (detail: array of URLs) and forwards to `previewOpenLink`. This is the test hook; the native build is unchanged.
Part 2 (src/App.tsx)
- renderWriter: `onFootnoteTextChange`, `onFootnoteDelete`, `onDocumentSettingsChange`, `onLayoutChange` return early when `mountEpoch !== editorEpochRef.current`.
- restoreVersion: after the safety snapshot, `storage.version(id, snapshotId, false)` is compared by sorted-key JSON signature with the project that was snapshotted; a mismatch throws "Nothing was restored."
- Both undo remounts call `remountEditors()`.
Part 3
- App.tsx: `librarySettingsRequest` counter bumped by `openSettings` when no project is open (and the tab, if given, is chosen); passed as `settingsRequest` to ProjectLibrary.
- src/components/ProjectLibrary.tsx (unowned; registered to T446): prop `settingsRequest` and an effect that opens its Settings.

## Owner hand-tests for links (built app only; `tauri dev` does not register the scheme)
1. Cold launch: quit Personal Word, paste a copied section link (project or section "Copy link") into Safari. The app opens at that section.
2. With another project open and unsaved typing in it, open a link to a different project/section: the typing is saved (reopen that project to check) and the linked section shows.
3. A link to a project that is in the Trash: a notice, nothing is recreated (the Projects page lists nothing new).
4. A garbage link (for example `personalword://open?project=nope`): nothing happens, no error.
5. A link while a dialog is open (Snapshot name, New project, a recovery choice): a notice, the dialog stays.

## Differences from the brief
- Same-project links go through `open()` too (reloads the saved copy after flushing) rather than a special case.
- Cmd+comma has no page handler (it is the native menu's key; `openSettings` is a fixedChord), and the Projects-page palette does not list "Go to Settings". The Settings test therefore clicks the menu item through a second preview-only window event in LinkOpener (`personal-word:preview-menu-click`, detail = menu item id, forwarded to `clickPreviewMenu`).
- onLayoutChange: T373's two-argument single-mutate version kept; only the epoch check was added in front.

## Checks
- Fail first (App.tsx doctored: openProjectLink off, Settings branch off): `8 failed` in tests/my-links.spec.ts (log node_modules/.cache/personal-word-beta/T446-failfirst.log). Restored; `grep "&& false" src/App.tsx` is empty.
- Real code: tests/my-links.spec.ts `8 passed (25.5s)`.
- Slot run of my-links, ruler, my-undo, my-defects-app, revisions, split-view (before the final LinkOpener/spec tweak): `1 failed, 93 passed` -- the one failure was the Settings test using the palette (fixed as above and re-run: pass).
- `npx vitest run src/native src/undo src/split.test.ts`: 5 files, 70 passed.
- `npx tsc -b`: errors only in src/research/endnoteImport.ts and pdfDetails.worker.ts (another task's missing `scanXml`); none in files of this task.
- Not run: native app, cargo.

## Repair, 2026-12-02 (agent-398e, Claude Code (Sonnet))
1. Settings no longer reopens by itself: ProjectLibrary keeps the `settingsRequest` it saw at mount in a ref and opens Settings only when the value changes afterwards. Spec "Settings does not reopen by itself when the Projects page comes back" (also checks a new request still opens it). Failed first with the old effect.
2. A link to the project that is already open (App.tsx `openProjectLink`): same refusal checks, then just `selectEntry(sectionId)`, or the notice "That section was not found."; no reload, no `clearUndo()`. Spec "a link to the project already open selects the section and keeps its undo history" (delete a section, link to another section of the same project, Cmd+Z still brings the deleted section back). Failed first with the branch switched off.
3. Refusal list now uses `modalOpen` (includes the source-import preview) plus importBusy, busy, versions, preview.
4. Cross-task App.tsx edits authorised by the coordinator (from T388's diagnosis, see MY41.md):
   (a) `mutate`, after `apply(next)`: when there is NO editor transaction, remount the editors only if a section that is on screen (the split's left and entry-right panes, or the active section) had its content changed (reference differs AND JSON differs) or disappeared. Settings, rulers, renames, comment and footnote-text edits, research and reorder never touch a shown section's content, so they do not remount (focus, selection and the editor's own undo stay). New `activeRef` mirrors `active` for this check. Negative spec "a rename does not reload the editor: typing is still undone by Cmd+Z" passes; with the condition doctored to always remount it FAILS (seen), so it does guard it.
   (b) `onUndone` listener: before the `contentChanged` early return, `setActive` moves to the first section if the active one no longer exists (undoing a split).
Checks: `npx tsc -b` clean outside src/research (another task's files); vitest src/native src/undo src/split.test.ts src/organization src/editor/commentAnchors.test.ts: 11 files, 139 passed; one slot run of my-links (11 cases), my-split-merge, ruler, my-undo, my-defects-app, revisions, split-view, housekeeping, my-quote-insert, of1-text-notes, footnotes: 115 passed, 2 failed -- both in my-split-merge, which were spec expectations fixed afterwards (merged text is stored as two paragraphs "Alpha \nbeta"; typing step); my-split-merge then passed 9/9 with --repeat-each 3.
