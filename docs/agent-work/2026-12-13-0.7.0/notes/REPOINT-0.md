# REPOINT-0 -- later cards re-pointed after Wave 0 (commit c6fe445), 2026-12-14

Made by the re-pointing helper for the Wave 0 coordinator (agent-2dc2). Rule: code found by name in the real tree (`src/editor/*`, `src/app/*`, `src/App.tsx`), never by line number. Plan files edited in place, only the lines that moved. Each changed card has one line after its Files line starting `- After Wave 0 (re-pointed 2026-12-14 at c6fe445):` (plancheck reads only the Files line, so that format is safe). No board command was run: "paths to add" and "stale paths" below are for the coordinator to apply to the board tasks.

**Changed cards: 23** -- FX-6, FX-11, FX-20, FX-21, HS-6, KB-13, KB-14, MN-8, MN-10, RD-3, RD-4, RD-7, RD-8, SB-1, WS-1, WS-2, WS-3, WS-5, WS-9, WS-11, WS-14, WS-18, WS-19. Of these, RD-7 and WS-9 changed only an Interfaces / read-only pointer (their Files edit-set is unchanged).

**Early flags reset: none.** No changed card is `Early: yes` except WS-9, and WS-9 gained only read-only pointers (plancheck ignores them), so it stays `Early: yes`. I also checked every `Early: yes` card's Files against every non-doc file `c6fe445` changed (including `playwright.config.ts` and `src/fileSizeBudget.json`): no hit.

