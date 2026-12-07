> This sheet is history. The current sheet for the final polish round is `docs/agent-work/2026-12-05-final-polish/HANDTEST.md`.

# Personal Word hand-test sheet (wave 1 to 4)

**Build:** `src-tauri/target/release/bundle/macos/Personal Word.app`, a fresh build from a plain `npm run tauri build`. It was NOT built with the special `dock-quit-save` option, so the few Dock-quit and log-out lines are marked to skip.

**Why this sheet exists:** everything below has only been checked in a web browser, in unit tests and in Rust tests. Nothing has been run in the real Mac app. Your report is the truth: if a line fails, tell me what you saw, and I will treat that as the answer over any passing check. Status stays CLAIMED until you confirm.

**Be safe -- back up first:** this is the first time the Mac app runs four waves of changes to how projects are saved, and a project that gets merged table cells can no longer be saved by your old build. So BEFORE you open the new build for the first time, back up your projects folder:
- Find the folder: open your old build (below), Settings, General section, "Storage location" -- "Show path". A notice shows the folder's path (it does not open Finder). In the new build the same button is under Settings > Storage.
- Quit the app, then copy that whole folder somewhere else (another drive or folder of your own), or check that Time Machine has a recent backup of it.
- Your old build (the one you used until now, built 2026-11-23) is kept at `node_modules/.cache/personal-word-beta/previous-app/Personal Word 2026-11-23.app`. That cache folder is not a safe place to keep it (a clean reinstall of the packages, `npm ci`, deletes it): copy it somewhere of your own if you want to keep it.

Then make a NEW test project (a few sections of throwaway text) and use only test projects for every line that deletes, trashes, replaces, restores, merges or imports. Do not use real writing for those lines.

**How to read a line:** where to click, what to do, what you should see. Tick the box if it matches. If not, leave it empty and note what happened. Lines marked "(inferred)" were written from the feature, not from a task note. Lines marked "skip with this build" need a special build.

## Most important ten (risk to saved writing first)

1. Line 1 -- Quit keeps your last words (Cmd+Q and menu Quit)
2. Line 122 -- Edit made as you switch projects is saved
3. Line 123 -- Duplicate/import no longer overwrites a section
4. Line 94 -- A web lookup no longer lands in another project
5. Line 2 -- Cmd+W keeps your last words
6. Line 83 -- Cmd+Z on page setup changes, and the value sticks
7. Line 46 -- Move to Trash shows Undo and brings the project back
8. Line 50 -- Delete now reaches the Mac's Trash (test project only)
9. Line 85 -- Backup on quit writes a dated folder
10. Line 3 -- Launch has no jump or doubled startup


## Start and windows

- [ ] 1. **Quit keeps your last words.** Open a test project and a section, type a new word, then press Cmd+Q at once. Open the app and the same section again. You should see the word. Repeat once, choosing Personal Word > Quit Personal Word with the mouse.
- [ ] 2. **Close window keeps your last words.** Type a word in a test project, press Cmd+W (or Window > Close Window), reopen. You should see the word.
- [ ] 3. **Launch shows the window cleanly.** Quit and reopen the app. The window should appear at its last size and place with no visible resize or jump, and must NOT show a doubled startup (two start-ups one after another). After launch it should be in front and take typing at once.
- [ ] 4. **Window size and place are remembered.** Drag the window to the bottom-left, resize it, wait half a second, press Cmd+Q, reopen: same size and place. Do this three times in a row: the height must not grow by about a title bar (28 points) each time.
- [ ] 5. **Second screen and full screen.** Put the window on a second monitor, quit, unplug that monitor, reopen: it opens on the screen you still have. Also: go full screen, quit, reopen: it comes back at its earlier windowed size, not full screen.
- [ ] 6. **First launch size (only if you can test it).** With no saved window place, the window should appear at the default size. Skip this if you cannot clear the saved place without touching real data.
- [ ] 7. **Window still appears if the page is slow (optional, skip if unsure).** On a COPY of the app only, break the page; the window should still appear by itself after about a second and a half. Skip unless you are comfortable making a copy.
- [ ] 8. **Nothing moves by default.** With no setting touched in this build, the toolbar groups, sidebar rows, colours, fonts, spacing, page shape and exports should look the same as in your installed build. New controls only appear beside the old ones. One exception: this work was measured against commit 90a0955 ("Projects outline: no document icon, pin in the icon slot, no gap under pins", 2026-11-25). Your installed build was made on 2026-11-23 from the commit before it (2814f80), possibly with those changes already in it but not yet committed. So if your installed build still shows a document icon on project rows, the pin mark somewhere else, or a gap under the pinned band, the new build changing those three is expected, not a default that moved.
- [ ] 9. **Start where you stopped (inferred).** Settings > General: turn on the choice to start where you stopped (restore open tabs). Quit and reopen: the last project and section open. With it off, the app opens on the Projects page.

