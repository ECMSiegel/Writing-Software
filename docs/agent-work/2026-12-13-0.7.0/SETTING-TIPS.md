# Setting explanations -- for the owner's approval
Status: APPROVED (owner, 2026-12-14, typed "Approved", with no edits. The wording under "With an explanation" is approved as written. The two rows under "Unsure", Goal scope and Goal day, get no explanation: the owner approved the list as it stands and did not ask for them. Main session's reading; the owner may add them later as a one-card change.)
Checked against the code 2026-12-13: 12 confirmed, 23 corrected, 0 unproven.
Drafted 2026-12-13. One or two sentences per setting, shown when the pointer rests on the setting's name. Settings not listed under "With an explanation" show nothing.

Notes for the reader: "Reach" is "App" (the whole app) or "Project" (this project only). The Shortcuts tab has no entries in `src/settings/defs/` (its rows come from the action list), so it is not covered here. The counts above cover the 35 lines the first draft had under "With an explanation" (the 23 corrected include 5 moved to "No explanation needed" because they draw no row). Five rows were added after the check (Palette, Page colour, Desk colour, Tint the current line, Hide the footer); they are not in the counts. "Checked" gives the line of code that proves the claim.

Rows are drawn by `SettingRow` (src/settings/SettingRow.tsx) except where a note says the row is drawn by its own block; a tip on such a row has to be attached in that block.

## With an explanation
### General
| Setting (as shown) | id | Reach | Explanation | Checked |
|---|---|---|---|---|
| When Writing Software opens | general.launch | App | Choose between starting on the Projects page or going straight back to the project and tabs you had open. | src/App.tsx:282 (tabs restored only for "tabs"); src/settings/defs/launch.ts:20-21 |
| New projects | newProject.defaults | App | The page and export settings every new blank project starts with. Use a project you have already set up as the model. | src/settings/defs/defaults.ts:119-122 (Blank or the saved template only); src/settings/SetupBlock.tsx:119 |
| Setup | setup.file | App | Saves your app-wide settings, shortcuts and own looks to a file, or loads them from one. Settings for a single project, templates and your writing are not included. | src/settings/setupFile.ts:18-27 |

### Appearance
| Setting (as shown) | id | Reach | Explanation | Checked |
|---|---|---|---|---|
| Look | look.id | App | A ready-made set of colours for the whole app, including looks you save or load. Paper and Sepia are always light; Default, Night and High contrast follow Appearance. | src/looks/builtin.ts:8-46; src/settings/GeneralSettings.tsx:17-38; src/settings/defs/look.ts:18 |
| Palette | appearance.main (palette) | App | Color gives each sidebar header its own icon colour and colours a few status marks and buttons. Plain keeps one accent colour throughout. | src/styles.css:120-139, 1922-1925 (buttons), 1930-1962; row drawn by its own block, src/settings/GeneralSettings.tsx:42 |
| Accent colour | accent | App | The colour of selected and active controls; "System" follows macOS. With Palette set to Color, it colours only the page and Read. | src/looks/controls.ts:55-56; src/styles.css:11, 120-121 (Color fixes --accent), 208-211 (page and Read keep it) |
| Page colour | page.colour | App | The colour of the page sheets in Page view. Text on them turns dark or light to stay readable. | src/editor/editor.css:642, 654-657; src/looks/controls.ts:58-65 |
| Desk colour | desk.colour | App | The colour around the pages in Page view, and behind an open PDF. | src/editor/editor.css:584; src/research/pdf/pdf.css:13 |
| Keep the page white in dark mode | page.whiteInDark | App | In dark mode, the pages in Page view stay white with dark text while the rest of the app goes dark. Light mode is not affected. | src/looks/controls.ts:58-65; src/editor/editor.css:642 (only Page view sheets use --page) |
| Tint the current paragraph (today: "Tint the current line"; card ST-13 renames it) | currentLine | App | Shades the whole paragraph or heading the cursor is in. (With the new name this may need no explanation: the owner may strike it.) | src/editor/currentLine.ts:5-13; src/editor/editor.css:561 |
| Reveal sidebar on hover | sidebar.hover | App | When the sidebar is not pinned, moving the pointer onto the window's left edge opens it. Off, it opens only from that edge strip or the sidebar button. | src/components/ProjectSidebar.tsx:1271-1277; src/app/Topbar.tsx:60-66 |
| Floating sidebar and research | sidebar.floating | App | Puts the sidebar in the left margin with no panel behind it, and shows the citation card in place of the research panel, when the margins are wide enough. | src/components/ProjectSidebar.tsx:761; src/components/floating.css:46-47; src/App.tsx:1948-1951 (card: not in split view); src/research/citation-card.css:9 (the card keeps its surface) |

### Writing
| Setting (as shown) | id | Reach | Explanation | Checked |
|---|---|---|---|---|
| Keep bright | focus.unit | App | In Focus mode, the paragraph or the single sentence the cursor is in stays at full strength. The rest is dimmed. | src/editor/writingAids.ts:92-117 |
| Dimmed text opacity | focus.dim | App | How faint the dimmed text is in Focus mode. A lower number is fainter, and a higher one is easier to read. | src/editor/writingAids.ts:125; src/editor/editor.css:9-10 (opacity, 0.1 to 0.6) |
| Hide the footer | focus.hideFooter | App | In Focus mode, hides the strip under the writing pane that shows the word count. The footer printed on pages stays. | src/editor/writingAids.ts:129; src/editor/focus-options.css:6 (.pane-footer) |
| Ignored words and phrases | prose.ignore | App | Words and phrases Prose check never marks, in every project. Separate them with commas. | src/editor/writingAids.ts:268; src/editor/proseCheck.ts:85-88; src/settings/defs/prose.ts:77 |
| Ignored in this project | prose.projectIgnore | Project | Words and phrases Prose check skips in this project only, such as names and terms of art. Separate them with commas. | src/editor/writingAids.ts:268; src/settings/defs/prose.ts:190-193 |
| Footer items | footer.items | App | Chooses what the strip under each writing pane shows, and in what order. Not the footer printed on each page. | src/components/PaneFooter.tsx:20, 67-68; src/App.tsx:1835 |
| PDF engine | export.pdfEngine | App | Which engine makes PDFs for Export and Print. Classic is the default; Typst works only in the Mac app and sets Hebrew and Arabic right to left. | src/export/pdfEngine.ts:19-24; src/actions/defs/print.ts:17; src/export/PdfEngineControl.tsx:18; src/export/typst/data.ts:26-27, 119 |
| Page footer text | page.footerText | Project | Up to 60 characters printed at the foot of every page, in Page view and in exports. A first page that shows no number shows no footer text either. | src/export/pageLabel.ts:5, 22, 75, 97; src/editor/PageLabels.tsx:30-36; src/export/pdf/index.ts:284; src/export/docx/page.ts:26, 45-60; src/export/typst/data.ts:249 |
| Page number style | page.numberStyle | Project | Whether pages read "3" or "page 3 of 12". Page view and exports follow it. This project only. | src/export/pageLabel.ts:82-83; src/editor/PageLabels.tsx:26-29; src/export/docx/page.ts:31 |
| Body starts at | page.frontMatterEnd | Project | Pages before the section you pick are numbered i, ii, iii and the body restarts at 1. The roman numerals appear in PDF and Word. | src/export/pageLabel.ts:59-62; src/export/docx/page.ts:89-92; Page view does not use it (src/editor/PageLabels.tsx:26) |
| Citation style | research.citationStyle | Project | Chicago notes and bibliography, or APA 7 author-date with References. Switching moves each in-text citation across the punctuation after it, taking a snapshot first. | src/settings/defs/citationStyle.ts:60-83 (snapshot only when something moves); src/research/apa/switchMove.ts:1-3, 17 (. , ; :); src/research/citationStyle.ts:26 |
| Note placement | page.notes | Project | Footnotes sit at the foot of each page. Endnotes are gathered under a "Notes" heading after the text instead. | src/export/document/notes.ts:102; src/export/pdf/index.ts:45-55; src/export/docx/index.ts:106, 144; src/editor/FootnoteArea.tsx:20-21 |
| Note numbering | page.noteNumbering | Project | Whether note numbers run through the whole document or start again at 1 in each section. This project only. | src/export/document/notes.ts:71; src/settings/defs/notes.ts:48-49 |
| Paragraph look | page.paragraphLook | Project | Sets body paragraphs apart by a half-inch first-line indent or by a gap after each, on screen and in exports. "As today" keeps the project's own indent setting. | src/Writer.tsx:1144-1147; src/export/document/blocks.ts:85-88; src/settings/defs/paragraphLook.ts:5 |
| Hyphenate words | page.hyphenate | Project | Lets long words break at line ends with a hyphen, on screen, in Word and in Typst PDFs. Classic PDFs are never hyphenated. | src/Writer.tsx:1442; src/editor/editor.css:564; src/export/docx/page.ts:74-75; src-tauri/src/typst/template.typ:102; nothing in src/export/pdf |
| On-screen typeface | page.screenTypeface | Project | The typeface you see while writing; exports keep theirs. "As before" shows Times New Roman or Courier New if the Document typeface is one of them, else the interface font. | src/Writer.tsx:269; src/editor/documentFont.ts:13-21 |
| Document typeface | page.exportTypeface | Project | The typeface used in Word and PDF exports. Changing it does not change the typeface you see on screen. | src/settings/defs/documentLook.ts:86-93 |
| Typeface source | page.copyScreenTypeface | Project | Makes the exported typeface match the one you see on screen. Sans on screen is the interface font, but exports as Arial in Word and Noto Sans in PDF. | src/settings/defs/documentLook.ts:12-16, 113-123 (button "Copy from on screen"); src/editor/documentFont.ts:37 |
| Line length | pageLayout.lineLength | Project | How many characters wide the text column is in continuous view. It has no effect in Page view. "As today" fills the page width. | src/Writer.tsx:1136-1142; src/editor/editor.css:526-529 |
| Table of contents | page.toc | Project | Adds a contents list of your sections to Read, and a contents page built from your top two heading levels to the PDF and the Word file. | src/app/ReadView.tsx:158-163 (section titles); src/export/document/toc.ts:9-12; src/export/docx/index.ts:136; src/export/pdf/index.ts:110; src/export/typst/data.ts:210; src/export/docx/index.ts:173 |

### Storage
| Setting (as shown) | id | Reach | Explanation | Checked |
|---|---|---|---|---|
| Automatic backups | backup.folder | App | The folder for dated copies of your projects; without one, none are made. An open project is copied when it has none from the last day, when its tab closes, and on quit. | src/app/overlays/BackupTimer.tsx:76, 89, 148, 164; src/App.tsx:765-768; src-tauri/src/backup.rs:245 |
| Keep backups | backup.keep | App | How many backups to keep for each project. When a new one is made, the oldest beyond this number is removed. | src-tauri/src/backup.rs:288 |
| Keep in Recently deleted for | trash.days | App | How long a deleted project waits in Recently deleted before it goes to the Mac's Trash. "Never" keeps it there until you remove it. | src/app/overlays/TrashSweep.tsx:21-29; src-tauri/src/trash.rs:263-269 |

### New in 0.7.0 (settings a card of this plan creates; nothing to check in the code yet)
| Setting (as shown) | id | Reach | Explanation | Made by |
|---|---|---|---|---|
| Section headings (Writing > Reading, and Read's own row) | read.sectionHeadings | App | Shows each section's title above its text in Read. Turning it off changes Read only, not what you export. | PLAN-RD.md, RD-1 |
| Section headings (Writing > This document, and the Export menu) | export.sectionHeadings | Project | Puts each section's title above its text in every export of this project. Turn it off when the paper should read as one continuous piece. | PLAN-RD.md, RD-1 |
| Scroll through sections | writing.scrollThroughSections | Project | Shows every manuscript section one after another in one scroll, each still edited on its own. Fragments and sources stay out, and it pauses while two writing panes are open. | PLAN-SC.md, SC-4 (its default SD2) |

## No explanation needed
| Setting (as shown) | id | Why none |
|---|---|---|
| Bottom rows hidden | sidebar.hidden | No row of its own (the definition draws nothing). The "Bottom rows" block (src/settings/SettingsPage.tsx:219-250) draws three checkboxes, "Show Read manuscript", "Show Comments" and "Show Snapshots & history", whose names say it. |
| Focus mode | writing.focusMode | No row of its own (NOT_ROWS, src/settings/SettingsPage.tsx:44); it is a toolbar state. |
| Prose check | writing.proseCheck | No row of its own (NOT_ROWS, src/settings/SettingsPage.tsx:45); it is a toolbar state. |
| Split view ratio | page.splitRatio | No row of its own (NOT_ROWS, src/settings/SettingsPage.tsx:42). |
| Side ruler | page.ruler.side | No row of its own (NOT_ROWS, src/settings/SettingsPage.tsx:41). |
| Top ruler | page.ruler.top | No row of its own (NOT_ROWS, src/settings/SettingsPage.tsx:40). |
| Research panel width | page.asideWidth | No row of its own (NOT_ROWS, src/settings/SettingsPage.tsx:43). |
| Hidden toolbar groups | toolbar.hidden | No row of its own; set from Customise toolbar. |
| Writing goals | goals.main | No row of its own; the Goals tab draws its own rows (see Unsure). |
| Reading display | reader.main | No row of its own; font, size, spacing and Page view for Read and Bibliography are set inside Read. |
| Page layout | page.layout | No row of its own; paper, margins and zoom are set in Page setup. |
| Document settings | page.documentSettings | No row of its own; a container for the export settings above. |
| Appearance (System, Light, Dark) | appearance.main (theme) | Choices say it all; when a look fixes it, a status line under it already explains (src/settings/GeneralSettings.tsx:36-39). |
| Dock icon | appIcon | Name says it all; the choices are colours. |
| Interface text size | text.scale | Name and choices (Smaller to Largest) say it all. |
| Interface density | appearance.density | Choices (Compact, Regular, Roomy) say it all. |
| Interface font | general.interfaceFont | Drawn by its own block (src/settings/AppearanceSettings.tsx:53-56); name says it all. |
| Look file | look.file | Only Save and Load buttons; their names say it. |
| Caret colour | caret.colour | Name says it all. |
| Blinking caret | caret.blink | Name says it all. |
| Selection colour | selection.colour | Name says it all. |
| Hide the toolbar | focus.hideToolbar | Sits under Focus mode; name says it all. |
| Hide the sidebar | focus.hideSidebar | Same. |
| Rules | prose.rules | Each checkbox is labelled with the rule it switches. |
| Long sentence threshold | prose.longSentence | The control shows "words", so the unit is clear. |
| Template file | template.file | Only Save and Load buttons; their names say it. |
| Customise toolbar | toolbar.order | The list explains itself (drag to reorder, untick to hide). |

## Unsure
| Setting | id | What is open |
|---|---|---|
| Goal scope | goals.main (scope) | A first-time writer may not know what counts. Possible text: "Whether the word goals count only the Manuscript, or the Manuscript and Fragments together." (src/goals.ts:15). The row is drawn by the Goals block (src/settings/SettingsPage.tsx:273-285), not by a definition: the owner decides whether tips reach those rows. |
| Goal day | goals.main (dayMode) | Possible text: "When the daily count starts again: at midnight where you are, or at midnight UTC." (src/goals.ts:19). Same open question as Goal scope (src/settings/SettingsPage.tsx:286-298). |
