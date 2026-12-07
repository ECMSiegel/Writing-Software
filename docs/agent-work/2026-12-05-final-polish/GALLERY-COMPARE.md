# FP43 step 3 -- layout gallery, now against Wave 0

Reviewer: Opus gallery reviewer, 2026-12-07. Read-only comparison; no source touched.

- Now: `node_modules/.cache/personal-word-beta/fp/FP43-gallery-now/` (48 PNGs, working tree with Wave 4, uncommitted).
- Wave 0: `node_modules/.cache/personal-word-beta/fp/FP43-gallery-wave0/` (50 PNGs, worktree at c952999).
- Window 1440 x 900 (more-formatting-narrow: 1000 x 900). Every light pair (23) was looked at side by side.
- Dark: all 23 "now" dark pictures were opened and read. The Wave 0 dark twin was opened beside it for split-view and popover-zoom, and the sidebar headings of editor-sidebar were cropped and enlarged in both. For research-source, fragments-panel and export-menu the dark surfaces were measured by pixel in both. For the remaining dark pairs (new-project-menu, editor-sidebar, heading-context-menu, the seven toolbar popovers, command-palette, comments-panel, read-manuscript, split-view, projects) a script compared the six most common colours of the two pictures: none moved by more than 2000 samples. That check catches a changed surface colour; it cannot catch a wrong text or icon colour, a lost focus look or clipping, which is why every "now" dark picture was also read by eye.
- No pair is identical to the byte. Every state changes at least in the font, because FP24 made the System font the default. The table lists the font only where nothing else changed.

## Two fewer pictures

`sidebar-cards-light.png` and `sidebar-cards-dark.png` exist only in Wave 0. FP37 (card view removed) deleted that state from `tests/helpers/galleryStates.ts` (the diff from c952999 is only those 8 lines; it went in with the Wave 3 commit b280302). Expected.

## Table