## Settings

- [ ] 10. **Tabs, search, scope.** Open Settings (Cmd+comma). You should see tabs across the top (General, Appearance, Writing, Page, Sidebar, Shortcuts, Goals, Storage) and a search box. Each setting says whether it applies to every project or only this one, and has a reset for that one setting plus a reset for all.
- [ ] 11. **Save and load a setup.** In Settings, save your setup to a file, change something, then load the file back: the change is undone. (A second Mac is the real test; skip that part if you have only one.)
- [ ] 12. **New projects start from chosen defaults (inferred).** Pick starting defaults for new projects in Settings, then make a NEW test project: it starts with them.
- [ ] 13. **Settings opens from the Projects page.** On the Projects page press Cmd+comma, and again inside a project. Settings opens both times.
- [ ] 14. **Dimmed text opacity slider.** Settings > Writing > Dimmed text opacity. It should be a flat 1 px line with a square accent thumb on it, no fill. Check the arrow keys, Home and End. Check in light and dark.
- [ ] 15. **Slider focus ring by keyboard.** Reach that slider with Tab (not a click). A whole ring should show around the strip. Say whether WebKit shows it.
- [ ] 16. **Blinking caret row.** Settings > Writing > Caret: turn the blink off, click in your text. If the caret still blinks, tell me and I will remove the row (the Mac's web view probably ignores it).
- [ ] 17. **Colour rows show the colour in use (inferred).** In the caret and selection colour rows, before you choose a colour, the swatch should show the colour actually in use, not black.
- [ ] 18. **Footer items drag and refocus.** Settings > Writing > Footer items: drag a row by its label text (not only the grip). The cursor should look like a grab hand and the footer order should change. Tick and untick a box: focus should stay on it.
- [ ] 19. **Footer of your choice (inferred).** Turn footer items on one at a time. The pane footer shows them in the order you set, and the setting survives quit and reopen.
- [ ] 20. **Typeface: screen and export are separate.** Settings > Page: On screen starts at "As before" and Exported document shows Times New Roman (or the project's face). Pick an installed font under On screen: the editor changes, the export does not. Pick another under Exported document: the editor does not change, and the notice says what Word and PDF will do. "Copy from on screen" makes the exported face match.
- [ ] 21. **Screenplay keeps its look.** In a Screenplay project change only the exported typeface to Times New Roman: the editor stays Courier, the styles dropdown stays, and Tab still cycles scene styles.
- [ ] 22. **Export settings shortcut.** In a project, Export menu > Export settings...: Settings opens scrolled to Export document with its first control focused.
- [ ] 23. **Learn Spelling.** Right-click a misspelt word. Does the Mac's own menu offer Learn Spelling? This is the Mac's spelling menu, not app code: just report what you see.

## Actions, keys and menu bar

- [ ] 24. **Bold and friends fire once.** In a section press Cmd+B once: bold turns on (not on then off). Same for Cmd+I and Shift+Cmd+S (strikethrough). Option+Cmd+S opens the Take snapshot box once.
- [ ] 25. **Every menu stays complete.** Open each menu in the menu bar. Each stays attached. Window has Minimize, Zoom, Close Window, Enter Full Screen. Personal Word has Services, Hide, Hide Others, Show All. The menus list actions under File, Edit, View, Insert, Format, Go, Window and Help.
- [ ] 26. **Help search.** Help has a search field. Type "Bold": it finds Format > Bold.
- [ ] 27. **Rebind a key.** Settings > Shortcuts: give Bold another key. Format > Bold shows the new key at once. Every action's key can be changed.
- [ ] 28. **Odd keys keep the menu intact.** Give any command Shift+Cmd+/ (or Shift+Cmd+=). Every menu stays complete, and Quit still saves your last word (repeat line 1).
- [ ] 29. **Page break key.** Insert > the item reads "Insert page break" with a shift-return mark. Press Shift+Return in the editor: one page break. Press it in a Settings text box: nothing is inserted.
- [ ] 30. **Menu Undo versus Cmd+Z.** Delete a test section, then use Edit > Undo from the menu, then Cmd+Z. Tell me which one brings the section back.
- [ ] 31. **Print.** In a project choose Print...: a PDF opens in Preview. Check disabled items with no project open, and that rebound keys show beside their menu items.
- [ ] 32. **Command palette.** Open the palette (Shift+Cmd+P). Every action is listed with its key, also on the Projects page.
- [ ] 33. **Toolbar can be customised (inferred).** Reorder toolbar groups, hide one, and try switching the toolbar off for the small bar that appears on a selection.
- [ ] 34. **Find keys reach the app.** In a section press Cmd+F, Cmd+G, Shift+Cmd+G, Option+Cmd+F. The find bar opens or steps. If the Mac swallows a key, rebind it in Settings > Shortcuts.
- [ ] 35. **Edit menu find items.** The Edit menu lists Find, Find next, Find previous, Find and replace (and Replace in project). Cmd+G is not also given to another action.
- [ ] 36. **Find bar icons grow (inferred).** Hover and Tab onto the find bar's icons: they grow 25 percent (not under Reduce Motion).
- [ ] 37. **Zoom keys: one step per press.** With the cursor in text, press Cmd+= once (zoom goes up one step, the Editor zoom box shows 125 %), then Cmd+- twice (100 %, then 75 %). Menu and editor must not both fire.
- [ ] 38. **Zoom keys from other places.** Press Cmd+= with focus in the find bar, and with focus in the sidebar. View menu shows Zoom in Cmd+= and Zoom out Cmd+-. On the Projects page both are dimmed.

## Looks

- [ ] 39. **Four looks.** Settings > Appearance > Look: try Paper, Sepia, Night and High contrast beside the default. Each changes the page and the interface and stays readable.
- [ ] 40. **Title bar follows the look.** Pick Paper: the title bar goes light and stays light even when the Mac is set to dark. Pick Night with Theme Dark: dark title bar; Theme Light: light; Theme System: follows the Mac. Back on Default the Theme row works again.
- [ ] 41. **Dark page in a light app.** Set a dark page colour while the Mac is light. Page text stays readable (light text on the dark sheet). Check in Read and Bibliography page views too.
- [ ] 42. **Accent colour.** Settings > Appearance: the native colour panel opens from both the header menu and Settings. Choosing "System" accent follows the Mac's accent colour.
- [ ] 43. **Page and desk colour, text size, row density (inferred).** Change each in Settings > Appearance. The page, desk, interface text and row spacing change; nothing overlaps.
- [ ] 44. **Caret, selection and current line (inferred).** Settings > Writing: change the caret colour, the selection colour and the current-line highlight. Each shows in the editor.
- [ ] 45. **Save a look, template, key set.** Each pair of buttons opens the Mac's Save dialog, then a file chooser to load. (a) Look: Settings > Appearance, "Look file" row: "Save this look..." saves a .pwlook file and a note says "Saved the <name> look."; pick another look, then "Load a look..." and choose that file: a note says "Loaded the <name> look and switched to it.", and the page and interface change back. (b) Template: Settings > Writing, "Template file" row: pick one in "Template to save", "Save template..." saves a .pwtemplate file; "Load a template..." with that file says "Loaded the <name> template." (c) Key set: Settings > Shortcuts, "Save key set..." saves "Personal Word Key Set.pwkeys"; change one key, then "Load key set..." with that file: a note says "Loaded n shortcuts." and the key is back. (The whole setup, .pwsetup, is line 11: Settings > General, "Save my setup..." and "Load a setup...".)

## Projects page and Trash

- [ ] 46. **Delete shows Undo.** Make a throwaway project and move it to the Trash from the Projects page. A "Moved to Trash" notice with Undo appears. Undo brings it back with all sections and History.
- [ ] 47. **Trash with unsaved typing.** Open a test project, type a sentence and at once click Projects, right-click that test project, Move to Trash. The tab disappears. Click Undo in the notice, reopen the project: the sentence is there.
- [ ] 48. **Trash window.** Show Trash (menu, palette or the Trash row). ONE Trash window opens, with title, date, words. Restore returns the whole project with its history, and the count updates.
- [ ] 49. **No Delete item.** Right-click a project: there is no "Delete", only Move to Trash.
- [ ] 50. **Delete now goes to the Mac's Trash.** In a test project's Trash row choose Delete now. In Finder's Trash look for a folder named "<id>.deleted". Drag it back into the projects folder, renamed without ".deleted", to recover. This has never run for real, so use a test project only.
- [ ] 51. **Trash date and keep time.** The Trash window shows each project's deletion date. Settings > Storage > Trash, "Keep in Trash for": the choices are Never, 7 days, 30 days (the default) and 90 days. A project goes to the Mac's Trash only after that many days, not before. This setting covers every project in the app's Trash, so lower it only if the Trash holds nothing but test projects. Otherwise just check the four choices and skip the wait.
- [ ] 52. **Trash count after startup (skip unless you have the right test project).** This needs a test project that has been in the app's Trash longer than "Keep in Trash for" (at least 7 days, at the shortest choice), and a Trash holding nothing but test projects. Quit and reopen: that project goes to the Mac's Trash, and the "Trash (n)" count on the Projects page is right without opening Trash. (Only the real app can show this.) If you have no such project, skip this line.
- [ ] 53. **Peek.** Select a row and press Space: Peek opens; Space or Escape closes. Square corners, padded text.
- [ ] 54. **Search in every project.** Type a filter, then a letter and Backspace fast: results come back and do not stick on "Searching...". It shows at most 100 results and says so (inferred).
- [ ] 55. **Several rows at once.** Shift-click two test projects. Right-click: Move to folder, Move to Trash (Move to Trash on test projects only). One Undo notice puts them all back. Escape clears. Shift+Space on a folder's chevron does not also open the folder. A long folder menu scrolls with the wheel without closing.
- [ ] 56. **Your own columns (inferred).** Add a column (text, choice, date, tags). Sort, filter, drag column width and order, switch relative or exact dates.
- [ ] 57. **Duplicate project (inferred).** Duplicate a test project: a second copy with the same sections appears.

## Writing

- [ ] 58. **Find and replace in a section.** In a test project press Cmd+F: hits are highlighted. Replace one, replace all. Press Cmd+Z right after Replace all: only the replace is undone, not the typing before it.
- [ ] 59. **Find in project.** Search across the project: results show in the sidebar and scroll inside it without covering the bottom rows. Replace in project (in a test project) changes all sections; one Undo. (Snippets may start mid-word: known.)
- [ ] 60. **Sidebar multi-select.** Shift-click a range, Shift+Cmd-click to remove one, Escape clears, Cmd-click still opens beside. Selected rows turn the accent colour with no fill, in Plain and Color, light and dark.
- [ ] 61. **Move and delete a selection.** In a test project, drag a selected block: it moves together. Right-click: "Move to header" works; "Delete n sections" makes one "Before deleting n sections" snapshot and one Undo notice that brings all back.
- [ ] 62. **Picks with the cursor in the editor.** Cursor in the text, Shift-click two rows, press Escape: picks stay. Then click the open row: picks clear. With only the Manuscript header, Shift-click two rows and right-click one: the normal one-row menu opens and the other row's colour clears.
- [ ] 63. **Card view picks.** In card view open one section, Shift+Cmd-click three empty cards from the top: all three turn accent, none opens Synopsis/Notes, nothing jumps. Tab onto a card: its details still show.
- [ ] 64. **Bottom rows drag and Escape.** Reorder the bottom rows (Read, Comments, History, Settings) by drag; the order sticks for the project.
- [ ] 65. **Alignment, highlighter, text colour.** In a section with a paragraph of several lines, click in the paragraph and use the four alignment icons in the toolbar (Align left, Align center, Align right, Justify; in a narrow window they may be under More formatting). The paragraph moves to the left, the centre, the right, then lines up on both edges (the last line stays left), and the icon for the current alignment shows as pressed. Select a few words and open the palette icon (Text colour and highlight): a swatch under "Text colour" colours the words; a swatch under "Highlight" puts that colour behind them, and clicking the same highlight swatch again takes it off. "Clear text colour" and "Clear highlight" remove each. Check in light and dark that the text stays readable.
- [ ] 66. **Headings list.** Click a row in the toolbar Headings list: it scrolls to and selects that heading, also from More in a narrow window. Look in light and dark.
- [ ] 67. **Margins and paper.** Page setup: four separate margins and six paper sizes. The ruler and page view follow.
- [ ] 68. **Page setup, Page header and Page footer text.** Set page footer text, "page X of Y" and roman numerals for front matter. Page view does not show roman numerals (known); the PDF and Word do.
- [ ] 69. **Endnotes.** Turn on endnotes and per-section note numbering. Notes show with the right numbers in the editor.
- [ ] 70. **Tables (test project only: your old build cannot save merged cells).** Click the Insert table icon in the toolbar. Drag across two cells side by side in one row, then right-click them: the "Table actions" menu opens (Add row below ... Merge cells, Split cell ... Delete table). Choose Merge cells: the two become one wide cell spanning both columns, with no border between them. Right-click it: Split cell gives two cells back. Column width: move the pointer onto the border between two columns: the pointer becomes a left-right resize arrow and a thin accent-coloured line shows on that border; drag it right: that column gets wider. Quit and reopen: the merged cell and the width are kept.
- [ ] 71. **Images.** Click an image: four corner handles resize it. Add a caption. Shift+Left or Right steps the width.
- [ ] 72. **Block quote and headings undo.** Type, apply Block quote or Heading 1/2 by shortcut, then Cmd+Z: each is its own undo step.
- [ ] 73. **Focus mode.** Turn on focus by paragraph, then by sentence; the dim slider changes how dim the rest is.
- [ ] 74. **Prose check.** Options you set are remembered after quit. Views tab: word counts, repeated phrases, sentence-length bars. Click a bar: it selects that sentence in the editor (inferred).
- [ ] 75. **Writing surface.** Line length in continuous view (the ruler's numbers use the interface font), one-click paragraph look and first-line indent, hyphenation.
- [ ] 76. **Split and merge sections.** In a test project, put the cursor in a section and split it there; merge with the next; duplicate a section. Each is one undo step.
- [ ] 77. **Smart quotes off.** Switch smart quotes off in Settings: typing " gives a straight quote.
- [ ] 78. **Read: table of contents (inferred).** Settings > Table of contents on: Read shows a Contents list (paged and continuous), links in text colour, and the links scroll.

## Panes and split

- [ ] 79. **Three panes (WebKit).** Open beside twice. At a wide window (about 1,530 px with the sidebar open, about 1,260 px without it) you get three panes. Each pane needs at least 420 px. Close the middle one: the other two keep their text.
- [ ] 80. **Third pane refused when too narrow.** At a narrow window (about 1,100 px) opening a third pane shows a notice instead. Already-open three-pane splits still open.
- [ ] 81. **Dividers.** Drag both dividers. The thin 1 px line stays in every state (kept by your decision). If a ring shows after you click a divider, say so.
- [ ] 82. **Pane editing.** Type in each pane, switch focus, close panes: the toolbar follows the focused pane and nothing is lost.

## Undo and safety

- [ ] 83. **Page setup undo.** In Page setup toggle Page numbers, Different first page, Position, and type in Page header text. Cmd+Z reverts each (one burst of typing in Page header text is one step). Quit and relaunch: the undone value stays.
- [ ] 84. **Ruler undo.** Drag a ruler margin; Cmd+Z takes it back.
- [ ] 85. **Backup on quit.** Settings > Storage: choose a new empty test folder, keep 10. Type in a project, wait for "Saved", press Cmd+Q. In the folder you see "<project title> (<first 8 characters of id>)" with a dated folder made just now, and a readable text copy.
- [ ] 86. **Backup rules.** Open the app and quit again at once without typing: no new dated folder. Quit within an hour of the last backup with a new edit: no new backup. After an hour with an edit: a new one.
- [ ] 87. **Two projects.** Edit project A, switch to B, edit B, wait for "Saved", Cmd+Q: both get a new dated folder. Close with the red window button after an hour with an edit: a new folder appears.
- [ ] 88. **Missing drive.** Point the backup folder at a USB drive, remove the drive, then quit. The app still closes within about 3 seconds.
- [ ] 89. **Health popover.** Click the "Saved" mark: a health popover opens with plain information.
- [ ] 90. **History slider.** In a test project, in Versions > Recovery history, drag the slider: square 12 px thumb, 1 px line, crisp on Retina. Click on the line: it jumps to the nearest save. The open section does not change while sliding. "Restore this" makes a "Before restoring" snapshot. Light and dark, the rule and ticks are visible enough.
- [ ] 91. **History slider by keyboard and VoiceOver.** Tab onto the slider: a ring shows around the whole strip. Say whether a mouse click draws a ring in WebKit. VoiceOver reads the date and time.
- [ ] 92. **Snapshot before delete (inferred).** Delete a test section: a notice with Undo shows instead of a confirm box.

## Research and citations

- [ ] 93. **Saved web page copy.** In the research panel look up a web page, then "Open saved copy": the copy opens.
- [ ] 94. **Lookup does not follow you.** Start a lookup in project A, switch to project B before it answers. B's sources and notes are unchanged.
- [ ] 95. **Citation check before export.** Export with a missing source detail: a check lists the problem first.
- [ ] 96. **RIS and EndNote import.** Import a real .ris file and a .enw file (from Zotero or EndNote). Sources appear (inferred).
- [ ] 97. **Details from a PDF.** Attach a PDF to a source: its details are read from the PDF's own properties. "Look up DOI": the year fills only from a real publication date (inferred).
- [ ] 98. **Sources from the same folder.** In a Projects-page folder with 3 projects, the "From this folder" tab lists the other two's sources; using one copies it in. Damage check (optional, test projects only): make the copy with the app's own Duplicate project (right-click a test project on the Projects page), not in Finder; the app lists only folders named by a project's id, so a Finder copy never shows up. The copy lands in the same Projects-page folder. Quit the app. In Finder open the projects folder (Settings > Storage, "Show path" tells you where it is); in list view sort by Date Created: the copy's folder is the newest one. Damage the project.sqlite3 inside that folder only. Reopen the app: the tab still lists the other two and shows "Could not read: <title or id>" once.

## Exports (open the .docx in Word, the PDF in Preview)

- [ ] 99. **Footer in Word.** Export .docx with "page 3 of 12". Open it in real Word and check the footer. Press F9 if it is blank (Word needs to update fields).
- [ ] 100. **Front matter numbers.** With front matter set: roman numbers (i, ii) in the front section and "page X of Y" in the body. Footer text sits bottom-left, number bottom-right (inferred).
- [ ] 101. **Contents.** Export a project with 3+ sections and a level 2 heading, Table of contents on. In the PDF the contents numbers match the pages. In the .docx, answer Yes to updating fields: the numbers fill in.
- [ ] 102. **Justified text.** Justified text keeps its shape in both Word and PDF.
- [ ] 103. **Endnotes in Word.** Open the exported .docx: endnotes show with the right numbering (per section if chosen).
- [ ] 104. **Block quotes and lists (real PDF and Word).** A block quote sits 0.5 in in from the left, no quote marks added, single-spaced even in a double-spaced document, a blank line above and below (try 14 pt). A two-paragraph quote: first flush, second with a half-inch first-line indent. A centred title line stays centred. PDF list items have no extra first-line indent. A list inside a quote is indented with it.
- [ ] 105. **Space between paragraphs look.** Under that look the gap is one line at the body size; body text elsewhere is unchanged.
- [ ] 106. **Long footnote.** Export a PDF with a 900-word footnote: every word once, in order, no "too long" error. May be slow on a busy Mac.
- [ ] 107. **Fonts.** Choose an installed font as the export typeface. The Export panel says what Word names and whether the PDF embeds it. Export both and open both. Try Futura: it is a collection file, so it must fall back, and the reason shows before export.
- [ ] 108. **Margins in exports.** Four margins and paper size carry into the PDF and .docx (inferred).
- [ ] 109. **Import a Word file (inferred).** Import a real .docx with colours, highlights, merged cells, a caption, content controls and a table of contents: words kept. (Body-level content controls and a contents page may be lost: known.)

## Mac: Dock, links, updates

- [ ] 110. **Open Recent.** Open three different projects. File > Open Recent lists them, newest first. Click the oldest: it opens and moves to the top. Rename a project: the menu shows the new title next time.
- [ ] 111. **Recent and the Trash.** Trash a listed test project, go to another project and back to Projects (or click its row): a notice says it is no longer in your list, nothing opens, and the row goes. Open nine projects: only the last eight are listed.
- [ ] 112. **Clear Menu.** Clear Menu empties the list ('No Recent Projects') and leaves every project. With nothing recent it is dimmed. A project titled "Tom & Jerry" shows one "&".
- [ ] 113. **Dock icon menu.** Right-click the Dock icon after opening two projects: they are listed, newest first. Click one: the window comes forward (even if minimised) and the project opens. If the list is missing, tell me. Clear Menu also empties the Dock list (check after a moment).
- [ ] 114. **Dock icon colour.** Settings > Appearance > App icon: choose Dark, Cream, Blue, Green: the Dock icon changes within a second. Quit and reopen: the tint comes back. Choose Default: the normal icon returns at once. (It may look slightly larger or squarer.)
- [ ] 115. **Links open at the section (built app only).** Quit the app, paste a copied section link (Copy link on a project or section) into Safari: the app opens at that section.
- [ ] 116. **Link with unsaved typing.** With another project open and unsaved typing, open a link to a different section: the typing is saved (reopen to check) and the linked section shows.
- [ ] 117. **Bad links.** A link to a trashed project: a notice, nothing recreated. A garbage link such as personalword://open?project=nope: nothing happens. A link while a dialog is open: a notice, the dialog stays.
- [ ] 118. **Check for updates.** The "Check for updates" button works, with a "what changed" disclosure. A what's-new note shows once per version (inferred).
- [ ] 119. **Dock Quit saves (needs a build with --features dock-quit-save: skip with this build).** Type words in a test project, right-click the Dock icon, Quit. The app closes within a second or two (about 8 seconds means trouble). Reopen: words and the portable copy are current.
- [ ] 120. **Log out saves (needs a build with --features dock-quit-save: skip with this build).** Type, Log Out from the Apple menu: no "interrupted log out" dialog; after login text and portable copy are current. Same with Restart and Shut Down. It never waits more than about 8 seconds.
- [ ] 121. **Unwritable portable folder (needs a build with --features dock-quit-save: skip with this build).** Make the portable folder unwritable, type, Quit from the Dock: the app stays open and shows the Retry error. Menu Quit and Cmd+Q still work as before.

## Things fixed since your installed build

- [ ] 122. **Edit lost on switch.** Type in project A, switch to B at once, type in B, quit and relaunch: A's last edit is saved with no "Recovered pending edits" notice. If a project you left keeps failing to save, switching, closing, deleting and quit wait until it saves (the edit stays in the journal).
- [ ] 123. **Duplicate or import overwrote a section.** Duplicate a project, open the same section in both tabs, edit one, switch tabs and type: each keeps its own text (also in split view and with a late image insert). The installed build can overwrite writing when an exported project is imported while the original exists. This build should not.
- [ ] 124. **Web lookup landed in another project.** (Same as the lookup line above.) If it ever happened to you: open the project, Versions, "Recovery history", pick the state just before the lookup, "Restore this version".
- [ ] 125. **Cmd+Z after Replace all.** Pressing Cmd+Z right after Replace all undoes only the replace (see the Find line).

## Added at the gate review

- [ ] 126. **Copy, paste, select all, cut.** In a test project's section, Cmd+A selects all the text, Cmd+C copies, Cmd+X cuts and Cmd+V pastes it back. Do the same in the Projects page search box. The app's own menu bar replaces the Mac's default one, so these four come from the Edit menu (Cut, Copy, Paste, Select All); if any key does nothing, tell me which, and where.
- [ ] 127. **Sans labels in the typeface lists.** Settings > Page: open the "Exported document" typeface list: Sans reads "Sans (Arial in Word, Noto Sans in PDF)". Open the "On screen" list: Sans reads "Sans (the interface font)".

## Not hand tests: the last three "Definition of done" lines

Nothing to click for these. They are here so the sheet covers every line of the plan. What the gate checked is in `VALIDATION.md` (same folder) and the task notes named below; status CLAIMED.

128. **Small defects** (plan: each MY44 item has a test that failed before and passes after). Partly met, from notes MY44a to MY44g (VALIDATION.md has no row for it). Fixed, each with a test that failed first: a PDF's size shown only in KB (83), the side ruler cut off at 150 percent in page view (65), a pane left open after its PDF is removed (82), a restore overwritten by a save already under way (80). Not changed: "Cite here" focus going to the Page field (43, kept as an earlier written decision); the floating sidebar's top after the tabs toggle (44, judged already gone, no test); a citation placed after a block quote (74, not reproduced); comments on identical passages (75, already handled by the code). If you ever see 44, 74 or 75 happen, tell me.
129. **Tidy code** (plan: App.tsx and Writer.tsx each smaller than at the start, no new packages, layout budget not raised). NOT met in full. `src/Writer.tsx` shrank (1,665 lines, was 2,385). `src/App.tsx` did NOT shrink: 3,766 lines, was 3,492. Your answer (53): commit now, and moving code out of App.tsx is a separate task after this hand test. Met: `src/settings/SettingsNav.tsx` and `src/editor/shortcuts.ts` are gone; `package.json` has no new packages; `Cargo.toml` has only new feature switches, no new crate. Not met as written: the layout budget went up once (`drag-reorder.css` 1 to 2, your answer 44) and `history.css` entered at 2 instead of 0 (your answer 40). Not re-checked at the gate: whether every duplicated paper-size list is gone (at least one separate list of paper names remains in `src/settings/defs/defaults.ts`).
130. **Checks** (plan: tsc clean; unit, Rust and the full browser suite pass; Opus reviews with light and dark screenshots; app rebuilt and not launched; this sheet). From VALIDATION.md: tsc clean; 2,630 unit tests passed; 152 Rust tests passed (2 ignored). The full browser suite at three workers had 1,157 passed and 2 failed (a menu-scroll test and a table test); both were timing problems in the tests, not the app, fixed in the tests only, and then passed on repeat runs. Screenshots: the README gallery was looked at by Opus at this gate; the four built-in looks, custom columns, search and peek, and the selection bar were looked at only in their own task reviews. The app was rebuilt on 2026-12-03 and not launched. Nothing here was run in the Mac app: that is what this sheet is for.

## Source files used

- docs/agent-work/2026-12-01-make-it-yours/PLAN.md (Definition of done)
- docs/agent-work/2026-12-01-make-it-yours/WAVE2-OPEN-ITEMS.md (section 1)
- node_modules/.cache/personal-word-beta/T414-handtest-lines.md
- HANDOFF.md (0. STATE lines, PROGRESS lines, Bugs / user test results)
- docs/agent-work/2026-12-01-make-it-yours/notes/: MY08b, MY16, MY16b, MY17, MY19, MY20, MY25, MY26, MY27, MY30, MY30b, MY32, MY32c, MY38, MY42, MY42b, MY45b, MY45w, MY46, MY47, MY48c, MY49b, MY51, MY54, MY54b, MY55, MY55b, MY56, MY58, MY59, MY60, MY60f-a, MY60f-b, MY60f-b2, MY60f-c, MY60f-c2, MY60g, MY65, MY68, MY76 (MY21e, MY21f, MY48, MY49, MY50, MY52, MY53 only through WAVE2-OPEN-ITEMS.md)
