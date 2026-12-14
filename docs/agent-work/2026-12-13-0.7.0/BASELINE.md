# BASELINE -- Writing Software 0.7.0 (card W0-B, worker w0-sonnet-a, 2026-12-14)

The untouched tree every later check compares with. CLAIMED, never VERIFIED. Chromium only; nothing here is the Mac app.

## Tree
- Commit: `a89e9f3ae44ff7145c8a15213a12f6181a7e9f8d`
- `git status --short` (tracked, modified): `AGENTS.md`, `team/BOARD.md`, `team/DECISIONS.md`, `team/MESSAGES.md`, `team/PROTOCOL.md`, `team/QUESTIONS.md`, `team/decisions.jsonl`, `team/messages.jsonl` (other sessions' team layer). Nothing modified under `src/`, `tests/` or `src-tauri/`. Untracked files exist (agent-work shots, `scripts/__pycache__/`); none under `src/`.
- Line counts (`wc -l`): `src/App.tsx` 2612, `src/Writer.tsx` 1664 (as the card expects).

## Results
| Row | Result | Detail |
|---|---|---|
| TSC | pass | `npx tsc -b`, exit 0, no output |
| UNIT | pass | `npm test`: 308 files passed; 4063 tests passed, 3 expected fail, 1 skipped (4067); 159.8 s |
| BUDGET | pass | `src/layoutPrimitives.test.ts`: 3 passed |
| GUARDS | pass | nativeControls, testEvidence, productName: 3 files, 33 passed |
| RATCHET | pass | `src/fileSize.test.ts`: 2 passed |
| PINNED | pass | `src/export/chicagoUnchanged.test.ts`: 12 passed; `git status --short src/export/__snapshots__` prints nothing |
| CARGO | pass | `scripts/test-slot.sh --slot1 "W0-B" -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1`: 276 passed, 0 failed, 2 ignored (lib); the two doc/other test binaries ran 0 tests |
| E2E (full suite) | 1627 passed, 4 failed, 201 skipped (1832 tests, 3 workers, 45.3 min, 229 spec files) | all 4 failures pass alone (see Known failures); table of skips below |
| E2E{W07_BASELINE=1} `tests/w07-baseline.spec.ts` | 1 passed (the one case takes the 72 pictures, 3.3 to 4.6 min) | in a full run without the switch the same case is skipped (1 skipped) |
| Line counts | `src/App.tsx` 2612, `src/Writer.tsx` 1664 | `wc -l` |

`git status --short docs/` was the same (416 lines, saved in the logs folder) before and after the full suite: no test wrote under `docs/`.

## Known failures
None that fail alone. Four tests failed inside the three-worker full run and each passed when re-run alone with `--workers=1` (the same slot form; logs `node_modules/.cache/personal-word-beta/v7/W0-B-logs/alone1.log` to `alone4.log`). Three were 0.6.0 load failures: `drop-target.spec.ts:123` and `performance.spec.ts` are on the busy-Mac list in `docs/agent-work/2026-12-09-0.6.0/BATCH-FACTS.md`, and `rp-tables.spec.ts:559` (i) is recorded in that folder's `COORDINATOR-LOG.md` as a typing-budget failure of the same kind that passed alone 3/3; the fourth, `markdown-roundtrip.spec.ts:196`, is not on that list and is not a time budget: it is a timing fault of its own (below).

| Test | First error in the full run | Alone (log) |
|---|---|---|
| `tests/drop-target.spec.ts:123` the Projects import control is reachable by keyboard | Test timeout of 90000ms exceeded | passed alone (705 ms), `alone1.log` |
| `tests/markdown-roundtrip.spec.ts:196` UI export -> real download -> re-import ... | `expect(received).toContainEqual(expected)` at line 257: the paragraph "First sentence with a note [note] and more text." came back split mid-word, as `["First sentence with a note", "<ref:...>", " and more t"]` then `["ext."]` | passed alone (2.7 s), `alone2.log` |
| `tests/performance.spec.ts:109` 100k words across 60 sections and 1000 notes (ordinary sections) | `expect(received).toBeLessThanOrEqual(expected)` (a time budget) | passed alone, both cases (11.0 s, 17.0 s), `alone3.log` |
| `tests/rp-tables.spec.ts:559` (i) typing in a 40-page document of tables stays inside the keystroke budget | `expect(received).toBeLessThanOrEqual(expected)` (a time budget) | passed alone (30.4 s), `alone4.log` |

`markdown-roundtrip.spec.ts:196`, why it split (inferred from the test's steps, not shown by a run): `buildRichProject` clicks the text "First sentence with a note", presses End and inserts a table. Under load the table went in where the click left the caret, before End took effect, so the table split the paragraph inside "text". That is the 0.6.0 follow-up 3 class (a test that acted before the editor had read the selection), not a time budget.

Later runs: `drop-target.spec.ts:123`, `performance.spec.ts:109` and `rp-tables.spec.ts:559` (i) failing in a full run and passing alone is the same known flake. `markdown-roundtrip.spec.ts:196` counts as the same flake only when it fails with that same mid-word split of the first paragraph ("... and more t" / "ext.") and passes alone; any other failure of it is new. Anything else failing is new.

## Skipped per spec file (what later runs may skip: master Decision 10)
Passed / failed / skipped per spec file from the full run. Files with skips: command-palette 4, fb-folders 1, fp-parity 48, fp40-shots 2, fragments-panel 4, layout-gallery 49, layout-invariants 6, my-columns-shots 2, my-focus 12, my-looks 6, my-multiselect-projects 1, my-notes 1, my-prose 2, my-settings-reset 1, my-settings-rows 3, my-settings-tabs 4, my-surface 6, my-third-pane 4, my-updates 1, ob-drag 1, ob-outline 1, ob-pins 3, ob-sort-menu 4, readme-gallery 21, readme-shots 1, sidebar-context-menu 4, sidebar-search 8, w07-baseline 1 (total 201). Every other file skips nothing. The 201 skipped titles, by file, are in the appendix "Skipped case titles".

| Spec file | Passed | Failed | Skipped |
|---|---|---|---|
| tests/accessibility.spec.ts | 4 | 0 | 0 |
| tests/alignment.spec.ts | 13 | 0 | 0 |
| tests/ap-chicago-lazy.spec.ts | 1 | 0 | 0 |
| tests/ap-citation-card.spec.ts | 4 | 0 | 0 |
| tests/ap-cite-inline.spec.ts | 5 | 0 | 0 |
| tests/ap-editor-page-labels.spec.ts | 3 | 0 | 0 |
| tests/ap-references.spec.ts | 4 | 0 | 0 |
| tests/ap-research-panel.spec.ts | 5 | 0 | 0 |
| tests/ap-switch-move.spec.ts | 2 | 0 | 0 |
| tests/ap-switch.spec.ts | 6 | 0 | 0 |
| tests/appearance.spec.ts | 21 | 0 | 0 |
| tests/assets.spec.ts | 9 | 0 | 0 |
| tests/cb-backup-close.spec.ts | 2 | 0 | 0 |
| tests/cb-export-align.spec.ts | 4 | 0 | 0 |
| tests/cb-italic-notes.spec.ts | 1 | 0 | 0 |
| tests/cb-late-image.spec.ts | 3 | 0 | 0 |
| tests/cb-research-actions.spec.ts | 8 | 0 | 0 |
| tests/cb-restore-backup.spec.ts | 3 | 0 | 0 |
| tests/cb-shortcuts-status.spec.ts | 1 | 0 | 0 |
| tests/cb-split-image.spec.ts | 2 | 0 | 0 |
| tests/cb-trash-look.spec.ts | 5 | 0 | 0 |
| tests/ch-source-form-a.spec.ts | 8 | 0 | 0 |
| tests/ch-source-form-b.spec.ts | 5 | 0 | 0 |
| tests/ch-source-names.spec.ts | 6 | 0 | 0 |
| tests/ci-indent.spec.ts | 6 | 0 | 0 |
| tests/command-palette.spec.ts | 10 | 0 | 4 |
| tests/comments.spec.ts | 2 | 0 | 0 |
| tests/drag-reorder.spec.ts | 14 | 0 | 0 |
| tests/drop-target.spec.ts | 6 | 1 | 0 |
| tests/ed-caption-keys.spec.ts | 1 | 0 | 0 |
| tests/ed-doc-ends.spec.ts | 2 | 0 | 0 |
| tests/ed-escape-picks.spec.ts | 5 | 0 | 0 |
| tests/ed-export-keys.spec.ts | 6 | 0 | 0 |
| tests/ed-open-note.spec.ts | 2 | 0 | 0 |
| tests/ed-order-probe.spec.ts | 4 | 0 | 0 |
| tests/ed-read-peek.spec.ts | 3 | 0 | 0 |
| tests/ed-redo.spec.ts | 14 | 0 | 0 |
| tests/editor-toolbar.spec.ts | 17 | 0 | 0 |
| tests/fb-folder-order.spec.ts | 9 | 0 | 0 |
| tests/fb-folders.spec.ts | 15 | 0 | 1 |
| tests/fb-paged-read.spec.ts | 2 | 0 | 0 |
| tests/fb-projects-meta.spec.ts | 4 | 0 | 0 |
| tests/fb-research-collapse.spec.ts | 1 | 0 | 0 |
| tests/fb-research-drag.spec.ts | 1 | 0 | 0 |
| tests/fb-sort-menu.spec.ts | 4 | 0 | 0 |
| tests/fb-tab-drag.spec.ts | 3 | 0 | 0 |
| tests/features.spec.ts | 10 | 0 | 0 |
| tests/floating.spec.ts | 42 | 0 | 0 |
| tests/footnotes.spec.ts | 7 | 0 | 0 |
| tests/fp-checkbox-rows.spec.ts | 5 | 0 | 0 |
| tests/fp-context-menu-top.spec.ts | 3 | 0 | 0 |
| tests/fp-controls.spec.ts | 2 | 0 | 0 |
| tests/fp-export-popover.spec.ts | 17 | 0 | 0 |
| tests/fp-headings.spec.ts | 8 | 0 | 0 |
| tests/fp-modal-frame.spec.ts | 5 | 0 | 0 |
| tests/fp-note-peek.spec.ts | 9 | 0 | 0 |
| tests/fp-parity.spec.ts | 0 | 0 | 48 |
| tests/fp-quiet-scroll.spec.ts | 13 | 0 | 0 |
| tests/fp-research-rail.spec.ts | 6 | 0 | 0 |
| tests/fp-set-aside.spec.ts | 5 | 0 | 0 |
| tests/fp-settings-popover.spec.ts | 6 | 0 | 0 |
| tests/fp-small-defects.spec.ts | 2 | 0 | 0 |
| tests/fp-undo-sidebar.spec.ts | 3 | 0 | 0 |
| tests/fp-version-pages.spec.ts | 9 | 0 | 0 |
| tests/fp40-shots.spec.ts | 0 | 0 | 2 |
| tests/fragments-panel.spec.ts | 7 | 0 | 4 |
| tests/housekeeping.spec.ts | 4 | 0 | 0 |
| tests/hover-emphasis.spec.ts | 4 | 0 | 0 |
| tests/hs1-export-menu.spec.ts | 1 | 0 | 0 |
| tests/hs10-repairs.spec.ts | 3 | 0 | 0 |
| tests/hs11-font-focus.spec.ts | 16 | 0 | 0 |
| tests/hs2-spacing.spec.ts | 1 | 0 | 0 |
| tests/hs3-checkbox.spec.ts | 3 | 0 | 0 |
| tests/hs4-sidebar-align.spec.ts | 3 | 0 | 0 |
| tests/hs7-document-font.spec.ts | 3 | 0 | 0 |
| tests/hs8-page-numbers.spec.ts | 1 | 0 | 0 |
| tests/hs9-top-level-sections.spec.ts | 8 | 0 | 0 |
| tests/import-cancel.spec.ts | 5 | 0 | 0 |
| tests/import.spec.ts | 3 | 0 | 0 |
| tests/layout-gallery.spec.ts | 0 | 0 | 49 |
| tests/layout-invariants.spec.ts | 39 | 0 | 6 |
| tests/layout.spec.ts | 7 | 0 | 0 |
| tests/markdown-roundtrip.spec.ts | 10 | 1 | 0 |
| tests/motion-u5.spec.ts | 3 | 0 | 0 |
| tests/motion-u6.spec.ts | 1 | 0 | 0 |
| tests/motion-u7.spec.ts | 2 | 0 | 0 |
| tests/motion.spec.ts | 7 | 0 | 0 |
| tests/my-appearance.spec.ts | 7 | 0 | 0 |
| tests/my-backups.spec.ts | 2 | 0 | 0 |
| tests/my-bottom-rows.spec.ts | 2 | 0 | 0 |
| tests/my-columns-fields.spec.ts | 3 | 0 | 0 |
| tests/my-columns-shots.spec.ts | 0 | 0 | 2 |
| tests/my-columns.spec.ts | 19 | 0 | 0 |
| tests/my-defaults.spec.ts | 6 | 0 | 0 |
| tests/my-defects-app.spec.ts | 3 | 0 | 0 |
| tests/my-defects-research.spec.ts | 1 | 0 | 0 |
| tests/my-defects-ruler.spec.ts | 6 | 0 | 0 |
| tests/my-document-fonts.spec.ts | 6 | 0 | 0 |
| tests/my-duplicate-editor.spec.ts | 3 | 0 | 0 |
| tests/my-duplicate.spec.ts | 5 | 0 | 0 |
| tests/my-find-project.spec.ts | 10 | 0 | 0 |
| tests/my-find.spec.ts | 19 | 0 | 0 |
| tests/my-focus.spec.ts | 8 | 0 | 12 |
| tests/my-footer-order.spec.ts | 4 | 0 | 0 |
| tests/my-format.spec.ts | 16 | 0 | 0 |
| tests/my-headings.spec.ts | 10 | 0 | 0 |
| tests/my-history.spec.ts | 1 | 0 | 0 |
| tests/my-images.spec.ts | 5 | 0 | 0 |
| tests/my-keys-writer.spec.ts | 1 | 0 | 0 |
| tests/my-keys.spec.ts | 4 | 0 | 0 |
| tests/my-language-views.spec.ts | 11 | 0 | 0 |
| tests/my-links.spec.ts | 11 | 0 | 0 |
| tests/my-looks.spec.ts | 17 | 0 | 6 |
| tests/my-menu-scroll.spec.ts | 1 | 0 | 0 |
| tests/my-multi-delete.spec.ts | 1 | 0 | 0 |
| tests/my-multiselect-projects.spec.ts | 12 | 0 | 1 |
| tests/my-multiselect-sidebar.spec.ts | 11 | 0 | 0 |
| tests/my-notes.spec.ts | 6 | 0 | 1 |
| tests/my-page-footer.spec.ts | 1 | 0 | 0 |
| tests/my-page-setup-undo.spec.ts | 4 | 0 | 0 |
| tests/my-page-setup.spec.ts | 2 | 0 | 0 |
| tests/my-pageview-action.spec.ts | 3 | 0 | 0 |
| tests/my-palette.spec.ts | 6 | 0 | 0 |
| tests/my-projects-extras.spec.ts | 2 | 0 | 0 |
| tests/my-prose.spec.ts | 3 | 0 | 2 |
| tests/my-quote-insert.spec.ts | 1 | 0 | 0 |
| tests/my-read-contents.spec.ts | 4 | 0 | 0 |
| tests/my-research.spec.ts | 11 | 0 | 0 |
| tests/my-save-switch.spec.ts | 1 | 0 | 0 |
| tests/my-settings-reset.spec.ts | 10 | 0 | 1 |
| tests/my-settings-rows.spec.ts | 27 | 0 | 3 |
| tests/my-settings-tabs.spec.ts | 36 | 0 | 4 |
| tests/my-setup.spec.ts | 11 | 0 | 0 |
| tests/my-shell.spec.ts | 7 | 0 | 0 |
| tests/my-split-merge.spec.ts | 3 | 0 | 0 |
| tests/my-surface.spec.ts | 12 | 0 | 6 |
| tests/my-tables.spec.ts | 10 | 0 | 0 |
| tests/my-third-pane.spec.ts | 11 | 0 | 4 |
| tests/my-toolbar-more.spec.ts | 8 | 0 | 0 |
| tests/my-toolbar.spec.ts | 4 | 0 | 0 |
| tests/my-trash-open.spec.ts | 4 | 0 | 0 |
| tests/my-trash-sweep.spec.ts | 1 | 0 | 0 |
| tests/my-typing.spec.ts | 1 | 0 | 0 |
| tests/my-undo-steps.spec.ts | 2 | 0 | 0 |
| tests/my-undo.spec.ts | 16 | 0 | 0 |
| tests/my-updates.spec.ts | 6 | 0 | 1 |
| tests/my-zoom-keys.spec.ts | 1 | 0 | 0 |
| tests/notice.spec.ts | 7 | 0 | 0 |
| tests/ob-drag.spec.ts | 17 | 0 | 1 |
| tests/ob-outline.spec.ts | 16 | 0 | 1 |
| tests/ob-pins.spec.ts | 14 | 0 | 3 |
| tests/ob-sort-menu.spec.ts | 8 | 0 | 4 |
| tests/of1-text-notes.spec.ts | 4 | 0 | 0 |
| tests/of2-fragment-title.spec.ts | 1 | 0 | 0 |
| tests/of3-rulers.spec.ts | 11 | 0 | 0 |
| tests/of5-settings.spec.ts | 5 | 0 | 0 |
| tests/of6-recent-fonts.spec.ts | 9 | 0 | 0 |
| tests/page-break.spec.ts | 3 | 0 | 0 |
| tests/pages-gap.spec.ts | 10 | 0 | 0 |
| tests/pages-zoom.spec.ts | 1 | 0 | 0 |
| tests/pages.spec.ts | 6 | 0 | 0 |
| tests/performance.spec.ts | 5 | 1 | 0 |
| tests/popover-bounds.spec.ts | 8 | 0 | 0 |
| tests/projects-screen.spec.ts | 44 | 0 | 0 |
| tests/pv-capture.spec.ts | 11 | 0 | 0 |
| tests/pv-find.spec.ts | 11 | 0 | 0 |
| tests/pv-highlights.spec.ts | 9 | 0 | 0 |
| tests/pv-limits.spec.ts | 3 | 0 | 0 |
| tests/pv-policy.spec.ts | 4 | 0 | 0 |
| tests/pv-project-search.spec.ts | 9 | 0 | 0 |
| tests/pv-quote-check.spec.ts | 10 | 0 | 0 |
| tests/pv-viewer.spec.ts | 10 | 0 | 0 |
| tests/readme-gallery.spec.ts | 0 | 0 | 21 |
| tests/readme-shots.spec.ts | 0 | 0 | 1 |
| tests/research-library.spec.ts | 8 | 0 | 0 |
| tests/research-pdf.spec.ts | 2 | 0 | 0 |
| tests/research.spec.ts | 20 | 0 | 0 |
| tests/revisions.spec.ts | 5 | 0 | 0 |
| tests/rich-import.spec.ts | 7 | 0 | 0 |
| tests/rp-caret-probe.spec.ts | 1 | 0 | 0 |
| tests/rp-code.spec.ts | 8 | 0 | 0 |
| tests/rp-endnotes.spec.ts | 5 | 0 | 0 |
| tests/rp-footnotes.spec.ts | 13 | 0 | 0 |
| tests/rp-keys.spec.ts | 17 | 0 | 0 |
| tests/rp-lists.spec.ts | 19 | 0 | 0 |
| tests/rp-print.spec.ts | 1 | 0 | 0 |
| tests/rp-quotes.spec.ts | 15 | 0 | 0 |
| tests/rp-tables-probe.spec.ts | 3 | 0 | 0 |
| tests/rp-tables.spec.ts | 28 | 1 | 0 |
| tests/rp-units.spec.ts | 2 | 0 | 0 |
| tests/ruler.spec.ts | 39 | 0 | 0 |
| tests/sb-motion-fragment.spec.ts | 4 | 0 | 0 |
| tests/sb-motion-projects.spec.ts | 6 | 0 | 0 |
| tests/sb-page-header.spec.ts | 9 | 0 | 0 |
| tests/sb-table-menu-flip.spec.ts | 3 | 0 | 0 |
| tests/scroll-fade.spec.ts | 3 | 0 | 0 |
| tests/scrollspy.spec.ts | 22 | 0 | 0 |
| tests/shortcuts.spec.ts | 16 | 0 | 0 |
| tests/sidebar-context-menu.spec.ts | 18 | 0 | 4 |
| tests/sidebar-rename.spec.ts | 4 | 0 | 0 |
| tests/sidebar-search.spec.ts | 7 | 0 | 8 |
| tests/sidebar-selection.spec.ts | 29 | 0 | 0 |
| tests/snapshots-dialog.spec.ts | 3 | 0 | 0 |
| tests/split-view.spec.ts | 27 | 0 | 0 |
| tests/t10-dropdown-label.spec.ts | 4 | 0 | 0 |
| tests/t251-marker-image.spec.ts | 1 | 0 | 0 |
| tests/tables-context.spec.ts | 3 | 0 | 0 |
| tests/ty-pdf-engine.spec.ts | 1 | 0 | 0 |
| tests/w0-assets.spec.ts | 1 | 0 | 0 |
| tests/w0-editor-area.spec.ts | 1 | 0 | 0 |
| tests/w0-palette-list.spec.ts | 2 | 0 | 0 |
| tests/w07-baseline.spec.ts | 0 | 0 | 1 |
| tests/w9-blank-click.spec.ts | 2 | 0 | 0 |
| tests/w9-export-menu.spec.ts | 5 | 0 | 0 |
| tests/w9-font-menu.spec.ts | 1 | 0 | 0 |
| tests/w9-fonts.spec.ts | 1 | 0 | 0 |
| tests/w9-icon-magnify.spec.ts | 1 | 0 | 0 |
| tests/w9-open-beside.spec.ts | 1 | 0 | 0 |
| tests/w9-projects-page.spec.ts | 10 | 0 | 0 |
| tests/w9-prose-menu.spec.ts | 16 | 0 | 0 |
| tests/w9-research-motion.spec.ts | 4 | 0 | 0 |
| tests/w9-research-panel.spec.ts | 1 | 0 | 0 |
| tests/w9-settings-nav.spec.ts | 3 | 0 | 0 |
| tests/w9-side-ruler.spec.ts | 4 | 0 | 0 |
| tests/w9-sidebar-scroll.spec.ts | 1 | 0 | 0 |
| tests/w9-used-in.spec.ts | 4 | 0 | 0 |
| tests/writing-aids.spec.ts | 15 | 0 | 0 |
| tests/writing.spec.ts | 3 | 0 | 0 |
| tests/zotero.spec.ts | 4 | 0 | 0 |
| TOTAL (229 files) | 1627 | 4 | 201 |

## Tab stops
Counted by `countTabStops` (`tests/helpers/baselineMeasures.ts`) in light, after the picture, Chromium, isolated storage. Raw values are in `baseline/shots/measures.json`; the stop lists are in the appendix.

| Window | Fixture | Size | Tab stops |
|---|---|---|---|
| Projects page | one project, "Gallery project", opened then back to the Projects page | 1240x840 | 20 |
| Project window | richProject: "Gallery project", three Manuscript sections, header "Part two" with "Interlude" | 1240x840 | 67 |
| Projects page | one project, "Gallery project", opened then back to the Projects page | 2560x1415 | 20 |
| Project window | richProject: "Gallery project", three Manuscript sections, header "Part two" with "Interlude" | 2560x1415 | 76 |

## Formatting bar content width
`formatBarContentWidth` at 2560 x 1415, light, "Gallery project" with three sections (the sum `fitToolbar` in `src/Writer.tsx` makes: group widths + column gap x (groups - 1) + side padding).

| View | Groups | Width (px) | hasMore |
|---|---|---|---|
| Page (2560x1415) | 18 | 1260 | false |
| Continuous (2560x1415) | 18 | 1260 | false |

`hasMore` is false in both, so the stop-and-ask case (more formatting still showing at 2560) did not arise and no 3200 x 1415 measure was taken. The two widths are equal because the groups, gap and padding are the same in both views.

## Pictures
72 PNGs, `measures.json` and `manifest.json` in `docs/agent-work/2026-12-13-0.7.0/baseline/shots/` (a control: nothing later writes there; FIN-4's after-pictures go to `baseline/after/`). Name: `<scene>-<w>x<h>-<scheme>.png`. The manifest has 72 entries keyed the same way, all `"status": "taken"`, each with a `setup` (fixture, viewport, scheme, appearance, interface font, requested zoom, saved widths and shares as `savedWidthsAndShares` -- the sidebar's width, pinned and floating, the Research panel width if saved, and per split its pane kinds, focused pane and ratios, with no ids -- and for the combined scenes the target source/phrase, requested offset and focus action) apart from `observations` (actual focus, bounds, clipping, zoom, divider shares, raw scrollTop per scroller).

- 48 surface pictures: scenes `projects`, `editor-sidebar`, `read-manuscript`, `split-view` (from `SURFACES` in `tests/helpers/galleryStates.ts`) at 850x600, 900x700, 1240x840, 1280x800, 1600x1000, 2560x1415, each light and dark.
- 24 combined-scene pictures: `research-source`, `pdf-beside`, `settings-writing`, `find-replace` at 850x600, 1240x840, 2560x1415, each light and dark.
- A second full run of the same spec, on the same day, gave 72 PNGs byte-identical to these (checked with `cmp`), so on the same day a later difference is a change, not noise. Not across days: the Projects pictures (`projects-*`, 12 of them) show the projects' edited and added dates, and these carry the capture date (Dec 14, 2026); they, and any other picture that shows a date, will differ on another day without any change. Compare those by eye or on the same day.
- Repair (T798, same day): the spec now stores setup without ids. Two consecutive runs gave manifests whose `setup` (and `observations`) are identical for all 72 records, 72 byte-identical PNGs and the same `measures.json`; `cmp` of the 72 new PNGs against the control before it was replaced: 0 differ. The second run's 72 PNGs, `measures.json` and `manifest.json` are the copies now in `baseline/shots/`.
- Each picture is its own browser context (new storage, reduced motion). The spec waits for fonts, images, a PDF page's canvas and a settled layout before the picture.

## Commands (FIN-4 repeats these)
```
npx tsc -b
npm test
npm test -- src/layoutPrimitives.test.ts
npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts
npm test -- src/fileSize.test.ts
npm test -- src/export/chicagoUnchanged.test.ts ; git status --short src/export/__snapshots__
scripts/test-slot.sh --slot1 "<id>" -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1
scripts/test-slot.sh "<id>" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- --trace off --output node_modules/.cache/personal-word-beta/v7/<id>-full'
scripts/test-slot.sh "<id>" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && W07_BASELINE=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/w07-baseline.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/<id>'
scripts/test-slot.sh "<id>" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/w07-baseline.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/<id>-skip'
```
Logs go under `node_modules/.cache/personal-word-beta/v7/<id>-logs/`, never inside a Playwright `--output` folder.

## Appendix: tab stop lists

### tabStops Projects page 1240x840 (20)
1. button:Projects
2. button:Gallery project
3. button:Close Gallery project
4. button:Start new project
5. button:Import writing (text, Markdown, Word, HT
6. button:Search projects
7. button:Sort projects
8. button:New folder
9. button:Settings
10. button:Name
11. button:↓Edited
12. separator:Resize Edited column
13. button:Words
14. separator:Resize Words column
15. button:Sections
16. separator:Resize Sections column
17. button:Added
18. separator:Resize Added column
19. button:Gallery project
20. button:Delete project Gallery project

### tabStops project window 1240x840 (67)
1. button:Projects
2. button:Gallery project
3. button:Close Gallery project
4. button:Gallery project
5. button:Unpin sidebar
6. input:Search project
7. button:Manuscript
8. button:New section
9. button:Hide Manuscript
10. button:Opening
11. button:More actions for Opening
12. button:Open Opening beside
13. button:Chapter two
14. button:More actions for Chapter two
15. button:Open Chapter two beside
16. button:Chapter three
17. button:More actions for Chapter three
18. button:Open Chapter three beside
19. button:Go to Opening
20. button:Go to Chapter two
21. button:Go to Chapter three
22. button:Fragments
23. button:New fragment
24. button:Hide Fragments
25. button:Research
26. button:New research note
27. button:Hide Research
28. button:Part two
29. button:New section in Part two
30. button:Hide Part two
31. button:Interlude
32. button:More actions for Interlude
33. button:Open Interlude beside
34. button:Go to Interlude
35. button:Add header
36. button:Read manuscript
37. button:Comments
38. button:Snapshots & history
39. button:Settings
40. separator:Sidebar width
41. button:Toggle sidebar
42. button:Rename section
43. button:Delete section
44. button:Saved
45. button:Snapshot
46. button:Export
47. button:Undo
48. button:Editor zoom
49. button:Paragraph style
50. button:Font family
51. button:Decrease font size
52. input:Font size
53. button:Increase font size
54. button:Bold (⌘B)
55. button:Italic (⌘I)
56. button:Underline (⌘U)
57. button:Strikethrough
58. button:Add link
59. button:Insert image
60. button:Insert table
61. button:Bullet list
62. button:Numbered list
63. button:Block quote
64. button:More formatting
65. button:Comment on selection
66. button:Keep as fragment
67. textbox:Writing editor

### tabStops Projects page 2560x1415 (20)
1. button:Projects
2. button:Gallery project
3. button:Close Gallery project
4. button:Start new project
5. button:Import writing (text, Markdown, Word, HT
6. button:Search projects
7. button:Sort projects
8. button:New folder
9. button:Settings
10. button:Name
11. button:↓Edited
12. separator:Resize Edited column
13. button:Words
14. separator:Resize Words column
15. button:Sections
16. separator:Resize Sections column
17. button:Added
18. separator:Resize Added column
19. button:Gallery project
20. button:Delete project Gallery project

### tabStops project window 2560x1415 (76)
1. button:Projects
2. button:Gallery project
3. button:Close Gallery project
4. button:Gallery project
5. button:Unpin sidebar
6. input:Search project
7. button:Manuscript
8. button:New section
9. button:Hide Manuscript
10. button:Opening
11. button:More actions for Opening
12. button:Open Opening beside
13. button:Chapter two
14. button:More actions for Chapter two
15. button:Open Chapter two beside
16. button:Chapter three
17. button:More actions for Chapter three
18. button:Open Chapter three beside
19. button:Go to Opening
20. button:Go to Chapter two
21. button:Go to Chapter three
22. button:Fragments
23. button:New fragment
24. button:Hide Fragments
25. button:Research
26. button:New research note
27. button:Hide Research
28. button:Part two
29. button:New section in Part two
30. button:Hide Part two
31. button:Interlude
32. button:More actions for Interlude
33. button:Open Interlude beside
34. button:Go to Interlude
35. button:Add header
36. button:Read manuscript
37. button:Comments
38. button:Snapshots & history
39. button:Settings
40. separator:Sidebar width
41. button:Toggle sidebar
42. button:Rename section
43. button:Delete section
44. button:Saved
45. button:Snapshot
46. button:Export
47. button:Undo
48. button:Editor zoom
49. button:Paragraph style
50. button:Font family
51. button:Decrease font size
52. input:Font size
53. button:Increase font size
54. button:Bold (⌘B)
55. button:Italic (⌘I)
56. button:Underline (⌘U)
57. button:Strikethrough
58. button:Text colour and highlight
59. button:Align
60. button:Add link
61. button:Insert image
62. button:Insert table
63. button:Bullet list
64. button:Numbered list
65. button:Block quote
66. button:Decrease indent
67. button:Increase indent
68. button:Line and paragraph spacing
69. button:Page view
70. button:Headings
71. button:Focus mode
72. button:Prose check
73. button:Page setup
74. button:Comment on selection
75. button:Keep as fragment
76. textbox:Writing editor

## Appendix: skipped case titles (the 201 skips of the full run, by spec file)
Taken from the full run's log (`node_modules/.cache/personal-word-beta/v7/W0-B-logs/full.log`, the `-` lines of the list reporter), no re-run. A later run may skip these cases and no others (master Decision 10): a skip of a title not listed here, or a listed title missing while another case is skipped in its place, is a substituted skip and the review rejects it. Titles are as Playwright prints them (`line:column › describe › title`); no file has the same title twice.

### tests/command-palette.spec.ts (4)
- `241:5` › screenshot light Plain
- `241:5` › screenshot light Color
- `241:5` › screenshot dark Plain
- `241:5` › screenshot dark Color

### tests/fb-folders.spec.ts (1)
- `367:1` › screenshots: two folders, a subfolder and projects inside

### tests/fp-parity.spec.ts (48)
- `191:9` › parity › light › projects (light)
- `191:9` › parity › light › new-project-menu (light)
- `191:9` › parity › light › editor-sidebar (light)
- `191:9` › parity › light › heading-context-menu (light)
- `191:9` › parity › light › entry-context-menu (light)
- `191:9` › parity › light › export-menu (light)
- `191:9` › parity › light › popover-zoom (light)
- `191:9` › parity › light › popover-paragraph-style (light)
- `191:9` › parity › light › popover-font (light)
- `191:9` › parity › light › popover-line-spacing (light)
- `191:9` › parity › light › popover-page-setup (light)
- `191:9` › parity › light › popover-prose-check (light)
- `191:9` › parity › light › popover-table-controls (light)
- `191:9` › parity › light › more-formatting-narrow (light)
- `191:9` › parity › light › command-palette (light)
- `191:9` › parity › light › settings-general (light)
- `191:9` › parity › light › settings-appearance (light)
- `191:9` › parity › light › name-dialog (light)
- `191:9` › parity › light › comments-panel (light)
- `191:9` › parity › light › research-source (light)
- `191:9` › parity › light › fragments-panel (light)
- `191:9` › parity › light › read-manuscript (light)
- `191:9` › parity › light › split-view (light)
- `191:9` › parity › light › floating-sidebar (light)
- `191:9` › parity › dark › projects (dark)
- `191:9` › parity › dark › new-project-menu (dark)
- `191:9` › parity › dark › editor-sidebar (dark)
- `191:9` › parity › dark › heading-context-menu (dark)
- `191:9` › parity › dark › entry-context-menu (dark)
- `191:9` › parity › dark › export-menu (dark)
- `191:9` › parity › dark › popover-zoom (dark)
- `191:9` › parity › dark › popover-paragraph-style (dark)
- `191:9` › parity › dark › popover-font (dark)
- `191:9` › parity › dark › popover-line-spacing (dark)
- `191:9` › parity › dark › popover-page-setup (dark)
- `191:9` › parity › dark › popover-prose-check (dark)
- `191:9` › parity › dark › popover-table-controls (dark)
- `191:9` › parity › dark › more-formatting-narrow (dark)
- `191:9` › parity › dark › command-palette (dark)
- `191:9` › parity › dark › settings-general (dark)
- `191:9` › parity › dark › settings-appearance (dark)
- `191:9` › parity › dark › name-dialog (dark)
- `191:9` › parity › dark › comments-panel (dark)
- `191:9` › parity › dark › research-source (dark)
- `191:9` › parity › dark › fragments-panel (dark)
- `191:9` › parity › dark › read-manuscript (dark)
- `191:9` › parity › dark › split-view (dark)
- `191:9` › parity › dark › floating-sidebar (dark)

### tests/fp40-shots.spec.ts (2)
- `10:1` › Projects page, About, What's new and a dialog say Writing Software
- `79:1` › the app menu model, drawn from the real menu definition

### tests/fragments-panel.spec.ts (4)
- `202:7` › FP39 screenshots › six fragments closed, one open: docked light
- `202:7` › FP39 screenshots › six fragments closed, one open: docked dark
- `202:7` › FP39 screenshots › six fragments closed, one open: floating light
- `202:7` › FP39 screenshots › six fragments closed, one open: floating dark

### tests/layout-gallery.spec.ts (49)
- `23:3` › layout gallery › ink() measures drawn text and icons inside their boxes
- `45:9` › layout gallery › light › projects (light)
- `45:9` › layout gallery › light › new-project-menu (light)
- `45:9` › layout gallery › light › editor-sidebar (light)
- `45:9` › layout gallery › light › heading-context-menu (light)
- `45:9` › layout gallery › light › entry-context-menu (light)
- `45:9` › layout gallery › light › export-menu (light)
- `45:9` › layout gallery › light › popover-zoom (light)
- `45:9` › layout gallery › light › popover-paragraph-style (light)
- `45:9` › layout gallery › light › popover-font (light)
- `45:9` › layout gallery › light › popover-line-spacing (light)
- `45:9` › layout gallery › light › popover-page-setup (light)
- `45:9` › layout gallery › light › popover-prose-check (light)
- `45:9` › layout gallery › light › popover-table-controls (light)
- `45:9` › layout gallery › light › more-formatting-narrow (light)
- `45:9` › layout gallery › light › command-palette (light)
- `45:9` › layout gallery › light › settings-general (light)
- `45:9` › layout gallery › light › settings-appearance (light)
- `45:9` › layout gallery › light › name-dialog (light)
- `45:9` › layout gallery › light › comments-panel (light)
- `45:9` › layout gallery › light › research-source (light)
- `45:9` › layout gallery › light › fragments-panel (light)
- `45:9` › layout gallery › light › read-manuscript (light)
- `45:9` › layout gallery › light › split-view (light)
- `45:9` › layout gallery › light › floating-sidebar (light)
- `45:9` › layout gallery › dark › projects (dark)
- `45:9` › layout gallery › dark › new-project-menu (dark)
- `45:9` › layout gallery › dark › editor-sidebar (dark)
- `45:9` › layout gallery › dark › heading-context-menu (dark)
- `45:9` › layout gallery › dark › entry-context-menu (dark)
- `45:9` › layout gallery › dark › export-menu (dark)
- `45:9` › layout gallery › dark › popover-zoom (dark)
- `45:9` › layout gallery › dark › popover-paragraph-style (dark)
- `45:9` › layout gallery › dark › popover-font (dark)
- `45:9` › layout gallery › dark › popover-line-spacing (dark)
- `45:9` › layout gallery › dark › popover-page-setup (dark)
- `45:9` › layout gallery › dark › popover-prose-check (dark)
- `45:9` › layout gallery › dark › popover-table-controls (dark)
- `45:9` › layout gallery › dark › more-formatting-narrow (dark)
- `45:9` › layout gallery › dark › command-palette (dark)
- `45:9` › layout gallery › dark › settings-general (dark)
- `45:9` › layout gallery › dark › settings-appearance (dark)
- `45:9` › layout gallery › dark › name-dialog (dark)
- `45:9` › layout gallery › dark › comments-panel (dark)
- `45:9` › layout gallery › dark › research-source (dark)
- `45:9` › layout gallery › dark › fragments-panel (dark)
- `45:9` › layout gallery › dark › read-manuscript (dark)
- `45:9` › layout gallery › dark › split-view (dark)
- `45:9` › layout gallery › dark › floating-sidebar (dark)

### tests/layout-invariants.spec.ts (6)
- `812:7` › comments, fragments, revisions (T8) › T8 screenshots › T8: comments light
- `812:7` › comments, fragments, revisions (T8) › T8 screenshots › T8: comments dark
- `817:7` › comments, fragments, revisions (T8) › T8 screenshots › T8: fragments light
- `817:7` › comments, fragments, revisions (T8) › T8 screenshots › T8: fragments dark
- `824:7` › comments, fragments, revisions (T8) › T8 screenshots › T8: revision and read light
- `824:7` › comments, fragments, revisions (T8) › T8 screenshots › T8: revision and read dark

### tests/my-columns-shots.spec.ts (2)
- `23:3` › MY14 screenshots (light)
- `23:3` › MY14 screenshots (dark)

### tests/my-focus.spec.ts (12)
- `175:3` › screenshots light
- `175:3` › screenshots dark
- `192:3` › toolbar kept screenshots light
- `192:3` › toolbar kept screenshots dark
- `207:3` › sidebar screenshots light
- `207:3` › sidebar screenshots dark
- `229:5` › focus slider screenshots 1440 light
- `229:5` › focus slider screenshots 1440 dark
- `229:5` › focus slider screenshots 900 light
- `229:5` › focus slider screenshots 900 dark
- `244:3` › focus slider keyboard-focused screenshot light
- `244:3` › focus slider keyboard-focused screenshot dark

### tests/my-looks.spec.ts (6)
- `88:3` › look default: dark scheme writing page screenshot
- `88:3` › look paper: dark scheme writing page screenshot
- `88:3` › look sepia: dark scheme writing page screenshot
- `88:3` › look night: dark scheme writing page screenshot
- `88:3` › look high-contrast: dark scheme writing page screenshot
- `102:1` › default look: light writing page screenshot

### tests/my-multiselect-projects.spec.ts (1)
- `306:1` › screenshots of a selection at two widths (MY_SHOTS)

### tests/my-notes.spec.ts (1)
- `164:1` › editor screenshots: Endnotes with restarting numbers, light and dark

### tests/my-prose.spec.ts (2)
- `165:3` › Settings > Writing prose rules screenshot at 1280 px (light)
- `165:3` › Settings > Writing prose rules screenshot at 1280 px (dark)

### tests/my-settings-reset.spec.ts (1)
- `190:1` › General tab screenshots, light and dark

### tests/my-settings-rows.spec.ts (3)
- `306:1` › probe: Settings row geometry at 1440, 1000 and 800 px
- `321:1` › full-page Settings screenshots: every tab at 800 px, General, Page, Shortcuts and Goals at 1440 px, light and dark
- `342:1` › Settings tab screenshots at 1440 and 800, light and dark

### tests/my-settings-tabs.spec.ts (4)
- `467:5` › MY09b shots 800 light
- `467:5` › MY09b shots 800 dark
- `467:5` › MY09b shots 1440 light
- `467:5` › MY09b shots 1440 dark

### tests/my-surface.spec.ts (6)
- `284:5` › ruler at line length 50, light
- `284:5` › ruler at line length 110, light
- `284:5` › ruler at line length 50, dark
- `284:5` › ruler at line length 110, dark
- `299:3` › writing surface with the settings on, light
- `299:3` › writing surface with the settings on, dark

### tests/my-third-pane.spec.ts (4)
- `488:5` › shots: three panes at 1800 px, light
- `488:5` › shots: three panes at 1600 px, light
- `488:5` › shots: three panes at 1800 px, dark
- `488:5` › shots: three panes at 1600 px, dark

### tests/my-updates.spec.ts (1)
- `191:1` › FP42 shots: What's new at 900, 1280 and 1600

### tests/ob-drag.spec.ts (1)
- `406:1` › screenshots: before, into and end mid-drag

### tests/ob-outline.spec.ts (1)
- `240:1` › screenshots: three-level tree, light and dark, 1280 and 600 wide

### tests/ob-pins.spec.ts (3)
- `360:1` › screenshots: the band
- `376:3` › OB10 screenshots (light)
- `376:3` › OB10 screenshots (dark)

### tests/ob-sort-menu.spec.ts (4)
- `167:3` › screenshots of the open sort menu and the column chooser (light)
- `167:3` › screenshots of the open sort menu and the column chooser (dark)
- `259:3` › OB10b header focus ring screenshots (light)
- `259:3` › OB10b header focus ring screenshots (dark)

### tests/readme-gallery.spec.ts (21)
- `325:3` › README gallery › G00 demo project and saved storage
- `418:3` › README gallery › G01 settings tabs
- `447:3` › README gallery › G02 appearance
- `506:3` › README gallery › G03 header colours
- `529:3` › README gallery › G04 sidebar
- `580:3` › README gallery › G04b floating sidebar
- `595:3` › README gallery › G05 toolbar
- `636:5` › README gallery › dock › G05b toolbar dock
- `653:3` › README gallery › G06 writing surface
- `726:3` › README gallery › G07 footer
- `751:3` › README gallery › G08 health popover
- `763:3` › README gallery › G09 focus mode
- `781:3` › README gallery › G10 shortcuts
- `798:3` › README gallery › G11 command palette
- `815:3` › README gallery › G12 find and replace
- `836:3` › README gallery › G13 projects page
- `913:3` › README gallery › G14 split view
- `931:3` › README gallery › G15 history
- `949:3` › README gallery › G16 research
- `961:3` › README gallery › G17 read view
- `986:3` › README gallery › G18 export menu

### tests/readme-shots.spec.ts (1)
- `165:3` › README screenshots › demo project and the six images

### tests/sidebar-context-menu.spec.ts (4)
- `578:5` › screenshots light plain: menu on a section and a group heading; floating without dividers
- `578:5` › screenshots light color: menu on a section and a group heading; floating without dividers
- `578:5` › screenshots dark plain: menu on a section and a group heading; floating without dividers
- `578:5` › screenshots dark color: menu on a section and a group heading; floating without dividers

### tests/sidebar-search.spec.ts (8)
- `143:7` › screenshots light plain
- `143:7` › screenshots light plain floating
- `143:7` › screenshots light color
- `143:7` › screenshots light color floating
- `143:7` › screenshots dark plain
- `143:7` › screenshots dark plain floating
- `143:7` › screenshots dark color
- `143:7` › screenshots dark color floating

### tests/w07-baseline.spec.ts (1)
- `325:3` › W0-B baseline › the 72 before-pictures, the manifest and the counts (at `295:3` in the full run; the T798 repair moved it to line 325, same title)

## Combined scenes
Card W0-C (worker w0-sonnet-b, 2026-12-14; repaired by w0-opus-repair-b the same day, after review: the pictures were taken again). Fifty before-pictures of the combined scenes CS-1 to CS-8, taken from the untouched tree. CLAIMED, never VERIFIED; Chromium only, nothing here is the Mac app. CS-9 (the scroll mode) has no earlier equivalent: its control is `editor-sidebar` of `baseline/shots/`, and no picture was taken here.

- Pictures and `manifest.json` (50 entries, all `"taken": true`, none missing): `docs/agent-work/2026-12-13-0.7.0/baseline/scenes/` (a control like `baseline/shots/`: nothing writes into it again).
- Commit: `a89e9f3ae44ff7145c8a15213a12f6181a7e9f8d`
- `git status --short src/`: prints nothing (the pictures are of the untouched tree).
- Spec: `tests/w07-scenes.spec.ts` (one case; every picture in its own browser context; reduced motion; skipped unless `W07_BASELINE=1`).
- Command: `scripts/test-slot.sh "W0-C" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && W07_BASELINE=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/w07-scenes.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/W0-C'` -- 1 passed (2.3 min). Two full runs one after the other (runs G and H) gave byte-identical pictures and identical setup and observations in all 50 records. Each record's `setup` holds only the scene's inputs (what a replay sets up); everything the scene measured (pane widths, footer rows, rows shown, Read titles, the refusal text, root look attributes and so on) is under `observations.scene`. Against the first control (taken before the repair) only the two `cs8-sepia-find` pictures differ: Find now searches "section" (1 of 1, the match coloured) instead of a word the open section does not hold.
- Skipped form (`... PLAYWRIGHT_PREVIEW=1 ... --output node_modules/.cache/personal-word-beta/v7/W0-C-skip`): 1 skipped, exit 0.

| Scene | Picture name | Size | Schemes |
|---|---|---|---|
| CS-1 | `cs1-floating-research-find` | 2560x1415 | dark, light |
| CS-1 | `cs1-ordinary-research-find` | 2560x1415 | dark, light |
| CS-2 | `cs2-research-260-system` | 850x600 | dark, light |
| CS-2 | `cs2-research-260-system` | 1240x840 | dark, light |
| CS-2 | `cs2-research-260-futura` | 850x600 | dark, light |
| CS-3 | `cs3-three-writers` | 1240x840 | dark, light |
| CS-3 | `cs3-three-writers` | 2560x1415 | dark, light |
| CS-3 | `cs3-two-writers-unequal` | 1240x840 | dark, light |
| CS-4 | `cs4-table-notice-more` | 850x600 | dark, light |
| CS-4 | `cs4-image-description` | 850x600 | dark, light |
| CS-4 | `cs4-wrapped-footer` | 850x600 | dark, light |
| CS-5 | `cs5-search-title` | 1240x840 | dark, light |
| CS-5 | `cs5-search-body` | 1240x840 | dark, light |
| CS-5 | `cs5-search-both` | 1240x840 | dark, light |
| CS-5 | `cs5-search-none` | 1240x840 | dark, light |
| CS-5 | `cs5-selected` | 1240x840 | dark, light |
| CS-6 | `cs6-read-title-page` | 1240x840 | dark, light |
| CS-6 | `cs6-read-empties` | 1240x840 | dark, light |
| CS-7 | `cs7-settings-search` | 850x600 | dark, light |
| CS-7 | `cs7-shortcut-refusal` | 850x600 | dark, light |
| CS-8 | `cs8-sepia-find` | 1240x840 | dark, light |
| CS-8 | `cs8-night-new-project` | 1240x840 | dark, light |
| CS-8 | `cs8-high-contrast` | 1240x840 | dark, light |
| CS-8 | `cs8-paper` | 1240x840 | dark, light |
| CS-8 | `cs8-color` | 1240x840 | dark, light |

File names are `<picture name>-<w>x<h>-<scheme>.png`. The notes (`notes/W0-C.md`) say which existing spec each scene borrows its set-up from and what each scene's inputs were.

## WebKit

Added by W0-W (T800). CLAIMED, not VERIFIED: WebKit in Playwright is not the Mac app.

- Playwright 1.64.1. WebKit build: `WebKit 27.2 (playwright webkit v2370)`, installed with `npx playwright install webkit` into `~/Library/Caches/ms-playwright/webkit-2370` (84.5 MiB). `package.json` and `package-lock.json` unchanged.
- Switch: `PW_BROWSER=webkit` (read by `playwright.config.ts`; unset or anything else is Chromium). `tests/browser-identity.spec.ts` prints `browser: webkit` or `browser: chromium`.
- Command: `scripts/test-slot.sh "W0-W" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PW_BROWSER=webkit PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/browser-identity.spec.ts tests/accessibility.spec.ts tests/editor-toolbar.spec.ts tests/pages.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/W0-W-wk'`
- Result: 28 tests, 24 passed, 4 failed, 0 skipped (the page opened in WebKit; the identity test printed `browser: webkit`).

| File | Passed | Failed | Skipped |
|---|---|---|---|
| tests/browser-identity.spec.ts | 1 | 0 | 0 |
| tests/accessibility.spec.ts | 4 | 0 | 0 |
| tests/editor-toolbar.spec.ts | 14 | 3 | 0 |
| tests/pages.spec.ts | 5 | 1 | 0 |

WebKit failures (findings, not fixed; none of them fails in Chromium per the baseline table above):
- editor-toolbar.spec.ts:24 "Tab indents the paragraph and keeps focus in the editor": `expect(received).toEqual(expected)`: selection `offset: 19, domOffset: 19`, expected `0, 0`.
- editor-toolbar.spec.ts:300 "dock: keyboard focus peaks instantly": `expect(locator).toBeFocused() failed`, Bold button Expected focused, Received inactive.
- editor-toolbar.spec.ts:379 "format bar zoom, paragraph style and font dropdowns draw no border or fill": `expect(locator).toBeFocused() failed`, Editor zoom button Expected focused, Received inactive.
- pages.spec.ts:604 "a 585 px pane scales the page, keeps every page start, and scrolls only its own page number": `page 76 layout`: expected <= 1, received 2.

Inferred (not checked): the two toBeFocused failures are probably WebKit not tabbing to buttons by default (Safari needs Option+Tab), so a Tab-key focus test needs another way to reach the button.
