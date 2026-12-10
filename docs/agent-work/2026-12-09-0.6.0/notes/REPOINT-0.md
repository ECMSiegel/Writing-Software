# REPOINT-0 -- the 13 pre-split cards, Files lines checked against the tree

Date 2026-12-10. Written by the repoint helper for the coordinator (PLAN.md Decision 21). Source of truth: `src/App.tsx` (2599 lines), `src/Writer.tsx` (1657 lines) and the new files, read with grep and numbered passes on 2026-12-10; the W0 notes were used only to know where to look. Only the "- Files:" line of each card was edited (plus RP-9, see the end). The Files lines below are shown without the leading "- Files: ". Old and new lines are copied by script from the saved copies in `/private/tmp/claude-502/s/133683773634/scratchpad/repoint-before/` and the edited part files.

Line numbers are those of the working tree on 2026-12-10 (App.tsx is allowed to grow to 2699 by `src/fileSizeBudget.json`, today 2599). Writer.tsx budget 1678, today 1657.


## CB-1 (App side)

Old Files line (verbatim):

```text
create `tests/cb-late-image.spec.ts`; modify `src/editor/media.test.ts`; modify, only as the finding requires, `src/editor/media.ts` (`:19-29`, `:186-215`), `src/Writer.tsx` (effect at `:416-442`), `src/App.tsx` (effect `:498-531`, `resolveAsset` `:533-550`), `src/components/ReadDocument.tsx` (`ReadImage`, `:5-52`). After Wave 0 the App and Writer pieces may live in new files: search for `setImageSourceResolver`. After Wave 0 (master Decision 21): the App pieces are expected in `src/app/useProjectAssets.ts` (card W0-8); the Writer effect stays in `src/Writer.tsx`.
```

| named code | where it is now (path:line, symbol) |
|---|---|
| effect that sets and clears the shared resolver (old `src/App.tsx:498-531`) | `src/app/useProjectAssets.ts:22-61`, the `useEffect` inside `useProjectAssets` (resolver set `:46`, cleared `:24` and `:49`; the cleanup that revokes blob addresses `:48-60`) |
| `resolveAsset` (old `src/App.tsx:533-550`) | `src/app/useProjectAssets.ts:63-83` (`useCallback`) |
| `onInsertImage` (not in the old line, same hook) | `src/app/useProjectAssets.ts:85-104` |
| App wiring that is left | `src/App.tsx:351` (`const { resolveAsset, onInsertImage } = useProjectAssets(...)`), `:1834` (`resolveAsset` in the `renderPaneWriter({` arguments, `:1832-1838`), `:2420` (`resolveAsset={resolveAsset}` on `<ReadView`) |
| `resolveAsset` handed on (not held) | `src/app/paneWriter.tsx:36` (type), `:89`, `:124` (`<Writer resolveAsset=`); `src/app/ReadView.tsx:37` (type), `:173`, `:272` (to `ReadDocument`) |
| `ReadImage` (card line `:5-52`) | unchanged: `src/components/ReadDocument.tsx:5` (function `ReadImage`; `resolveAsset(assetId)` effect `:20-37`) |
| `setImageSourceResolver` | `src/editor/media.ts:24` (card line says `:19-29`, still right) |

New Files line (verbatim):