**Chain headers changed by `--fix-chains`:** WS-2 `App, Writer, Layout` -> `App, Layout`; WS-5 `Writer` -> `none`. Both no longer edit WriterShell (their code is in `FormatBar.tsx` and `usePaneScale.ts`, which plancheck's chain table does not list). No other header changed.

## Judgment calls taken (mechanical, can be overruled)

1. WS-3 step 2: the toolbar context is built in `FormatBar.tsx` while `fitScale` is state in `WriterShell.tsx`, so the step now says to add a `fitScale` prop to `FormatBar` and pass the shell's state to it. WS-3 holds both files (Chain `Writer, Menus` unchanged). `usePaneScale.ts` is dropped from WS-3 (stale on the board).
2. HS-6 now also holds `src/app/historyProps.ts` (widen the `showVersions` type there). Leaving the narrower type would still compile but hides the new second argument.
3. WS-2, WS-5, WS-19: the hedge "this file, else that file" was resolved to the file where the code really is; the other file is stale on the board.

## Changed cards

### FX-6  (board task T827, held; in PLAN-FX.md)
Old Files line:
```
- Files: `src/App.tsx` (the `extract` function and `mutate`'s third-argument type; `extract` stays in App after Wave 0, W0 table), `src/undo/stack.ts`, `src/undo/stack.test.ts`, `tests/fragments-panel.spec.ts`; read only: `src/actions/defs/edit.ts`, `src/app/writerBridge.ts`, `src/app/Topbar.tsx`, `src/app/useGoals.ts`
```
New Files line:
```
- Files: `src/App.tsx` (the `extract` function and `mutate`'s third-argument type; `extract` stays in App after Wave 0, W0 table), `src/undo/stack.ts`, `src/undo/stack.test.ts`, `tests/fragments-panel.spec.ts`; read only: `src/actions/defs/edit.ts`, `src/app/writerBridge.ts`, `src/app/Topbar.tsx`, `src/app/useGoals.ts`, `src/app/pdfUploads.ts`, `src/app/sidebarHandlers.ts`
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `extract` and `mutate` stayed in `src/App.tsx`; Wave 0 added two more copies of `mutate`'s three-argument type (`src/app/pdfUploads.ts`, `src/app/sidebarHandlers.ts`; the other new files declare only the one-argument form), which stay as they are like the other three.`

Symbols verified in the tree: `extract`, `mutate` (definition and three-argument type) in `src/App.tsx`; the three-argument `mutate` type copies are in `src/app/writerBridge.ts`, `Topbar.tsx`, `useGoals.ts`, `pdfUploads.ts`, `sidebarHandlers.ts` (the other new files, `MainPane`, `CitationCardFloat`, `FragmentAside`, `ResearchAside`, declare only the one-argument form).

Board: paths to add: none; stale paths: none.

### FX-11  (board task T832, held; in PLAN-FX.md)
Old Files line:
```
- Files: `tests/pages-zoom.spec.ts`, `src/editor/pagination.ts`, `src/editor/pageMeasure.ts`, `src/editor/editor.css`, `src/editor/usePaneScale.ts` (the fit code after W0-7), `src/editor/WriterShell.tsx` (the zoom-change code and `fitScale` after W0-S; or the Wave 0 file that holds it: see the W0 table); read only: `tests/pages-helpers.ts`, `src/editor/staticPagination.ts`, `src/components/PagedSheet.tsx`, `src/editor/documentFont.ts`, `src/editor/SectionBody.tsx`
```
New Files line:
```
- Files: `tests/pages-zoom.spec.ts`, `src/editor/pagination.ts`, `src/editor/pageMeasure.ts`, `src/editor/editor.css`, `src/editor/usePaneScale.ts` (made by W0-7: the fit effect, the scroll margin and the current-page effect), `src/editor/WriterShell.tsx` (made by W0-S: the `fitScale` state and the page zoom in `pageStyle`); read only: `tests/pages-helpers.ts`, `src/editor/staticPagination.ts`, `src/components/PagedSheet.tsx`, `src/editor/documentFont.ts`, `src/editor/SectionBody.tsx`
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the fit effect moved to `src/editor/usePaneScale.ts`; the `fitScale` state and the page zoom (`pageStyle`) are in `src/editor/WriterShell.tsx`; both were in `src/Writer.tsx`.`

Symbols verified in the tree: `fitScale` state and `pageStyle` (`--paper-zoom`, `zoom`) in `src/editor/WriterShell.tsx`; fit effect, `setCurrentPage`, scroll margin in `src/editor/usePaneScale.ts`.

Board: paths to add: none; stale paths: none.

### FX-20  (board task T841, held; in PLAN-FX.md)
Old Files line:
```
- Files: `src/toolbar/groups/insert.tsx`, `src/editor/FormatBar.tsx` (made by W0-6: after Wave 0 it holds the image insert state, `pendingFile`, `altInputRef` and the effect that focuses it; or the Wave 0 file that holds it: see the W0 table), `tests/my-images.spec.ts`; read only: `src/components/Popover.tsx`, `src/editor/WriterShell.tsx`, `docs/design-system.md`
```
New Files line:
```
- Files: `src/toolbar/groups/insert.tsx`, `src/editor/FormatBar.tsx` (made by W0-6: it holds the image insert state, `pendingFile`, `altInputRef` and the effect that focuses it), `tests/my-images.spec.ts`; read only: `src/components/Popover.tsx`, `src/editor/WriterShell.tsx`, `docs/design-system.md`
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the image insert state, `pendingFile`, `altInputRef` and the effect that focuses it moved to `src/editor/FormatBar.tsx` (verified there); `.writer-scroll` is drawn by `src/editor/WriterShell.tsx`.`

Symbols verified in the tree: `altInputRef`, `pendingFile`, `handleCommitImage` and the effect that focuses the alt field, all in `src/editor/FormatBar.tsx`; `.writer-scroll` in `src/editor/WriterShell.tsx`.

Board: paths to add: none; stale paths: none.

### FX-21  (board task T842, held; in PLAN-FX.md)
Old Files line:
```
- Files: create `src/actions/defs/imageAlt.ts`, `src/actions/context.ts`, `src/editor/WriterShell.tsx` (made by W0-S: the `onWriterCommands` hand-up where `WriterCommands` are made), `src/editor/FormatBar.tsx` (made by W0-6: the image insert state and the popover), `src/toolbar/groups/insert.tsx`, `src/toolbar/core.ts`, `tests/my-images.spec.ts`; or the Wave 0 files that hold these symbols: see the W0 table; read only: `src/editor/media.ts`, `src/actions/defs/insert.ts`, `src/actions/menuModel.ts`
```
New Files line:
```
- Files: create `src/actions/defs/imageAlt.ts`, `src/actions/context.ts`, `src/editor/WriterShell.tsx` (made by W0-S: the `onWriterCommands` hand-up where `WriterCommands` are made), `src/editor/FormatBar.tsx` (made by W0-6: the image insert state and the popover), `src/toolbar/groups/insert.tsx`, `src/toolbar/core.ts`, `tests/my-images.spec.ts`; read only: `src/editor/media.ts`, `src/actions/defs/insert.ts`, `src/actions/menuModel.ts`
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the `onWriterCommands` hand-up and the `actionCtx` `writer` member are in `src/editor/WriterShell.tsx`, the image insert state and popover in `src/editor/FormatBar.tsx` (both verified); none are in `src/Writer.tsx` any more.`

Symbols verified in the tree: `onWriterCommands` hand-up (`handUp`) and the `writer:` member of `actionCtx` in `src/editor/WriterShell.tsx`; image insert state in `src/editor/FormatBar.tsx`.

Board: paths to add: none; stale paths: none.

### HS-6  (board task T873, held; in PLAN-HS.md)
Old Files line:
```
- Files: `src/history/HistoryPanel.tsx`, `src/history/history.css`, `src/styles.css`, `src/App.tsx`, create `tests/p07-hs-recovery.spec.ts`, `tests/my-history.spec.ts`, `tests/fp-quiet-scroll.spec.ts`; read only: `src/components/scroll-fade.css`, `src/history/TimeSlider.tsx`.
```
New Files line:
```
- Files: `src/history/HistoryPanel.tsx`, `src/history/history.css`, `src/styles.css`, `src/App.tsx`, `src/app/historyProps.ts`, create `tests/p07-hs-recovery.spec.ts`, `tests/my-history.spec.ts`, `tests/fp-quiet-scroll.spec.ts`; read only: `src/components/scroll-fade.css`, `src/history/TimeSlider.tsx`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `showVersions` stayed in `src/App.tsx`, but `makeHistoryProps` in `src/app/historyProps.ts` (W0-13) now builds `HistoryAside`'s `onShow` and types `showVersions` as `(automatic?: boolean) => void`, so that file joins this card.`

Symbols verified in the tree: `showVersions` defined in `src/App.tsx`; `makeHistoryProps` (`onShow: showVersions`, input type `showVersions: (automatic?: boolean) => void`) in `src/app/historyProps.ts`; `goToDestination` calls it in App.

Board: paths to add: `src/app/historyProps.ts`; stale paths: none.

### KB-13  (board task T854, held; in PLAN-KB.md)
Old Files line:
```
- Files: `src/app/EditorArea.tsx` (or the file Wave 0 moved the pane list into), `tests/split-view.spec.ts`
```
New Files line:
```
- Files: `src/app/EditorArea.tsx` (Wave 0 left the pane list and its `SplitDivider`s here; the new MainPane file only renders `EditorArea`), `tests/split-view.spec.ts`
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `EditorArea` kept the pane list and the `SplitDivider`s (verified); `src/app/MainPane.tsx` (W0-20) only mounts `EditorArea`.`

Symbols verified in the tree: `SplitDivider` and `.split-panes` in `src/app/EditorArea.tsx`; `src/app/MainPane.tsx` renders `<EditorArea>` only.

Board: paths to add: none; stale paths: none.

### KB-14  (board task T855, held; in PLAN-KB.md)
Old Files line:
```
- Files: `src/app/Topbar.tsx`, `src/app/HealthPopover.tsx`, create `tests/kb-saved-popover.spec.ts`; read only: `tests/tables-context.spec.ts`, `src/Writer.tsx`
```
New Files line:
```
- Files: `src/app/Topbar.tsx`, `src/app/HealthPopover.tsx`, create `tests/kb-saved-popover.spec.ts`; read only: `tests/tables-context.spec.ts`, `src/editor/useSectionEditor.ts` (the Shift+F10 and ContextMenu key handler), `src/editor/WriterShell.tsx` (renders `TableContextMenu`)
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `src/Writer.tsx` is a one-line re-export; the table-menu key handler is in `src/editor/useSectionEditor.ts` and the `TableContextMenu` render in `src/editor/WriterShell.tsx` (read only here).`

Symbols verified in the tree: Shift+F10 / ContextMenu key handler in `src/editor/useSectionEditor.ts`; `TableContextMenu` render in `src/editor/WriterShell.tsx`.

Board: paths to add: none; stale paths: none.

### MN-8  (board task T870, held; in PLAN-MN.md)
Old Files line:
```
- Files: `src/App.tsx` (or the file Wave 0 moved `snapshot` and its `title` into: find by `Keep a named snapshot`), `src/history/HistoryPanel.tsx` (words only; part HS owns the screen), `tests/command-palette.spec.ts`, `tests/fp-version-pages.spec.ts`, `tests/fp-quiet-scroll.spec.ts` (comments only if they say "Versions panel"), create `src/historyWords.test.ts`.
```
New Files line:
```
- Files: `src/App.tsx` (the `snapshot` function and its dialog title `Keep a named snapshot`; Wave 0 left both in App), `src/history/HistoryPanel.tsx` (words only; part HS owns the screen), `tests/command-palette.spec.ts`, `tests/fp-version-pages.spec.ts`, `tests/fp-quiet-scroll.spec.ts` (comments only if they say "Versions panel"), create `src/historyWords.test.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `snapshot` and its "Keep a named snapshot" dialog title stayed in `src/App.tsx` (verified); `src/app/historyProps.ts` and `src/app/sidebarHandlers.ts` only pass `snapshot` on.`

Symbols verified in the tree: `snapshot` and the `"Keep a named snapshot"` title in `src/App.tsx` (only passed through in `historyProps.ts` and `sidebarHandlers.ts`).

Board: paths to add: none; stale paths: none.

### MN-10  (board task T879, held; in PLAN-MN.md)
Old Files line:
```
- Files: `src/actions/context.ts` (`WriterCommands`), `src/actions/defs/view.ts`, `src/editor/WriterShell.tsx` (made by W0-S: the `writer` member of the `actionCtx` object and the hand-up object; find both by `togglePageView`; if Wave 0 put them elsewhere, the file that holds `togglePageView`), `src/app/overlays/MenuBridge.tsx`, `src/actions/menuModel.ts` (the `MENU_REFRESH` constant only), `src/actions/menuModel.test.ts`, `src/actions/pageView.test.ts`, `tests/w0-palette-list.spec.ts` (two lines), `tests/shortcuts.spec.ts` (the "Show formatting bar" lines), create `tests/mn-menu-refresh.spec.ts`.
```
New Files line:
```
- Files: `src/actions/context.ts` (`WriterCommands`), `src/actions/defs/view.ts`, `src/editor/WriterShell.tsx` (made by W0-S: the `writer` member of the `actionCtx` object and the hand-up object; find both by `togglePageView`; verified: both are in this file), `src/app/overlays/MenuBridge.tsx`, `src/actions/menuModel.ts` (the `MENU_REFRESH` constant only), `src/actions/menuModel.test.ts`, `src/actions/pageView.test.ts`, `tests/w0-palette-list.spec.ts` (two lines), `tests/shortcuts.spec.ts` (the "Show formatting bar" lines), create `tests/mn-menu-refresh.spec.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): verified: `togglePageView` (the `actionCtx` `writer` member and the hand-up object) is in `src/editor/WriterShell.tsx`, nowhere else under `src/editor/` or `src/app/`.`

Symbols verified in the tree: `togglePageView` (the `actionCtx` `writer` member and the hand-up object) in `src/editor/WriterShell.tsx` only.

Board: paths to add: none; stale paths: none.

### RD-3  (board task T908, held; in PLAN-RD.md)
Old Files line:
```
- Files: `src/app/ReadView.tsx`; create `src/app/readContent.ts`; create `src/app/readContent.test.ts`; `src/styles.css` (only the `.read-title span` rule, removed); `tests/my-read-contents.spec.ts`; `tests/scrollspy.spec.ts`; create `tests/rd-read-paper.spec.ts`. read only: `src/components/ReadDocument.tsx`, `src/components/PagedSheet.tsx`, `src/editor/staticPagination.ts`, `src/components/scrollspy.ts`, `src/history/VersionPages.tsx`, `src/App.tsx`, `src/components/paged-sheet.css`, `tests/fb-paged-read.spec.ts`, `tests/pages-helpers.ts`.
```
New Files line:
```
- Files: `src/app/ReadView.tsx`; create `src/app/readContent.ts`; create `src/app/readContent.test.ts`; `src/styles.css` (only the `.read-title span` rule, removed); `tests/my-read-contents.spec.ts`; `tests/scrollspy.spec.ts`; create `tests/rd-read-paper.spec.ts`. read only: `src/components/ReadDocument.tsx`, `src/components/PagedSheet.tsx`, `src/editor/staticPagination.ts`, `src/components/scrollspy.ts`, `src/history/VersionPages.tsx`, `src/app/MainPane.tsx` (the `<ReadView>` mount, W0-20), `src/App.tsx` (the `<ReadSectionNav>` mount), `src/components/paged-sheet.css`, `tests/fb-paged-read.spec.ts`, `tests/pages-helpers.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the `<ReadView>` mount moved from `src/App.tsx` to `src/app/MainPane.tsx` (read only here); `<ReadSectionNav>` and `useSidebarSpy` (which calls `useReadSpy`) stayed wired from `src/App.tsx`.`

Symbols verified in the tree: `<ReadView>` mount in `src/app/MainPane.tsx`; `<ReadSectionNav>` mount and the `useSidebarSpy` call in `src/App.tsx`; `useReadSpy` is called in `src/app/useSidebarSpy.ts`.

Board: paths to add: none; stale paths: none.

### RD-4  (board task T909, held; in PLAN-RD.md)
Old Files line:
```
- Files: `tests/ap-editor-page-labels.spec.ts`; only if the cause is there: `src/editor/PageLabels.tsx`, `src/editor/editor.css`, `src/editor/WriterShell.tsx` (made by W0-S: it holds the `pageVars` block after Wave 0; or the Wave 0 file that holds it: see the W0 table), `src/App.tsx` (the template-to-project copy). read only: `src/templates.ts`, `src/research/documentSettingsDefaults.ts`, `src/editor/indent.ts`, `src/editor/formatting.ts`, `src/layoutTraits.ts`, `src/components/PagedSheet.tsx`, `docs/agent-work/2026-12-09-0.6.0/NATIVE-2-LIBRARY.md` (the SIT2 APA recipe, line 196).
```
New Files line:
```
- Files: `tests/ap-editor-page-labels.spec.ts`; only if the cause is there: `src/editor/PageLabels.tsx`, `src/editor/editor.css`, `src/editor/WriterShell.tsx` (made by W0-S: it holds the `pageVars` block, `--document-indent` among them), `src/App.tsx` (the template-to-project copy). read only: `src/templates.ts`, `src/research/documentSettingsDefaults.ts`, `src/editor/indent.ts`, `src/editor/formatting.ts`, `src/layoutTraits.ts`, `src/components/PagedSheet.tsx`, `docs/agent-work/2026-12-09-0.6.0/NATIVE-2-LIBRARY.md` (the SIT2 APA recipe, line 196).
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the `pageVars` block (`--document-indent`, `--document-font`, `--page-count`) is in `src/editor/WriterShell.tsx` (verified); the template-to-project copy (`p.documentSettings = { ...template.settings }`) stayed in `src/App.tsx`.`

Symbols verified in the tree: `pageVars` block (`--document-indent`, `--document-font`, `--page-count`) in `src/editor/WriterShell.tsx` (`--page-count` also set in `SectionBody.tsx`); `p.documentSettings = { ...template.settings }` in `src/App.tsx`.

Board: paths to add: none; stale paths: none.

### RD-7  (board task T912, held; in PLAN-RD.md)
Old Files line:
```
- Files: `src/app/ReadSectionNav.tsx`; `src/App.tsx` (the `<ReadSectionNav>` mount only); `src/styles.css` (the `.proximity-nav` rules); `src/components/paged-sheet.css` (the shared Page-view `padding-inline` value only); `tests/scrollspy.spec.ts`; `tests/appearance.spec.ts`. read only: `src/components/scrollspy.ts`, `docs/design-system.md` ("Line rail").
```
New Files line:
```
- Files: `src/app/ReadSectionNav.tsx`; `src/App.tsx` (the `<ReadSectionNav>` mount only); `src/styles.css` (the `.proximity-nav` rules); `src/components/paged-sheet.css` (the shared Page-view `padding-inline` value only); `tests/scrollspy.spec.ts`; `tests/appearance.spec.ts`. read only: `src/components/scrollspy.ts`, `docs/design-system.md` ("Line rail").
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the `<ReadSectionNav>` mount stayed in `src/App.tsx`; `readActiveId` now comes from `useSidebarSpy` (`src/app/useSidebarSpy.ts`, W0-14), which App destructures, so the Files line is unchanged.`

Symbols verified in the tree: `<ReadSectionNav mode sections>` mount in `src/App.tsx`; `readActiveId` destructured in App from `useSidebarSpy` (`src/app/useSidebarSpy.ts`).

Board: paths to add: none; stale paths: none.

### RD-8  (board task T913, held; in PLAN-RD.md)
Old Files line:
```
- Files: `src/research/BibliographyPage.tsx`; `src/components/paged-sheet.css`; `tests/ap-references.spec.ts`. read only: `src/App.tsx` (the `<BibliographyPage>` mount: `settings={project.documentSettings}` already passes the whole stored settings), `src/editor/documentFont.ts` (`documentFontStack`), `src/fonts/registry.ts` (`useInterfaceFont`), `src/research/documentSettingsDefaults.ts` (`editorSettings`, `StoredDocumentSettings`), `src/layoutTraits.ts`.
```
New Files line:
```
- Files: `src/research/BibliographyPage.tsx`; `src/components/paged-sheet.css`; `tests/ap-references.spec.ts`. read only: `src/app/MainPane.tsx` (the `<BibliographyPage>` mount, moved there by W0-20: `settings={project.documentSettings}` already passes the whole stored settings), `src/editor/documentFont.ts` (`documentFontStack`), `src/fonts/registry.ts` (`useInterfaceFont`), `src/research/documentSettingsDefaults.ts` (`editorSettings`, `StoredDocumentSettings`), `src/layoutTraits.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the `<BibliographyPage>` mount moved from `src/App.tsx` to `src/app/MainPane.tsx` (read only here).`

Symbols verified in the tree: `<BibliographyPage settings={project.documentSettings} traits={projectLayout(project)}>` mount in `src/app/MainPane.tsx`.

Board: paths to add: none; stale paths: none.

### SB-1  (board task T983, held; in PLAN-SB.md)
Old Files line:
```
- Files: `src/components/ProjectSidebar.tsx`, `src/App.tsx` (the `<ProjectSidebar` mount, found by name; or the file Wave 0 moved it to), create `tests/sb-panel-heading.spec.ts`. read only: `tests/appearance.spec.ts`, `tests/sidebar-selection.spec.ts`, `docs/design-system.md` "Sidebar selection" and "Floating layout" ("When the card shows").
```
New Files line:
```
- Files: `src/components/ProjectSidebar.tsx`, `src/App.tsx` (the `<ProjectSidebar` mount; Wave 0 left it in App; `showCard` comes from the `useFloatLayout` hook), create `tests/sb-panel-heading.spec.ts`. read only: `tests/appearance.spec.ts`, `tests/sidebar-selection.spec.ts`, `docs/design-system.md` "Sidebar selection" and "Floating layout" ("When the card shows").
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the `<ProjectSidebar` mount stayed in `src/App.tsx` (verified); `showCard` is now computed in `src/app/useFloatLayout.ts` (W0-15) and App destructures it, so this card still only adds the `cardOpen={showCard}` prop line in App.`

Symbols verified in the tree: `<ProjectSidebar` mount in `src/App.tsx`; `showCard` defined in `src/app/useFloatLayout.ts` and destructured in App.

Board: paths to add: none; stale paths: none.

### WS-1  (board task T939, held; in PLAN-WS.md)
Old Files line:
```
- Files: create `src/app/useWorkspaceFit.ts`, `src/app/asideResizer.tsx`, `src/components/ProjectSidebar.tsx`, `src/App.tsx` (or the files Wave 0 moved `dockedRoom`, `openPdfBeside`, `refuseThirdPane` and the aside elements into: see the W0 table), create `tests/ws-fit.spec.ts`. read only: `src/app/workspaceFit.ts` (made by WS-16), `src/split.ts`, `src/components/floating.ts`, `src/editor/formatting.ts`, `src/sidebarPreferences.ts`, `src/styles.css`, `src/editor/editor.css`.
```
New Files line:
```
- Files: create `src/app/useWorkspaceFit.ts`, `src/app/asideResizer.tsx`, `src/components/ProjectSidebar.tsx`, `src/App.tsx` (`openPdfBeside`, `refuseThirdPane`, the `useFloatLayout` call and the Research and Fragments aside mounts stayed in App), `src/app/useFloatLayout.ts` (`dockedRoom` and `noticeClear` moved here by W0-15), create `tests/ws-fit.spec.ts`. read only: `src/app/workspaceFit.ts` (made by WS-16), `src/split.ts`, `src/components/floating.ts`, `src/editor/formatting.ts`, `src/sidebarPreferences.ts`, `src/styles.css`, `src/editor/editor.css`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `dockedRoom` and `noticeClear` moved from `src/App.tsx` into `src/app/useFloatLayout.ts` (W0-15), which takes one `asideWidth` input from App for both; `openPdfBeside`, `refuseThirdPane`, `asideWidth` and the aside mounts stayed in `src/App.tsx`. OPEN QUESTION for the coordinator (REPOINT-0, Undecided): step 5 wants `noticeClear` fed `workspace.panelWidth` and `dockedRoom` the stored width, which the hook's single input cannot carry.`

Symbols verified in the tree: `dockedRoom`, `noticeClear`, `showCard`, `floatFitRaw` in `src/app/useFloatLayout.ts` (one `asideWidth` input); `openPdfBeside`, `refuseThirdPane`, `asideWidth`/`setAsideWidth`, `AsideResizer`, `focusSource` and the aside mounts in `src/App.tsx`.

Board: paths to add: `src/app/useFloatLayout.ts`; stale paths: none.

### WS-2  (board task T975, held; in PLAN-WS.md)
Old Files line:
```
- Files: `src/components/layout.css`, the file that holds `fitToolbar` (R1 S5: `src/editor/FormatBar.tsx`; else `src/editor/WriterShell.tsx` made by W0-S), `src/app/Topbar.tsx`, `src/components/PaneFooter.tsx`, `src/editor/FindBar.tsx` (the two `.bar` rows only), create `tests/ws-work-column.spec.ts`; and only the specs of step 6 that fail, each registered on the board task before it is edited. read only: `src/editor/editor.css`, `src/components/floating.css`, `src/app/HealthPopover.tsx`, `src/export/ExportMenu.tsx`, `docs/agent-work/2026-12-09-0.6.0/library/shots/editor--main--full--light.png`, `find--bar--replace--light.png`.
```
New Files line:
```
- Files: `src/components/layout.css`, `src/editor/FormatBar.tsx` (made by W0-6: it holds `fitToolbar`, `OVERFLOW_ORDER` and the More button), `src/app/Topbar.tsx`, `src/components/PaneFooter.tsx`, `src/editor/FindBar.tsx` (the two `.bar` rows only), create `tests/ws-work-column.spec.ts`; and only the specs of step 6 that fail, each registered on the board task before it is edited. read only: `src/editor/editor.css`, `src/components/floating.css`, `src/app/HealthPopover.tsx`, `src/export/ExportMenu.tsx`, `docs/agent-work/2026-12-09-0.6.0/library/shots/editor--main--full--light.png`, `find--bar--replace--light.png`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `fitToolbar`, `OVERFLOW_ORDER` and the `.format-bar` markup moved to `src/editor/FormatBar.tsx` (verified); `src/editor/WriterShell.tsx` no longer needs registering for this card (stale path).`

Symbols verified in the tree: `fitToolbar`, `OVERFLOW_ORDER`, the More button and `.format-bar` in `src/editor/FormatBar.tsx`.

Board: paths to add: none; stale paths: `src/editor/WriterShell.tsx`.

### WS-3  (board task T978, held; in PLAN-WS.md)
Old Files line:
```
- Files: `src/toolbar/core.ts`, `src/toolbar/groups/zoom.tsx`, `src/components/Dropdown.tsx`, the file that builds the toolbar context and holds `fitScale` (`src/editor/WriterShell.tsx` made by W0-S, or `src/editor/FormatBar.tsx`/`src/editor/usePaneScale.ts` if W0 put them there), create `tests/ws-fit-label.spec.ts`; and only the specs of step 5 that fail, each registered on the board task before it is edited. read only (other groups' use of `ToolbarContext`): `src/toolbar/groups/aids.tsx`, `src/toolbar/groups/align.tsx`, `src/toolbar/groups/colour.tsx`, `src/toolbar/groups/font.tsx`, `src/toolbar/groups/history.tsx`, `src/toolbar/groups/indent.tsx`, `src/toolbar/groups/insert.tsx`, `src/toolbar/groups/link.tsx`, `src/toolbar/groups/lists.tsx`, `src/toolbar/groups/marks.tsx`, `src/toolbar/groups/outline.tsx`, `src/toolbar/groups/paragraph.tsx`, `src/toolbar/groups/right.tsx`, `src/toolbar/groups/setup.tsx`, `src/toolbar/groups/size.tsx`, `src/toolbar/groups/spacing.tsx`, `src/toolbar/groups/view.tsx`, `src/app/workspaceFit.ts`.
```
New Files line:
```
- Files: `src/toolbar/core.ts`, `src/toolbar/groups/zoom.tsx`, `src/components/Dropdown.tsx`, `src/editor/FormatBar.tsx` (made by W0-6: it builds the `t: ToolbarContext` object), `src/editor/WriterShell.tsx` (made by W0-S: it holds the `fitScale` state and renders `FormatBar`), create `tests/ws-fit-label.spec.ts`; and only the specs of step 5 that fail, each registered on the board task before it is edited. read only (other groups' use of `ToolbarContext`): `src/toolbar/groups/aids.tsx`, `src/toolbar/groups/align.tsx`, `src/toolbar/groups/colour.tsx`, `src/toolbar/groups/font.tsx`, `src/toolbar/groups/history.tsx`, `src/toolbar/groups/indent.tsx`, `src/toolbar/groups/insert.tsx`, `src/toolbar/groups/link.tsx`, `src/toolbar/groups/lists.tsx`, `src/toolbar/groups/marks.tsx`, `src/toolbar/groups/outline.tsx`, `src/toolbar/groups/paragraph.tsx`, `src/toolbar/groups/right.tsx`, `src/toolbar/groups/setup.tsx`, `src/toolbar/groups/size.tsx`, `src/toolbar/groups/spacing.tsx`, `src/toolbar/groups/view.tsx`, `src/app/workspaceFit.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the toolbar context is built in `src/editor/FormatBar.tsx` (no `fitScale` there yet) and `fitScale` is state in `src/editor/WriterShell.tsx` (the fit effect that sets it is in `src/editor/usePaneScale.ts`, which needs no edit here); both files are named, `usePaneScale.ts` is not registered for this card.`

Symbols verified in the tree: `t: ToolbarContext` built in `src/editor/FormatBar.tsx` (no `fitScale` there yet); `fitScale` state in `src/editor/WriterShell.tsx`; the fit effect that sets it is in `src/editor/usePaneScale.ts`.

Board: paths to add: none; stale paths: `src/editor/usePaneScale.ts`.

### WS-5  (board task T980, held; in PLAN-WS.md)
Old Files line:
```
- Files: create `src/editor/currentPage.ts`, create `src/editor/currentPage.test.ts`, the file that holds the current-page scroll listener (`src/editor/WriterShell.tsx` made by W0-S, or `src/editor/usePaneScale.ts` per R1 S6), create `tests/ws-footer-page.spec.ts`. read only: `src/components/PaneFooter.tsx`, `src/editor/formatting.ts` (`paperGeometry`), `tests/split-view.spec.ts`.
```
New Files line:
```
- Files: create `src/editor/currentPage.ts`, create `src/editor/currentPage.test.ts`, `src/editor/usePaneScale.ts` (made by W0-7: the current-page `scroll` listener, `setCurrentPage`), create `tests/ws-footer-page.spec.ts`. read only: `src/components/PaneFooter.tsx`, `src/editor/formatting.ts` (`paperGeometry`), `tests/split-view.spec.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the current-page `scroll` listener (`setCurrentPage`, the `pitch / 3` formula) moved to `src/editor/usePaneScale.ts` (verified); `src/editor/WriterShell.tsx` no longer needs registering for this card (stale path).`

Symbols verified in the tree: `setCurrentPage` scroll listener with the `pitch / 3` formula in `src/editor/usePaneScale.ts`; `currentPage` state in `WriterShell.tsx`.

Board: paths to add: none; stale paths: `src/editor/WriterShell.tsx`.

### WS-9  (board task T991, held; in PLAN-WS.md)
Old Files line:
```
- Files: `src/components/Notice.tsx`, `tests/notice.spec.ts`. read only: `src/styles.css` (`.notice`), `src/components/pane-footer.css`, `src/editor/editor.css` (`.writer-scroll`, `.editor-paper`), `src/App.tsx` (`noticeClear`, the `style` it passes), `src/settings/defs/footer.ts` (the goals item), `tests/editor-sync.ts`.
```
New Files line:
```
- Files: `src/components/Notice.tsx`, `tests/notice.spec.ts`. read only: `src/styles.css` (`.notice`), `src/components/pane-footer.css`, `src/editor/editor.css` (`.writer-scroll`, `.editor-paper`), `src/app/useFloatLayout.ts` (`noticeClear`, made by W0-15), `src/App.tsx` (the `style` it passes to `Notice`), `src/settings/defs/footer.ts` (the goals item), `tests/editor-sync.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `noticeClear` is now computed in `src/app/useFloatLayout.ts` (read only here); App still passes it to `Notice` as the `style`. Read-only pointers only, so the card stays `Early: yes`.`

Symbols verified in the tree: `noticeClear` computed in `src/app/useFloatLayout.ts`; `<Notice` and its `style` in `src/App.tsx`.

Board: paths to add: none; stale paths: none.

### WS-11  (board task T994, held; in PLAN-WS.md)
Old Files line:
```
- Files: the file that holds `hidesBar` and the focus reveal (`src/editor/useFocusBarReveal.ts` per R1 S4, else `src/editor/WriterShell.tsx` made by W0-S), `src/styles.css` (`.editor-area .split-toolbar`), create `tests/ws-focus-split.spec.ts`. read only: `src/editor/toolbar-motion.css`, `src/app/paneWriter.tsx`, `research/R3-panel-editor-causes.md` section 7, `docs/design-system.md` "Focus mode".
```
New Files line:
```
- Files: `src/editor/useFocusBarReveal.ts` (made by W0-5: `hidesBar` and the focus reveal), `src/editor/WriterShell.tsx` (made by W0-S: the `data-focus-toolbar` attribute step 2 changes), `src/styles.css` (`.editor-area .split-toolbar`), create `tests/ws-focus-split.spec.ts`. read only: `src/editor/toolbar-motion.css`, `src/app/paneWriter.tsx`, `research/R3-panel-editor-causes.md` section 7, `docs/design-system.md` "Focus mode".
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): `hidesBar` and the reveal moved to `src/editor/useFocusBarReveal.ts`; the `data-focus-toolbar` attribute (step 2) is drawn in `src/editor/WriterShell.tsx` (both verified).`

Symbols verified in the tree: `hidesBar` defined in `src/editor/useFocusBarReveal.ts` (read in `FormatBar.tsx`); `data-focus-toolbar` attribute in `src/editor/WriterShell.tsx`.

Board: paths to add: none; stale paths: none.

### WS-14  (board task T982, held; in PLAN-WS.md)
Old Files line:
```
- Files: `src/App.tsx` (or `src/app/MainPane.tsx`, wherever Wave 0 left the single-pane `PaneFooter` element), `src/components/PaneFooter.tsx`, create `tests/ws-footer-counts.spec.ts`. read only: `src/settings/defs/footer.ts`.
```
New Files line:
```
- Files: `src/App.tsx` (the single-pane `PaneFooter` element; Wave 0 left it in App, the new MainPane file holds no footer), `src/components/PaneFooter.tsx`, create `tests/ws-footer-counts.spec.ts`. read only: `src/settings/defs/footer.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the single-pane `<PaneFooter side="single"` stayed in `src/App.tsx` (verified); `src/app/MainPane.tsx` is not registered for this card (stale path).`