| # | State | What changed | Task or ruling | Verdict |
|---|---|---|---|---|
| 1 | every state | All interface text is the System font, not Futura (narrower glyphs gone, weights read lighter) | FP24 | meant |
| 2 | every state | "--" separators now show as two hyphens; Futura used to draw them as one dash. The strings are the same (`ProjectLibrary.tsx:1293`, research titles) | FP24, AGENTS.md "UI dash separators are '--'" | meant |
| 3 | projects, new-project-menu | Top-left logo is the two letters "WS" (no words); the content below sits 2 px higher | FP40, FP04 (f) | meant |
| 4 | projects, new-project-menu | Buttons, menu rows and table columns shift a few px from the font's widths | FP24 | meant |
| 5 | editor-sidebar (and every editor state, read-manuscript) | Toolbar Font family reads "System", and the document text on the page and in Read now shows in the System font (Read's font is "Interface font") | FP24 | known (owner look 2) |
| 6 | editor-sidebar, split-view, entry/heading menus | The heading of the open section is still bolder than the others, but in the System font the step from semibold to bold is much smaller than it was in Futura | FP24 | meant (owner may want to look) |
| 7 | sidebar-cards | State removed | FP37 | meant |
| 8 | heading-context-menu | Font only | FP24 | meant |
| 9 | entry-context-menu | The menu is now as tall as its content: all 11 rows show (Wave 0 was cut off at "Duplicate" and scrolled) | FP25 | meant |
| 10 | export-menu | A 320 px popover under Export: Font size, Line spacing, First-line indent, Include bibliography, a rule, then the actions; "Preview PDF" is a new row; "Export settings..." is gone | FP34, owner pick e-1 (board decision) | meant |
| 11 | export-menu | The Font size value sits about 8 px left of the Line spacing value | FP34 | known |
| 12 | export-menu | Font size is a boxed number field and First-line indent a checkbox, where the e-1 mock-up drew borderless dropdowns | FP34 review (notes/FP34.md:44, accepted; not on the OWNER LOOK list) | meant |
| 13 | popover-zoom, popover-paragraph-style | Popover 2 px taller, so it no longer scrolls by 2 px | FP25d | meant |
| 14 | popover-font | A "System" row at the end of the list, checked | FP24 | known (owner look 2) |
| 15 | popover-line-spacing, popover-prose-check, popover-table-controls, comments-panel, read-manuscript | Font only | FP24 | meant |
| 16 | popover-page-setup | Popover 6 px wider (the button row's text is wider) | FP24 | meant |
| 17 | command-palette | Input row 2 px shorter | FP24 | meant |
| 18 | more-formatting-narrow | Four align rows became one "Align" row; the list is four rows shorter | FP26 (ruling "FP26 Align menu is a local role=menu") | meant |
| 19 | settings-general, settings-appearance | Settings is a 920 px popover over the project, with the X at the top right, not a page in the main pane | FP30, FP22, FP03 (c) c-1 | meant |
| 20 | settings-general, settings-appearance | Title "Settings" only; the "Project settings" heading is gone | ruling "one heading in the Settings dialog" | meant |
| 21 | settings-general, settings-appearance, name-dialog | Eyebrow "WRITING SOFTWARE"; "When Writing Software opens"; "Writing Software 0.5.0" | FP40, FP42 | meant |
| 22 | settings-general, settings-appearance | Six tabs (no Page, no Sidebar) | FP31 | meant |
| 23 | settings-general, settings-appearance | No "Every project" marks on app-wide rows | FP32 (note 14) | meant |
| 24 | settings-general | Setup block: "Save..." and "Load..." on one row; "Use this project's settings" and "Clear" on one row (Wave 0 wrapped to two lines and put Clear below) | FP32 (note 2) | meant |
| 25 | settings-general | The panel's lower edge fades ("Reset" fades out; it scrolls into view) | FP23 (Settings panel is on the fade list), FP30 card addendum | meant |
| 26 | settings-general | Search box has focus when the popover opens | FP30 (ModalFrame focus) | meant |
| 27 | settings-general, settings-appearance | Behind the popover the open section stays lit and the sidebar's Settings row is not lit (Wave 0 lit Settings) | ruling "the section behind the Settings popover stays lit" | meant |
| 28 | settings-appearance | Look group holds the Look rows then the Theme rows (Appearance, Palette, Interface font); App icon and Sidebar are groups on this tab; it opens at the top (Wave 0 scrolled down to Theme) | FP31 | meant |
| 29 | name-dialog | X at the top right; width unchanged (420 px); 3 px shorter from the font | FP22 | meant |
| 30 | research-source, fragments-panel | Panel heading 15 px semibold on the same line as the project title | FP38 (note 25), FP03 (d) d-1 | meant |
| 31 | research-source, fragments-panel | Docked panel uses the sidebar surface: light 255 -> 245,245,247; dark 32,32,35 -> 40,40,44 (measured) | FP38 | meant |
| 32 | research-source | Tabs 6 px lower; the action links wrap, so "Import file" sits alone on a second line (nothing is cut) | FP38 heading row, FP24 wider font | meant (owner may want to look) |
| 33 | research-source | The sidebar source row now ends in an ellipsis, "Yu -- Interior Chinatown (202..." (Wave 0 fit the whole title) | FP24 | meant |
| 34 | research-source | "Shortened note" fades at the panel's lower edge | FP23 (`.research-aside`) | meant |
| 35 | fragments-panel | The fragment starts closed: title, one preview line, a right chevron; Insert, Append, Open in editor, delete and Tags appear only once it is opened | FP39 | meant |
| 36 | fragments-panel, split-view | The view-toggle icon (layers) beside "+" on the open heading is gone | FP37 | meant |
| 37 | floating-sidebar | Read, Comments and History sit at the bottom of the window at the docked y; the list ends above them | FP38 (note 26) | meant |
| 38 | floating-sidebar | Settings sits in the full-width footer band; the footer's "Section page" moved right to x 294, as when docked | FP38 repair | known (owner look add) |
| 39 | floating-sidebar | One Align button in the toolbar instead of four | FP26 | meant |

Totals: 39 differences. Meant 35, known 4 (rows 5, 11, 14, 38), UNEXPLAINED 0, REGRESSION 0.

Row 6 check: the heading weight rules did not change since c952999 (`git diff c952999 -- src/styles.css src/components/*.css` touches no `.group-title` weight), so the smaller step comes from the font alone. Rows 6 and 32 are meant but worth the owner's eye.

Regression checks: no text is cut (the only shortening is the designed ellipsis in row 33); nothing overlaps (the floating Settings row clears the footer text); dark mode shows no new or wrong surface colour (the only colour change is FP38's panel surface, and it matches the sidebar in both schemes); no spacing grew where a card said it should shrink (FP25 and FP26 made menus fit or shorter; FP32's setup block got shorter). Focus rings can be judged only where the gallery shows a focused control: the Settings search box and the dialog Title field both show the focus look in light and dark.

## UNEXPLAINED and REGRESSION

None.

For the owner's eye, not defects:
- Row 6, the lit heading's weight step is small in the System font: `node_modules/.cache/personal-word-beta/fp/FP43-gallery-now/layout-gallery-layout-gallery-light-editor-sidebar-light-/editor-sidebar-light.png`.
- Row 32, Research action links wrap to two lines at 1440: `node_modules/.cache/personal-word-beta/fp/FP43-gallery-now/layout-gallery-layout-gallery-light-research-source-light-/research-source-light.png`.