```text
create `tests/cb-late-image.spec.ts`; modify `src/editor/media.test.ts`; modify, only as the finding requires, `src/editor/media.ts` (`:19-29`, `:186-215`), `src/Writer.tsx` (effect at `:416-442`), `src/App.tsx` (effect `:498-531`, `resolveAsset` `:533-550`), `src/components/ReadDocument.tsx` (`ReadImage`, `:5-52`). After Wave 0 (checked against the tree, 2026-12-10): the App pieces named above are now in `src/app/useProjectAssets.ts` (the effect that sets and clears the shared resolver `:22-61`, `resolveAsset` `:63-83`, `onInsertImage` `:85-104`; card W0-8); `src/App.tsx` (the old `:498-531` and `:533-550` are gone) keeps only wiring: the `useProjectAssets(` call `:351`, `resolveAsset` handed to `renderPaneWriter` `:1834` and to the `<ReadView` element `:2420`, so it is edited only if the fix changes what is passed; the Writer effect did not move: it is in `src/Writer.tsx` (the effect that calls `setImageSourceResolver`, `:417-443`); `setImageSourceResolver` itself is `src/editor/media.ts:24`. The files that only pass `resolveAsset` on, not edited unless the fix changes what they pass: `src/app/paneWriter.tsx` (`:36`, `:89`, `:124`) and `src/app/ReadView.tsx` (`:37`, `:173`, `:272`).
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed (the guess clause already named `src/app/useProjectAssets.ts`). `src/App.tsx` stays, for wiring only. Two pass-through files are named but not held: `src/app/paneWriter.tsx`, `src/app/ReadView.tsx`.


## CB-1 (Writer side)

Old Files line (verbatim):

```text
create `tests/cb-late-image.spec.ts`; modify `src/editor/media.test.ts`; modify, only as the finding requires, `src/editor/media.ts` (`:19-29`, `:186-215`), `src/Writer.tsx` (effect at `:416-442`), `src/App.tsx` (effect `:498-531`, `resolveAsset` `:533-550`), `src/components/ReadDocument.tsx` (`ReadImage`, `:5-52`). After Wave 0 the App and Writer pieces may live in new files: search for `setImageSourceResolver`. After Wave 0 (master Decision 21): the App pieces are expected in `src/app/useProjectAssets.ts` (card W0-8); the Writer effect stays in `src/Writer.tsx`.
```

| named code | where it is now (path:line, symbol) |
|---|---|
| Writer effect (old `src/Writer.tsx:416-442`) | `src/Writer.tsx:417-443` (the `useEffect` that calls `setImageSourceResolver` and revokes its own `cache`; dependencies `[resolveAsset, item.id]` at `:443`). Not moved by Wave 0, only 1 line lower. |

New Files line (verbatim):

```text
create `tests/cb-late-image.spec.ts`; modify `src/editor/media.test.ts`; modify, only as the finding requires, `src/editor/media.ts` (`:19-29`, `:186-215`), `src/Writer.tsx` (effect at `:416-442`), `src/App.tsx` (effect `:498-531`, `resolveAsset` `:533-550`), `src/components/ReadDocument.tsx` (`ReadImage`, `:5-52`). After Wave 0 (checked against the tree, 2026-12-10): the App pieces named above are now in `src/app/useProjectAssets.ts` (the effect that sets and clears the shared resolver `:22-61`, `resolveAsset` `:63-83`, `onInsertImage` `:85-104`; card W0-8); `src/App.tsx` (the old `:498-531` and `:533-550` are gone) keeps only wiring: the `useProjectAssets(` call `:351`, `resolveAsset` handed to `renderPaneWriter` `:1834` and to the `<ReadView` element `:2420`, so it is edited only if the fix changes what is passed; the Writer effect did not move: it is in `src/Writer.tsx` (the effect that calls `setImageSourceResolver`, `:417-443`); `setImageSourceResolver` itself is `src/editor/media.ts:24`. The files that only pass `resolveAsset` on, not edited unless the fix changes what they pass: `src/app/paneWriter.tsx` (`:36`, `:89`, `:124`) and `src/app/ReadView.tsx` (`:37`, `:173`, `:272`).
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

Same Files line as the App side (one card). No path added or removed.


## CB-2 (Writer)

Old Files line (verbatim):

```text
modify `src/editor/media.ts` (`:19-29`), `src/Writer.tsx` (effect `:416-442`), `src/editor/media.test.ts`; create `tests/cb-split-image.spec.ts`. Find the Writer effect by `setImageSourceResolver` if Wave 0 moved it.
```

| named code | where it is now (path:line, symbol) |
|---|---|
| Writer effect (old `:416-442`) | `src/Writer.tsx:417-443` (not moved) |
| `setImageSourceResolver` | `src/editor/media.ts:24` |
| step 4's "App's call" (left alone) | `src/app/useProjectAssets.ts:24`, `:46`, `:49` (CB-1 holds that file; named in the line after "does not edit" so the checker does not count it as held by CB-2) |

New Files line (verbatim):

```text
modify `src/editor/media.ts` (`:19-29`), `src/Writer.tsx` (effect `:416-442`), `src/editor/media.test.ts`; create `tests/cb-split-image.spec.ts`. After Wave 0 (checked against the tree, 2026-12-10): the Writer effect did not move: it is in `src/Writer.tsx` (the effect that calls `setImageSourceResolver`, `:417-443`), and `setImageSourceResolver` is `src/editor/media.ts:24`. Step 4's "App's call" (this card does not edit it) is the one in `src/app/useProjectAssets.ts` at `:24`, `:46` and `:49`; CB-1 holds that file.
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed. The Writer effect did not move, so the old line `Find the Writer effect by ... if Wave 0 moved it` is answered: it did not.


## CB-11 (App)

Old Files line (verbatim):

```text
modify `src/history/HistoryPanel.tsx` (`:1-25`), `src/App.tsx` (`historyProps`, built at `:2532`, used at `:3658`; after Wave 0 search for `HistoryAside`).
```

| named code | where it is now (path:line, symbol) |
|---|---|
| `historyProps` (old built `:2532`) | `src/App.tsx:1973-1995` (object literal; `onShow` `:1975`) |
| `<HistoryAside {...historyProps} />` (old `:3658`) | `src/App.tsx:2540` |
| import of `HistoryAside` | `src/App.tsx:104` |
| `HistoryAside` and its props type | `src/history/HistoryPanel.tsx:6-22` (type `Props`), `:25` (function); unchanged |

New Files line (verbatim):

```text
modify `src/history/HistoryPanel.tsx` (`:1-25`), `src/App.tsx` (`historyProps`, built at `:2532`, used at `:3658`). After Wave 0 (checked against the tree, 2026-12-10): nothing moved; `historyProps` is still in `src/App.tsx`, built at `:1973-1995` and used by `<HistoryAside {...historyProps} />` at `:2540` (the import is at `:104`); the old `:2532` and `:3658` no longer apply.
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed. Nothing moved: the code is still in `src/App.tsx`.


## CB-14 (App)

Old Files line (verbatim):

```text
modify `src/editor/FootnoteArea.tsx` (`:12`, `:115`), `src/App.tsx` (`:2217-2226` the `footnotes` prop, `:3270-3275`, `:3372-3377`; after Wave 0 search for `footnoteText(`; master Decision 21: expected in `src/app/useCitations.ts` (`writerFootnotes`, card W0-3) and `src/app/ReadView.tsx` (card W0-4)), `src/history/VersionPages.tsx` (`:9`, `:99`); create `src/editor/footnoteArea.test.ts` (vitest includes only `.test.ts`; build the element with `React.createElement` and render it with `renderToStaticMarkup`; `src/adversarial-wp7-exportpanel.test.ts` shows the pattern if card CB-21 has not removed it yet -- read it, never depend on it); existing `tests/footnotes.spec.ts`.
```

| named code | where it is now (path:line, symbol) |
|---|---|
| `footnotes` prop body (old `src/App.tsx:2217-2226`) | `src/app/useCitations.ts:87-96`, `writerFootnotes` (the `citation:` field `:93` calls `footnoteText`); the Writer receives it as `footnotes={writerFootnotes()}` at `src/app/paneWriter.tsx:130` (pass-through, no edit) |
| Read view Notes list, page view (old `:3270-3275`) | `src/app/ReadView.tsx:179-195` (`footnoteText(` at `:190`) |
| Read view Notes list, continuous view (old `:3372-3377`) | `src/app/ReadView.tsx:280-298` (`footnoteText(` at `:292`) |
| any use of `footnoteText` / `footnoteParts` left in `src/App.tsx` | none (grep of `src/App.tsx`: no hit for either name) |
| version pages | `src/history/VersionPages.tsx:99` (`footnoteText(note, version.research!)`); unchanged |
| `FootnoteNote.citation` | `src/editor/FootnoteArea.tsx:12` (type) and `:115` (drawn); unchanged |

New Files line (verbatim):

```text
modify `src/editor/FootnoteArea.tsx` (`:12`, `:115`), `src/app/useCitations.ts` and `src/app/ReadView.tsx` (After Wave 0 (checked against the tree, 2026-12-10): the three places moved out of src/App.tsx, which this card no longer edits because `footnoteText` and `footnoteParts` do not appear there any more; the old `:2217-2226`, `:3270-3275` and `:3372-3377` are gone. The `footnotes` prop's data is `writerFootnotes` in `src/app/useCitations.ts` at `:87-96` (its `citation:` field `:93` calls `footnoteText`; card W0-3), handed to the Writer unchanged by src/app/paneWriter.tsx `:130`; the Read notes lists are in `src/app/ReadView.tsx`: page view Notes `:179-195` with `footnoteText(` at `:190`, continuous view Notes `:280-298` with `footnoteText(` at `:292`; card W0-4), `src/history/VersionPages.tsx` (`:9`, `:99`); create `src/editor/footnoteArea.test.ts` (vitest includes only `.test.ts`; build the element with `React.createElement` and render it with `renderToStaticMarkup`; `src/adversarial-wp7-exportpanel.test.ts` shows the pattern if card CB-21 has not removed it yet -- read it, never depend on it); existing `tests/footnotes.spec.ts`.
```

Paths added to the card (checker's path set): none. Paths removed from the card: `src/App.tsx`.

Paths added: none new to the checker (`src/app/useCitations.ts` and `src/app/ReadView.tsx` were already in the guess clause). Paths removed: `src/App.tsx`. The card keeps Chain: App, which still covers both `src/app/` files (PLAN.md Decision 3).


## CH-Z4 (App)

Old Files line (verbatim):

```text
create `src/research/zoteroApply.ts`, `src/research/zoteroApply.test.ts`; modify `src/App.tsx` (`confirmSourceImport`, `:2006-2057` today; find it by name after the W0 split).
```

| named code | where it is now (path:line, symbol) |
|---|---|
| `confirmSourceImport` (old `:2006-2057`) | `src/App.tsx:1704-1756` (`nextResearch` `:1735`, `validateProject` `:1739`, `if (updates.length)` safety snapshot `:1742`, `mutate` `:1750`, `setCslImportPreview(null)` `:1753`) |
| the caller of `confirmSourceImport` | `src/App.tsx:2586-2594` (`<CslImportPreview ... onAdd=` calls it at `:2592`) |

New Files line (verbatim):

```text
create `src/research/zoteroApply.ts`, `src/research/zoteroApply.test.ts`; modify `src/App.tsx` (`confirmSourceImport`, `:2006-2057` today). After Wave 0 (checked against the tree, 2026-12-10): it did not move; `confirmSourceImport` is still in `src/App.tsx` at `:1704-1756` (`nextResearch` `:1735`, `validateProject` `:1739`, the safety-snapshot rule `if (updates.length)` `:1742`, `mutate` `:1750`, `setCslImportPreview(null)` `:1753`) and is called from the `<CslImportPreview` element at `:2586-2594`.
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed. Nothing moved; the card's Stop clause ("no longer exists under that name") does not fire.


## ED-5 (App)

Old Files line (verbatim):

```text
modify `src/organization/replaceAll.ts` (`:117-157`; new `findFootnotesInProject`), `src/components/ProjectSidebar.tsx` (props near `:82`, `:450`, hit rows `:1383-1415`), `src/app/overlays/replaceInProject.tsx` (`:34`, `:57` the preview line), `src/App.tsx` (exactly one new line: `onGoToFootnote={goToFootnote}` on the `<ProjectSidebar` element, currently `:2817`; the size budget applies, see Needs), `src/organization/replaceAll.test.ts`, `tests/my-find-project.spec.ts`.
```

| named code | where it is now (path:line, symbol) |
|---|---|
| `<ProjectSidebar` element (old `:2817`) | `src/App.tsx:2221-2341` (the new line `onGoToFootnote={goToFootnote}` goes among its props) |
| `goToFootnote` | `src/App.tsx:949` (declared once; also used at `:2360` Topbar and `:2524` ResearchAside props) |

New Files line (verbatim):

```text
modify `src/organization/replaceAll.ts` (`:117-157`; new `findFootnotesInProject`), `src/components/ProjectSidebar.tsx` (props near `:82`, `:450`, hit rows `:1383-1415`), `src/app/overlays/replaceInProject.tsx` (`:34`, `:57` the preview line), `src/App.tsx` (exactly one new line: `onGoToFootnote={goToFootnote}` on the `<ProjectSidebar` element; the size budget applies, see Needs; After Wave 0 (checked against the tree, 2026-12-10): it did not move: the `<ProjectSidebar` element is still in `src/App.tsx` at `:2221-2341` and `goToFootnote` at `:949`; the old `:2817` no longer applies), `src/organization/replaceAll.test.ts`, `tests/my-find-project.spec.ts`.
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed. Nothing moved.


## ED-9 (App)

Old Files line (verbatim):

```text
create `src/undo/undoKeys.ts`, `src/undo/undoKeys.test.ts`, `tests/ed-redo.spec.ts`; modify `src/app/useGlobalKeys.ts` (card W0-10a moves the Cmd+Z capture handler there from `src/App.tsx:1099-1137`; edit it there, with any now-unused imports from the editor find and undo stack modules), `src/App.tsx` (only the call of `useGlobalKeys`, and only if what it is given changes), `src/actions/defs/edit.ts` (`:3-7`), `src/toolbar/groups/history.tsx` (`:30-45`).
```

| named code | where it is now (path:line, symbol) |
|---|---|
| Cmd+Z capture handler (old `src/App.tsx:1099-1137`) | `src/app/useGlobalKeys.ts:36-71` (the effect with `window.addEventListener("keydown", handler, true)`); imports at `:4` and `:8` are the ones that may become unused |
| actions-list key effect (stays) | `src/app/useGlobalKeys.ts:23-32` |
| the call of `useGlobalKeys` | `src/App.tsx:844` |

New Files line (verbatim):

```text
create `src/undo/undoKeys.ts`, `src/undo/undoKeys.test.ts`, `tests/ed-redo.spec.ts`; modify `src/app/useGlobalKeys.ts` (card W0-10a moves the Cmd+Z capture handler there from `src/App.tsx:1099-1137`; edit it there, with any now-unused imports from the editor find and undo stack modules), `src/App.tsx` (only the call of `useGlobalKeys`, and only if what it is given changes), `src/actions/defs/edit.ts` (`:3-7`), `src/toolbar/groups/history.tsx` (`:30-45`). After Wave 0 (checked against the tree, 2026-12-10): the handler is in `src/app/useGlobalKeys.ts`: the Cmd+Z effect (the `keydown` listener registered in the capture phase) is `:36-71`, and the actions-list effect above it `:23-32` stays as it is; `src/App.tsx` calls the hook at `:844`, so App changes only if what the call is given changes.
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed (`src/app/useGlobalKeys.ts` was already named). Step 3 of the card ("replace the effect body ... in `App.tsx`; the net line count of `App.tsx` must go down") no longer has an effect body to replace in App: see the questions at the end.


## PV-15 (App)

Old Files line (verbatim):

```text
modify `src/research/PdfPane.tsx`, `src/App.tsx` (only the `<PdfPane ... />` element: `:3488` before W0; after W0 wherever that element now lives). After Wave 0 (master Decision 21): expected in `src/app/EditorArea.tsx` (card W0-5b), with `src/App.tsx` only for passing the three props down.
```

| named code | where it is now (path:line, symbol) |
|---|---|
| `<PdfPane ... />` element (old `:3488`) | `src/app/EditorArea.tsx:125` (`<PdfPane projectId={project.id} source={pdfSource} />`; the only place; props type of `EditorArea` is `:10-42`) |
| `mutate` (old `:636`) | `src/App.tsx:393` (`useCallback`) |
| `insertResearchNote` (old `:2111`) | `src/App.tsx:1780-1811` |
| `current.current` | `current` is a ref owned by `src/App.tsx`; `EditorArea` is not given it |
| how the three props must reach `PdfPane` | through `<EditorArea` in `src/App.tsx:2426-2442` and `EditorArea`'s props type/destructure `src/app/EditorArea.tsx:10-42` (neither `mutate`, `current` nor `insertResearchNote` is a prop of `EditorArea` today) |
| `emptyResearch` | `src/research/types.ts:127`; `src/App.tsx` has no import from `research/types` and no use of `emptyResearch` |

New Files line (verbatim):

```text
modify `src/research/PdfPane.tsx`, `src/App.tsx` (only the `<PdfPane ... />` element: `:3488` before W0; after W0 wherever that element now lives). After Wave 0 (checked against the tree, 2026-12-10): the `<PdfPane>` element is in `src/app/EditorArea.tsx` at `:125` (`<PdfPane projectId={project.id} source={pdfSource} />`; the component's props type is `:10-42`; card W0-5b); `EditorArea` has no `mutate`, `current` or `insertResearchNote`, so `src/App.tsx` stays on the card for what it hands down: the `<EditorArea` element `:2426-2442` (where the new props go), `mutate` `:393` and `insertResearchNote` `:1780-1811`; `src/App.tsx` has no import of `emptyResearch` (defined at src/research/types.ts:127).
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed (`src/app/EditorArea.tsx` and `src/App.tsx` were both on the line). The card needs both files, as the guess clause said, but for more than "passing three props down": the two callbacks are built in App and handed through `EditorArea`.


## AP-10 (App)

Old Files line (verbatim):

```text
modify `src/App.tsx` or the file W0 moved each into, by name: `insertFootnote` (today 2059-2066), `footnoteNumbers` (2090-2092), `citationContext` (2108-2110), `peekNote` (2194-2198), the Writer props (2209-2225); create `tests/ap-cite-inline.spec.ts`. After Wave 0 (master Decision 21): the first four are expected in `src/app/useCitations.ts` (card W0-3), the Writer props in `src/app/paneWriter.tsx` (card W0-9b), with `src/App.tsx` only for what is passed between them.
```

| named code | where it is now (path:line, symbol) |
|---|---|
| `insertFootnote` (old `2059-2066`) | `src/app/useCitations.ts:60-67` |
| `footnoteNumbers` (old `2090-2092`) | `src/app/useCitations.ts:68-70` |
| `citationContext` (old `2108-2110`) | `src/app/useCitations.ts:78-80` |
| `peekNote` (old `2194-2198`) | `src/app/useCitations.ts:82-86` |
| `writerFootnotes` (the `footnotes` prop body, in the old Writer props `2209-2225`) | `src/app/useCitations.ts:87-96` |
| Writer props (old `2209-2225`) | `src/app/paneWriter.tsx:116-192` (the `<Writer` element returned by `renderPaneWriter` `:70`; `footnoteNumbers` `:128`, `peekNote` `:129`, `footnotes` `:130`); props type `PaneWriterArgs` `:14-63` |
| what App still passes | `src/App.tsx:864-865` (`useCitations({ ... })`) and `:1832-1838` (`renderPaneWriter({ ... })` arguments, `footnoteNumbers, peekNote, writerFootnotes` on `:1835`) |

New Files line (verbatim):

```text
modify `src/App.tsx` or the file W0 moved each into, by name: `insertFootnote` (today 2059-2066), `footnoteNumbers` (2090-2092), `citationContext` (2108-2110), `peekNote` (2194-2198), the Writer props (2209-2225); create `tests/ap-cite-inline.spec.ts`. After Wave 0 (checked against the tree, 2026-12-10): the first four are in `src/app/useCitations.ts` (`insertFootnote` `:60-67`, `footnoteNumbers` `:68-70`, `citationContext` `:78-80`, `peekNote` `:82-86`; also `writerFootnotes`, the body of the Writer `footnotes` prop, `:87-96`; card W0-3); the Writer props are the `<Writer` element returned by `renderPaneWriter` in `src/app/paneWriter.tsx` (`:116-192`; `footnoteNumbers` `:128`, `peekNote` `:129`, `footnotes` `:130`; the args type `:14-63`; card W0-9b), where the new `inlineCitations` prop goes; `src/App.tsx` only for what is passed between them: the `useCitations(` call `:864-865` and the `renderPaneWriter({` arguments `:1832-1838`.
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed (all three were in the guess clause). Where the new `useApaFormatted(...)` call goes (inside `useCitations` or in App) is not decided by the card.


## AP-12 (App)

Old Files line (verbatim):

```text
modify, by name in `src/App.tsx` or W0's new files: the Read view and Page-copy Read lists (today 3263-3282, 3364-3385), the sidebar row title (2853-2854), the header text (2996), the list items for the page (1153-1166), the `PagedSheet` and `BibliographyPage` props (3090-3097, 3226), the create path (1746-1770), and the file holding `showBibliography`; create `tests/ap-references.spec.ts`. After Wave 0 (master Decision 21): expected in `src/app/ReadView.tsx` (the Read lists, card W0-4), `src/organization/sidebarCollections.ts` (the sidebar row title, W0-2), `src/app/Topbar.tsx` (the header text, W0-11), `src/app/useCitations.ts` (the list items, W0-3), `src/research/showBibliography.ts` (W0-1), and `src/App.tsx` (the page props and the create path, which stay).
```

| named code | where it is now (path:line, symbol) |
|---|---|
| Read view and Page-copy Read lists (old `3263-3282`, `3364-3385`) | `src/app/ReadView.tsx`: page view Notes `:179-195`, Bibliography `:196-214` (heading `:198`); continuous view Notes `:280-298`, Bibliography `:299-319` (heading `:302`) |
| sidebar row title (old `2853-2854`) | `src/organization/sidebarCollections.ts:24-26` (title literal `:25`) |
| header text (old `2996`) | `src/app/Topbar.tsx:93-94` (literal `:94`) |
| list items for the page (old `1153-1166`) | `src/app/useCitations.ts:53-59` (the `bibliography` memo calling `bibliographyItems`) |
| `PagedSheet` props (old `3090-3097`) | `src/app/ReadView.tsx:140-146` (the `<PagedSheet` opening element of the page-view Read) |
| `BibliographyPage` props (old `3226`) | `src/App.tsx:2375-2393` |
| create path (old `1746-1770`) | `src/App.tsx:1444-1515` (`create`; `p.documentSettings` `:1457`, `p.pageLayout` `:1489`) |
| `showBibliography` | `src/research/showBibliography.ts:4-10`; its first clause already reads `projectLayout(project).listAlwaysShown` (done by AP-0, `notes/AP-0.md`), so step 4 is already true |

New Files line (verbatim):

```text
modify, by name in `src/App.tsx` or W0's new files: the Read view and Page-copy Read lists (today 3263-3282, 3364-3385), the sidebar row title (2853-2854), the header text (2996), the list items for the page (1153-1166), the `PagedSheet` and `BibliographyPage` props (3090-3097, 3226), the create path (1746-1770), and the file holding `showBibliography`; create `tests/ap-references.spec.ts`. After Wave 0 (checked against the tree, 2026-12-10): the Read lists are in `src/app/ReadView.tsx` (page view: Notes `:179-195`, Bibliography `:196-214` with its heading at `:198`; continuous view: Notes `:280-298`, Bibliography `:299-319` with its heading at `:302`; the `<PagedSheet` element `:140-146`; card W0-4); the sidebar row title is in `src/organization/sidebarCollections.ts` (`:24-26`, the title literal at `:25`; W0-2); the header text is in `src/app/Topbar.tsx` (the literal at `:94`; W0-11); the list items are in `src/app/useCitations.ts` (the `bibliography` memo `:53-59`, which calls `bibliographyItems`; W0-3); `showBibliography` is in src/research/showBibliography.ts at `:4-10` (W0-1) and its first clause already reads projectLayout(project).listAlwaysShown (done by AP-0), so step 4 is already true and that file needs no edit; `src/App.tsx` keeps the `<BibliographyPage` element `:2375-2393` (the `title` prop goes there) and the create path, `create` at `:1444-1515` (it sets p.documentSettings at `:1457` and p.pageLayout at `:1489`).
```

Paths added to the card (checker's path set): none. Paths removed from the card: `src/research/showBibliography.ts`.

Paths removed from the checker's set: `src/research/showBibliography.ts` (step 4 is already done, so the file needs no edit; it is named in the line without backticks). No path added (the other five were in the guess clause).


## AP-9 (Writer)

Old Files line (verbatim):

```text
create `src/editor/citationMark.ts`, `src/editor/citationMark.test.ts`; modify `src/Writer.tsx` (props type; numbering effect 739-761; `deleteEmptyNote` about 765-800; note list 801-815 -- find by name; after Wave 0 the numbering effect is in `src/editor/useFootnoteNumbers.ts`, card W0-12, and that file is edited too), `src/editor/editor.css` (one new rule after the `.footnote-reference` rules at 734-765).
```

| named code | where it is now (path:line, symbol) |
|---|---|
| numbering effect (old `739-761`) | `src/editor/useFootnoteNumbers.ts:11-33` (hook `useFootnoteNumbers` `:6-33`; moved by W0-12); called at `src/Writer.tsx:740` |
| props type | `src/Writer.tsx:163-164` (`footnoteNumbers`, `footnotes`); destructured `:139-140`; `onFootnoteDelete` `:170` |
| `deleteEmptyNote` (old `765-800`) | `src/Writer.tsx:744-764` |
| note list (old `801-815`) | `src/Writer.tsx:780-795` (`referencedIds`, `notes`, `numberedNotes`, `notesKey`); drawn at `:1585-1643` |

New Files line (verbatim):

```text
create `src/editor/citationMark.ts`, `src/editor/citationMark.test.ts`; modify `src/Writer.tsx` (props type; numbering effect 739-761; `deleteEmptyNote` about 765-800; note list 801-815 -- find by name; After Wave 0 (checked against the tree, 2026-12-10): the numbering effect is `useFootnoteNumbers` in `src/editor/useFootnoteNumbers.ts` (`:6-33`, the effect `:11-33`; card W0-12), called from `src/Writer.tsx` at `:740`, and that file is edited too; in `src/Writer.tsx` the props type has `footnoteNumbers` and `footnotes` at `:163-164` (destructured at `:139-140`), `deleteEmptyNote` is `:744-764`, the note list (`referencedIds`, `notes`, `numberedNotes`, `notesKey`) is `:780-795`, and the notes are drawn at `:1585-1643`), `src/editor/editor.css` (one new rule after the `.footnote-reference` rules at 734-765).
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed (`src/editor/useFootnoteNumbers.ts` was already on the line). It is on Chain: Writer (PLAN.md Decision 3), the card's chain.


## RP-15 (Writer)

Old Files line (verbatim):

```text
modify `src/editor/pagination.ts` (add `setNoteHeights`, pass `ctx.noteHeights` into `measureUnits`, carry `reserves`, `pageNotes`, `overlong` through the meta and `PaginationState`: `computeBoundaries` `:337-375`, the plugin `apply` `:700-743`), `src/editor/pageState.ts` (state fields), `src/editor/useFootnoteLayout.ts` (whole body `:51-160`: no 3-attempt loop; it measures `.footnote-measure` heights, calls `setNoteHeights`, then `paginate`, then reads plugin state), `src/editor/footnoteLayout.ts` (`assignPages`, `computeReserve` stay exported and tested; nothing deleted), `src/Writer.tsx` (`:817-828` the hook call, `:1634-1664` per-page blocks positioned with `reserves[page]`); create `tests/rp-footnotes.spec.ts`; modify `tests/pages-helpers.ts` (`:167` and `:260`) and `tests/pages.spec.ts` (`:103`), which read the one shared `--footnote-reserve` and would be wrong for pages with different notes (Decision 7: this card owns the tests it breaks); modify `src/editor/footnoteLayout.test.ts` only if a changed function needs it. `--footnote-reserve` is also read at `src/editor/pagination.ts:469` and written 0 by `src/components/PagedSheet.tsx:93` (both unchanged).
```

| named code | where it is now (path:line, symbol) |
|---|---|
| hook call (old `:817-828`) | `src/Writer.tsx:796-807` (`useFootnoteLayout({`) |
| per-page blocks (old `:1634-1664`) | `src/Writer.tsx:1613-1643` (`.page-footnotes`, positioned with `footnotePlan.reserve` at `:1630`); the continuous `FootnoteBlock` is `:1585-1597` and the `.footnote-measure` block `:1598-1612` |
| numbering effect (moved by W0-12) | `src/editor/useFootnoteNumbers.ts:11-33`; not touched by this card (named without backticks) |
| `useFootnoteLayout` body (card `:51-160`) | `src/editor/useFootnoteLayout.ts:51-160` (unchanged, checked: the `useEffect` runs exactly `:51-160`) |

New Files line (verbatim):

```text
modify `src/editor/pagination.ts` (add `setNoteHeights`, pass `ctx.noteHeights` into `measureUnits`, carry `reserves`, `pageNotes`, `overlong` through the meta and `PaginationState`: `computeBoundaries` `:337-375`, the plugin `apply` `:700-743`), `src/editor/pageState.ts` (state fields), `src/editor/useFootnoteLayout.ts` (whole body `:51-160`: no 3-attempt loop; it measures `.footnote-measure` heights, calls `setNoteHeights`, then `paginate`, then reads plugin state), `src/editor/footnoteLayout.ts` (`assignPages`, `computeReserve` stay exported and tested; nothing deleted), `src/Writer.tsx` (`:817-828` the hook call, `:1634-1664` per-page blocks positioned with `reserves[page]`; After Wave 0 (checked against the tree, 2026-12-10): both are still in `src/Writer.tsx`, only the numbering effect moved out (to src/editor/useFootnoteNumbers.ts, W0-12): the `useFootnoteLayout({` call is `:796-807` and the per-page blocks are `:1613-1643`, after the continuous `FootnoteBlock` `:1585-1597` and the `.footnote-measure` block `:1598-1612`; the old `:817-828` and `:1634-1664` no longer apply); create `tests/rp-footnotes.spec.ts`; modify `tests/pages-helpers.ts` (`:167` and `:260`) and `tests/pages.spec.ts` (`:103`), which read the one shared `--footnote-reserve` and would be wrong for pages with different notes (Decision 7: this card owns the tests it breaks); modify `src/editor/footnoteLayout.test.ts` only if a changed function needs it. `--footnote-reserve` is also read at `src/editor/pagination.ts:469` and written 0 by `src/components/PagedSheet.tsx:93` (both unchanged).
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed. Both Writer places are still in `src/Writer.tsx`. The card's Stop clause still quotes the old numbers `:817-828` and `:1634-1664` (left as written, see the questions).


## RP-19 (Writer)

Old Files line (verbatim):

```text
modify `src/Writer.tsx` (the page-count read `:890-905`, the notes blocks `:1606-1664`), `src/editor/useFootnoteLayout.ts` (the plan gains `end?: { top: number; page: number; height: number }`), `src/editor/FootnoteArea.tsx` only if the block's label needs it; create `tests/rp-endnotes.spec.ts`. `pagination.ts` is not held.
```

| named code | where it is now (path:line, symbol) |
|---|---|
| page-count read (old `:890-905`) | `src/Writer.tsx:869-899` (`useEffect` reading `paginationKey.getState(editor.state)?.pageCount`, `:872-875`; `setPages(count)` at `:876`) |
| notes blocks (old `:1606-1664`) | `src/Writer.tsx:1585-1643` (continuous `FootnoteBlock` `:1585-1597`, `.footnote-measure` `:1598-1612`, per-page blocks `:1613-1643`) |
| `useFootnoteLayout` | `src/editor/useFootnoteLayout.ts` (plan returned `:162`; unchanged) |

New Files line (verbatim):

```text
modify `src/Writer.tsx` (the page-count read `:890-905`, the notes blocks `:1606-1664`; After Wave 0 (checked against the tree, 2026-12-10): both are still in `src/Writer.tsx`: the page-count effect is `:869-899` and the notes blocks are `:1585-1643`, after the continuous `FootnoteBlock` `:1585-1597` and the `.footnote-measure` block `:1598-1612`, the per-page blocks being `:1613-1643`), `src/editor/useFootnoteLayout.ts` (the plan gains `end?: { top: number; page: number; height: number }`), `src/editor/FootnoteArea.tsx` only if the block's label needs it; create `tests/rp-endnotes.spec.ts`. `pagination.ts` is not held.
```

Paths added to the card (checker's path set): none. Paths removed from the card: none.

No path added or removed. Nothing moved.


## RP-9 and the other seven added bullets (coordinator's decisions, applied as given)

Old Files line of RP-9 (verbatim):

```text
modify `src/editor/pageUnitsTable.ts`, `src/editor/pageSpacers.ts` (row shape finished), `src/editor/tables.css` (only a rule `.is-paged tr.page-spacer { display: table-row }` and a rule giving its `td` zero border and padding -- both are zero values, so the budget of 0 holds); create `tests/rp-tables.spec.ts`, `src/editor/pageUnitsTable.test.ts`.
```

New Files line of RP-9 (verbatim):

```text
modify `src/editor/pageUnitsTable.ts`, `src/editor/pageSpacers.ts` (row shape finished), `src/editor/tables.css` (only a rule `.is-paged tr.page-spacer { display: table-row }` and a rule giving its `td` zero border and padding -- both are zero values, so the budget of 0 holds); modify `src/editor/pageKeys.ts` (`arrowAcrossGap`; in `src/editor/pagination.ts` if RP-12 has not landed); create `tests/rp-tables.spec.ts`, `src/editor/pageUnitsTable.test.ts`.
```

RP-9 heading: "After RP-6, RP-8" became "After RP-6, RP-8, RP-17". Bullets added at the end of RP-9, RP-11, RP-14, RP-12, RP-15, ED-15, CB-17 and ED-9, each starting "- After Wave 0 (coordinator, 2026-12-10): ". Paths the checker now sees on RP-9 that it did not before: `src/editor/pageKeys.ts` and `src/editor/pagination.ts` (the second only because the coordinator's wording names it in backticks inside the Files line).


## New shared files

Every file that, after the edits, is held by two or more of the 14 cards, or by one of them and a card of another part in the same wave (same-wave only, as plancheck judges it; "holds" = backticked in the Files line before any "not edited"-style phrase). `NEW` marks what the edits changed compared with before.

| file | held by (this wave) | state |
|---|---|---|
| `pagination.ts` | RP-19, RP-6 | already shared before |
| `src/App.tsx` | AP-10, AP-12, CB-1, CB-11, CH-Z4, ED-5, ED-9, PV-15 | NEW (before: AP-10, AP-12, CB-1, CB-11, CB-14, CH-Z4, ED-5, ED-9, PV-15) |
| `src/Writer.tsx` | CB-1, CB-2, RP-15, RP-19 | already shared before |
| `src/adversarial-wp7-exportpanel.test.ts` | CB-14, CB-21 | already shared before |
| `src/app/overlays/replaceInProject.tsx` | ED-5, ED-6 | already shared before |
| `src/app/useCitations.ts` | AP-10, AP-12 | already shared before |
| `src/components/ProjectSidebar.tsx` | ED-15, ED-5 | already shared before |
| `src/components/ReadDocument.tsx` | CB-1, ED-13 | already shared before |
| `src/editor/FootnoteArea.tsx` | CB-14, RP-19 | already shared before |
| `src/editor/media.test.ts` | CB-1, CB-2, ED-14 | already shared before |
| `src/editor/media.ts` | CB-1, CB-2, ED-14, WD-20 | already shared before |
| `src/editor/pageKeys.ts` | RP-12, RP-13, RP-17, RP-9 | NEW (before: not shared) |
| `src/editor/pageSpacers.ts` | RP-1, RP-11, RP-6, RP-9 | already shared before |
| `src/editor/pageState.ts` | RP-12, RP-15 | already shared before |
| `src/editor/pageUnitsTable.test.ts` | RP-10, RP-11, RP-9 | already shared before |
| `src/editor/pageUnitsTable.ts` | RP-10, RP-11, RP-2, RP-9 | already shared before |
| `src/editor/pagination.ts` | RP-1, RP-12, RP-15, RP-2, RP-3, RP-9 | NEW (before: RP-1, RP-12, RP-15, RP-2, RP-3) |
| `src/editor/useFootnoteLayout.ts` | RP-15, RP-19 | already shared before |
| `src/organization/replaceAll.test.ts` | ED-2, ED-4, ED-5, ED-6 | already shared before |
| `src/organization/replaceAll.ts` | ED-2, ED-4, ED-5, ED-6 | already shared before |
| `src/research/PdfPane.tsx` | PV-15, PV-4, PV-9 | already shared before |
| `tests/ed-redo.spec.ts` | ED-10, ED-9 | already shared before |
| `tests/my-find-project.spec.ts` | ED-4, ED-5, ED-6 | already shared before |
| `tests/rp-footnotes.spec.ts` | RP-15, RP-16 | already shared before |
| `tests/rp-tables.spec.ts` | RP-10, RP-11, RP-9 | already shared before |

## Differences in plancheck, before and after (saved as plancheck-before.txt / plancheck-after.txt)

SAME PART, same wave: removed `src/App.tsx: CB-1 / CB-14` (CB-14 no longer holds App); added `src/editor/pagination.ts: RP-9 / RP-15` (RP-9's new fallback wording; both are RP, neither is After the other, RP-15 holds the file for its own edits). Count stays 6. Not fixed here.

DIFFERENT PARTS, same wave: only the `src/App.tsx` line changed (CB-14 gone: `AP-0, CB-1, CB-11, CH-Z4, ED-5, ED-9, PV-15` plus W0-*); the count went 71 to 67. No new different-part clash line. Cards 195, problems 0, headings unchanged except RP-9's After.