Symbols verified in the tree: `<PaneFooter side="single"` in `src/App.tsx` (MainPane has none).

Board: paths to add: none; stale paths: `src/app/MainPane.tsx`.

### WS-18  (board task T989, held; in PLAN-WS.md)
Old Files line:
```
- Files: `src/app/ResearchAside.tsx`, `src/App.tsx` (only where the cause is: the Research heading's open path and `focusSource`; or the Wave 0 file that holds it: see the W0 table), create `tests/ws-narrow-return.spec.ts`. read only: `src/research/ResearchPanel.tsx` (`div.research-body`, made by RS-1), `src/app/workspaceFit.ts`, `src/components/ProjectSidebar.tsx`, `tests/fp-research-rail.spec.ts`.
```
New Files line:
```
- Files: `src/app/ResearchAside.tsx`, `src/App.tsx` (only where the cause is: the `focusSource` state and the Research aside mount), `src/app/sidebarHandlers.ts` (only where the cause is: `onDestination`, the Research heading's open path, moved there by W0-16), create `tests/ws-narrow-return.spec.ts`. read only: `src/research/ResearchPanel.tsx` (`div.research-body`, made by RS-1), `src/app/workspaceFit.ts`, `src/components/ProjectSidebar.tsx`, `tests/fp-research-rail.spec.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the Research heading's open path (`onDestination`, `onCollectionSelect`) moved to `makeSidebarHandlers` in `src/app/sidebarHandlers.ts`; the `focusSource` state and the aside mounts stayed in `src/App.tsx`.`

Symbols verified in the tree: `onDestination`, `onCollectionSelect` (Research heading open path) in `src/app/sidebarHandlers.ts`; `focusSource` state and aside mounts in `src/App.tsx`.

Board: paths to add: `src/app/sidebarHandlers.ts`; stale paths: none.

### WS-19  (board task T995, held; in PLAN-WS.md)
Old Files line:
```
- Files: the file that holds the fit-scale effect (`src/editor/usePaneScale.ts` per R1 S6, else `src/editor/WriterShell.tsx` made by W0-S), `src/editor/editor.css` (the `.is-paged` rule only), create `tests/ws-narrow-split.spec.ts`. read only: `src/split.ts`, `src/app/EditorArea.tsx`, `src/app/workspaceFit.ts`, `src/editor/SideRuler.tsx`, `tests/editor-sync.ts`.
```
New Files line:
```
- Files: `src/editor/usePaneScale.ts` (made by W0-7: the fit-scale effect), `src/editor/editor.css` (the `.is-paged` rule only), create `tests/ws-narrow-split.spec.ts`. read only: `src/split.ts`, `src/app/EditorArea.tsx`, `src/app/workspaceFit.ts`, `src/editor/SideRuler.tsx`, `tests/editor-sync.ts`.
```
Note line added: `- After Wave 0 (re-pointed 2026-12-14 at c6fe445): the fit-scale effect moved to `src/editor/usePaneScale.ts` (verified; `viewport` is its input); `src/editor/WriterShell.tsx` no longer needs registering for this card (stale path).`

Symbols verified in the tree: fit-scale effect (reads `viewport.current`) in `src/editor/usePaneScale.ts`.

Board: paths to add: none; stale paths: `src/editor/WriterShell.tsx`.

## Cards checked and left as they were (already point at the right file after Wave 0)

The part files were written after the Wave 0 table existed, so these already name the post-Wave-0 files. I verified each symbol they rely on in the real tree.

| Card | Why no edit |
|---|---|
| FX-5 | read only `src/App.tsx`; `mutate`, `undoProject` stayed in App (Must not move) |
| FX-7 | edits `mutate`'s third-argument type in `src/App.tsx`; it stays in App |
| HS-9 | `addAnnotation` and `setNameDialog` stayed in `src/App.tsx` (`MainPane.tsx` and `sidebarHandlers.ts` only pass `addAnnotation` on) |
| HS-10 | already reads `src/editor/WriterShell.tsx` for `.writer-slot` (header and footer slots verified there) |
| PJ-8 | read only `src/App.tsx`; the Chicago template (`[Your name]`...) is still in App |
| RS-9, RS-10 | already name `src/app/CitationCardFloat.tsx`; `openCard`, `closeCard`, `cardReturn`, `cardBox`, `cardEpoch`, the card layout effects and `--card-max-height` stayed in `src/App.tsx` |
| RD-5, RD-12 | `PLAN-RD.md` line 49 said Decision 11 might re-point them; both hold only `src/app/ReadView.tsx` (and CSS and specs), which did not move, and neither names App or the mounts |
| SC-5 | read only App values (`writing`, `destination`, `preview`) are still in App |
| SC-7 | already holds `WriterShell.tsx`, `MainPane.tsx`, `App.tsx`; `registerEditor`, `paneEditors`, `callbacksFor` stayed in App |
| SC-9, SC-22 | already name `useSectionEditor.ts` (`initialContentRef`, `handleKeyDown`), `SectionBody.tsx`, `WriterShell.tsx` |
| SC-10, SC-13, SC-15, SC-19, SC-24 | already name `src/App.tsx` (`remountEditors`, `rename`, structure code), `WriterShell.tsx`, `EditorArea.tsx`; each verified in place |
| SC-11 | already names `useSidebarSpy.ts`, `MainPane.tsx`, `usePaneScale.ts`, `WriterShell.tsx`; the single `<PaneFooter` and the `spyProgress` use stay in App |
| SC-16 | already names `sidebarHandlers.ts`, `SectionBody.tsx` (`takePendingFind`) |
| SC-1, SC-6, SC-8, SC-12, SC-17, SC-21 | already name `WriterShell`, `SectionBody`, `useSectionEditor`, `usePaneScale`, `useFloatLayout` |
| KB-1, KB-21, TB-2, TB-3, TB-5, TB-11 | already name `FormatBar.tsx` / `useFocusBarReveal.ts` (`focusToolbarNow` is in `useFocusBarReveal.ts`) |
| MN-3 | edits `HealthPopover.tsx`, `paneWriter.tsx`, `EditorArea.tsx` only; none moved |
| RS-1 | read-only mention that App reads the aside's bounding box (`refuseThirdPane`); still true |
| FIN-1 to FIN-5 | no Files line names `src/Writer.tsx` or `src/App.tsx`; FIN-1 step 5 is still right |
| KB-6, KB-8, KB-10, MN-23, PJ-3, PJ-4, PJ-7, PJ-11, PJ-12, FX-14 | they edit `src/components/ProjectLibrary.tsx` itself, which did not move; only its mount moved (to `src/app/LibraryHome.tsx`) and none edits the mount |

## Tasks still registering `src/Writer.tsx`

**None among tasks that are not done.** Every board task that lists `src/Writer.tsx` is `done` (old waves: T254, T258, T268, T349, T353, T356, T359, T362, T373, T374, T397, T408, T412, T425, T460, T461, T523, T551, T563, T585, T649, T650, T713, T715, T756, T775, and the Wave 0 tasks T801 to T810). No later 0.7.0 card's Files line holds `src/Writer.tsx` (KB-14 held it read only and now names the real files).

Other board drift found, not caused by this pass and not changed: FIN-2 (T1029) registers `tests/my-updates.spec.ts`, which its Files line does not name (it says "the updates test that follows the app's version").

## Not changed on purpose (non-card text)

Part files still carry dated Context, Unknowns and Order lines written against the 2026-12-13 base that cite `src/Writer.tsx:NNN` or `src/App.tsx:NNN` (for example PLAN-FX.md lines 27-29, PLAN-KB.md 18/25/28, PLAN-RD.md 9/20/30/32, PLAN-SC.md 71-88, PLAN-TB.md 10-11/27, PLAN-WS.md 18-90, PLAN-SB.md 23/200, PLAN-RS.md 25/28, PLAN.md 78/80). They record what was verified on that base; I did not rewrite them. PLAN-SB.md Unknown 4 ("where the Wave 0 gate leaves the `<ProjectSidebar` mount") is now answered: `src/App.tsx`.

## Undecided

**1. WS-1 step 5 (`noticeClear` and `dockedRoom`) -- open for the coordinator.** Before Wave 0 both lived inline in App. Step 5 wants `dockedRoom` to keep the stored `asideWidth` while `noticeClear` is fed `workspace.panelWidth`. After W0-15 both are inside `useFloatLayout` (`src/app/useFloatLayout.ts`), which takes ONE `asideWidth` input for both, so the step cannot be done as written. Also, step 3 has `useWorkspaceFit` read `floatFit.fits`, which comes out of `useFloatLayout`; feeding `workspace.panelWidth` back into that same hook would be circular. Options (not mine to pick): give the hook a second input, split the hook, or move `noticeClear` back into App. I left step 5's text as it was, apart from the factual pointer "`dockedRoom` (now in `useFloatLayout.ts`)", and WS-1's Files now holds `src/app/useFloatLayout.ts`. Card WS-1's note line says so.

Also seen, not mine to change: WS-1 says "create `src/app/asideResizer.tsx`" but that file already exists (it holds `clampAside` and `AsideResizer`); plancheck does not object because the path exists.

## plancheck (last lines, after `--fix-chains --index`)

```
new files held by a card that does not come after a creator: 0

problems: 0

open cards (other tools may claim these): 24
  FX-10 FX-14 FX-16 FX-19 FX-22 KB-12 KB-20 LK-5 LK-6 MN-21 PD-6 PJ-7 PJ-10 RD-9 RS-11 SB-6 SB-7 SC-20 ST-9 TB-4 TB-5 WS-21 WS-9 WS-13
```
`PF/CARDS.md` and `PF/CHECKS.md` were regenerated by `--index`.
