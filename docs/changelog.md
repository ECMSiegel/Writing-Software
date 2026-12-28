# Writing Software changelog

Dated history, newest first, built from `git log --date=short` and [app history](app-history.md). [app-history.md](app-history.md) already gives a fuller narrative for 2026-10-14 to 2026-10-18 (including what each pass did and did not verify), so this file links to it rather than repeating it. Fixed issues are listed with dates in [limitations](limitations.md). Verification details are in the [validation record](validation.md).

## 0.8.0

Released on 27 December 2026 for Apple silicon Macs. Checked in browsers and by automated tests, and most of it not yet confirmed line by line in real use. The [user guide](user-guide.md) describes each change.

### Highlights

- **Document setup**, a panel for paper, text, header and footer, page numbers and the writing view.
- **Comments are cards beside the page**, shown when you turn comment view on.
- **A Contents page** with page numbers, first in the sidebar.
- **One Undo** for typing and changes to the project, in the order you made them.
- **The page and the exports use the same typeface**, and Typst is the default PDF engine on the Mac.
- **A complete project file** (`.pwproject`) holds your versions, pictures and PDFs, and can be brought back.
- **Backups are on from the first launch** of the Mac app.
- **A version that runs in a web browser** can be built from the source. It is not published.

### Everything in 0.8.0

**Older versions.** 0.7.0 refuses to open a project that holds raised or lowered text and changes nothing in it. If that text exists only in an unsaved recovery journal, 0.7.0 offers **Discard and open**, which loses those last edits. See [Limitations](limitations.md).

Writing and layout
- Document setup (top bar, File menu or command palette) is for the whole manuscript; **Make them match** clears sections' own looks after keeping a copy in History.
- A new Blank project and an imported file with no look of its own are a book page with Scroll through sections on.
- A Sans document is Arial on the page and in exports; the interface font changes only menus. Headings take Bold, Italic and Underline.
- In Page view, double-click the top or bottom margin to write the page header or footer.
- The Page view and Page setup buttons left the toolbar, and the page rows left Settings: paper, text, header and footer, page numbers and the writing view are in Document setup; citation and note choices are in Research > Citations and notes.
- Raised text and Lowered text are new, in the Format menu of the Mac app and in the command palette. A footnote number at the end of a page stays with its note. History versions keep the document's type and raised and lowered words.
- A section you visited opens on the line and cursor you left. Panels and the sidebar give way only when the window cannot hold them, and come back by themselves.
- Contents page, and a Contents tick in the Export popover; a heading that is only a note number or a citation is in no contents.
- A template keeps the APA citation style when you save it or load it from a file.

Comments, fragments and Undo
- Comment view (the sidebar's Comments row, Option+Cmd+Shift+M or, in the Mac app, the View menu): cards beside the page, a rail, **Mark as done**, **Show resolved**. A comment stays with the words that remain and can be cut and pasted with them. Tasks are now ordinary comments. The Comments page is gone, and a comment whose words are lost shows the words it was on and offers **Attach to selection**. A long comment or research rail scrolls instead of squeezing its dashes.
- **Move to Fragments** (Shift+Cmd+M) replaces the scissor; comments inside the passage go with it.
- Undo and Redo cover typing and project changes, including Research, this project's settings and restored versions. Cmd+Y (Ctrl+Y) redoes too; on the Mac a key you gave away before stays yours.
- Right-click selected words for formatting, comment and clipboard actions; **Paste without formatting** is Shift+Cmd+V.
- **Go to Fragments** is a new command, in the Go menu and the command palette.
- A key you saved earlier wins over a new default key (Comment view, Paste without formatting, and Print in the browser version).

Read, export and files
- Read is gone from the interface.
- Export is a shorter popover with a PDF preview.

**Exported files print what the page shows.** Section names no longer print in Word, PDF, Markdown or plain text, or in their contents. The project's name prints only for the Screenplay, Essay and Story templates. Headings 1, 2 and 3 are 20, 16 and 14 points and regular, with 9 points above; Chicago and APA papers keep theirs bold at the text's size. The Classic PDF uses typefaces with the widths of Times New Roman, Arial and Courier New, so lines and pages can end elsewhere than before. Its contents now lists the Bibliography. Header words always stand at the top of the page. Raised and lowered text is kept. In a Chicago bibliography a leading A, An or The no longer decides an entry's place. In Word files, list items are indented by their level, as in the PDF (before, they all stood at the margin), and a second paragraph in an item gets no number of its own. Hidden control characters no longer spoil a Word file. The Classic PDF keeps the blanks at the start of a line, and makes a blank page from two page breaks. Signs you type keep their meaning in Markdown.

- Paste from Word, Google Docs and web pages keeps footnotes and lists; pictures and screenshots can be pasted; Word comments are imported.
- The complete project file replaces the old `.json` export, and **Recover from a project.json file…** brings it back.
- In the Mac app, backups go to Documents > Writing Software Backups until you change or turn them off. A damaged recovery journal is set aside with both copies kept.
- Restoring a backup from Settings opens the restored project, and a backup or restore that fails says why. Only a backup made while quitting can fail without a word: the app quits all the same.
- Undo on a project moved to Recently deleted goes away once that project has been restored or erased there, and says why when it cannot be done; a Replace in project that is refused says why in its own window.

Settings, sidebar and Research
- Settings is a larger window with groups that fold, two columns, a search that understands everyday words, and one **Reset everything** with Undo. Goals has no "Goal day" choice; a project already set to UTC keeps counting by UTC.
- Sidebar rows can be hidden per project; Contents is first. Customise toolbar has Insert and Lists menus.
- Research folds its lists, comes back where you left it, holds the citation style and note options, and its PDF viewer has a brightness button.

Also mended from 0.7.0
- A count of one reads right (“1 word”), Enter in the citation check no longer exports when there is nothing to go to, and a damaged recovery journal is described in plain words under Needs attention.
- With the floating sidebar on in dark mode the desk behind the page is one colour, a PDF that cannot be read shows its message on the desk, and the prompt in the PDF search box is no longer cut off.

Small faults found by reading the whole program once more before the release
- Import and paste: lists keep their numbers and their restarts, a field or a picture stands where it was written, a table inside a table no longer stops a web page, names from BibTeX and EndNote keep together, and code has no empty line too many.
- Sources and citations: every author and editor can be a person or an organisation, publication ranges keep both years, the Date box is what prints for videos, interviews and newspapers, a chapter or paper with its own DOI is found again, and two chapters of one book stay two sources. An interview no longer stops an APA paper from exporting.
- The quotation check reads quotations over a page break, and the full stop stands on the right side of a citation in more cases.
- Backup and restore: **Back up now** saves first, a restored backup brings its PDFs into the readable attachments folder, and a project deleted during its backup leaves none.
- Page, PDF and print: **Insert page break** no longer cuts a table in two, Print says when it fails, and a font whose licence forbids putting it into files is recognised.
- Settings: a typed goal or deadline is saved on Enter or on leaving its box, a refused one is told beside the box, and a choice that cannot be stored works until you close the app and says so.
- Pictures: one that is ready late leaves the keyboard and your selection where you went on writing.
- Keys: the keys of a Japanese or Chinese input method reach no dialog or list around the box, Escape takes back a typed number first, and a key you give to a command no longer formats too.
- Scroll through sections: text made shorter beside a second pane no longer moves you off the last line of the manuscript.
- Browser version: a first visit is told what puts its writing at risk, and an open page follows an update by itself.

## 0.7.0

### Highlights

- Scroll through sections: an optional view with every section of the manuscript in one scroll, each still edited on its own. It is off until you turn it on in Settings > Writing > Page or the View menu.
- More room to write in a small window: the sidebar tucks away by itself and comes back when there is space.
- In a wide window the bars and the footer sit in one band over the page.
- Arrow keys move through the lists in the sidebar and on the Projects page, and Tab takes you out of them.
- Most settings explain themselves when you rest on their name.
- The Projects page grows with the window, and search marks the words it found.
- A project with a damaged table opens repaired, and the original is kept as a snapshot.

### Everything in 0.7.0

Notes are in `agent-work/2026-12-13-0.7.0/notes/`. CLAIMED: checked in the browser preview, by unit tests and by cargo; nothing here is confirmed in real use yet. The [user guide](user-guide.md) describes each change under "New in 0.7.0".

- Scroll through sections (per project, off by default; Settings > Writing > Page, the View menu or the command palette): every manuscript section one after another, empty ones included. The saved text, the sidebar and the exports stay as they were.
- In that view arrow keys carry the cursor from one section to the next, each section keeps its own Undo, and the title, the sidebar and the footer follow the section you are reading. It works beside a PDF, and it pauses while two writing panes are open. It uses a little more memory (see the limitations).
- The sidebar tucks away when the page would be drawn below about 85% of its size; a Research or Fragments panel narrows, but not under 260 px. The zoom control reads "Fit 78%" (for example) when the page is drawn smaller than your zoom.
- In a wide window the top bar, the formatting bar, Find and the footer sit in one band centred over the page.
- Split view: the active pane's title is bold, and two titles that start the same each show the word that tells them apart.
- Resting on a name that is cut short shows the whole name.
- An Undo notice holds still while the mouse button is down, so one click always lands.
- Keyboard: each sidebar section, each rail, the bottom rows, the Projects rows, their header row and the formatting bar are one Tab stop each, with arrow keys inside. Column widths on the Projects page can be changed by keyboard. Escape on a row's menu goes back to that row.
- Menus draw no ring: the row the keyboard is on is bold, and a chosen row has a tick.
- Each paragraph and heading reads in the direction of its own first letter (Hebrew and Arabic from the right). This is the editor only; exports are unchanged.
- Insert > Edit alt text... and Insert table are in the menu, and the first line of a new Screenplay is already in the Scene style.
- Section headings can be shown or hidden in Read, and separately in exports.
- Read and Bibliography each have one row of controls. Read has its own rail, offers more fonts, and opens with the title page when the project has one.
- When Typst or Print cannot make a PDF, the notice says which part failed. A Word file with no headings left to list has no contents page.
- The Research panel's title, tabs and close button stay in place while it scrolls, and it opens again at the source where you left it.
- The citation card says which section a citation went into.
- The PDF pane's toolbar wraps in whole groups. A damaged PDF says that its text tools are off.
- Settings: explanations for most rows, the group's name stays in view while it scrolls, and clearing the search returns to the row you used last. In Shortcuts a refused key is explained under its own row.
- Comments, Snapshots & history and Fragments are tidier: a comment shows its section and the words it belongs to, and a version's name, Back and Restore stay in view.
- The Projects page is wider in a wide window, search shows matches in the text apart from matches in names, and the toolbar counts the rows you picked.
- A project with a damaged table opens repaired, with the stored original kept as a snapshot.
- View shows check marks for Page view, Focus mode and Scroll through sections. In the Format menu, Text colour and Highlight are submenus.
- Dates read "Dec 12, 2026", and the interface uses British spelling.

## 0.6.0

### Highlights

- A project can use APA 7 instead of Chicago; switching moves most citations into place.
- Research PDFs open in a viewer where you can select text, highlight, search and capture quotes.
- Check quotations compares your quotations with the PDFs you cite.
- A second PDF engine, Typst, can export Hebrew and Arabic and long projects.
- In page view, lists, block quotes and tables continue onto the next page.
- File > Print opens the Mac's print dialog.
- Restore from a backup brings a backup back as a new project, PDFs included.

### Everything in 0.6.0

Notes are in `agent-work/2026-12-09-0.6.0/notes/`. CLAIMED: checked in the browser preview, by unit tests and by cargo; nothing here is confirmed in real use yet.

- A project can switch its citation style between Chicago and APA 7. Under APA the citation shows in the sentence as "(Author, year, p. n)" or "Author (year)", the list is titled "References", and PDF and Word exports follow the APA student layout.
- Switching to APA moves each in-text citation that sits after a full stop or comma (or a semicolon or colon) to just before it, and switching back moves only what was moved; some citations stay where they are (see the limitations). The move is one undo step, taken after a snapshot.
- The APA work changes nothing in a Chicago project's exports (a test compares the bytes).
- Chicago: every one of the 11 source kinds formats itself in full note, short note and bibliography entry, with no "[Manual ... required]" placeholder when its fields are filled in.
- Chicago: a book with a publisher and no year gains "n.d.".
- Chicago: a bibliography entry with more than six authors loses the "and" before "et al.".
- Chicago: an authorless website's bibliography entry starts with the site name and sorts under it.
- A research PDF opens in a viewer where text can be selected, a quote captured with its printed page number filled in, passages highlighted (and still there after a restart), and the PDF searched; search also runs across all of a project's PDFs.
- Quote check lists each quotation that cites a source with a PDF and says whether the words match the PDF.
- Export offers a second PDF engine (Typst) behind a setting. The default is still today's exporter. The Typst engine handles a 100,000-word project and Hebrew and Arabic.
- In page view a list, a block quote and a table that reach the bottom of a page continue on the next page; footnote space is sized page by page; File > Print shows the Mac's print dialog.
- Word export has new XML tests; Word import keeps endnotes and linked pictures and turns a tab at the start of a paragraph into a first-line indent (other tabs stay a single space).
- Find and Replace reaches footnote text and other text it skipped before; Shift+Cmd+Z redoes a project-level change; the controls in the keyboard inventory are reachable from the keyboard.
- Every line of the bug inventory ends fixed, kept on purpose with its reason, or handed to the part that absorbs it. "Restore from a backup" opens a backup folder as a project with its PDFs.
- `src/App.tsx` is smaller than 3,492 lines, and a test fails if it or `src/Writer.tsx` grows.
- The documents, notices and version describe 0.6.0. Everything above stays CLAIMED until the owner has worked through the hand-test sheet in the rebuilt app.

## 0.5.0

### Highlights

- Personal Word is now Writing Software, with a new icon. Your projects and settings come with it.
- Settings opens as one popover over whatever you are doing, with fewer tabs.
- Export has its own small popover under the Export button.
- Rest the pointer on a note number to peek at the note in the margin.
- A saved version opens as pages in the main area, ready to read or restore.
- Deleted projects go to "Recently deleted", where you can bring them back.
- The interface uses your Mac's system font unless you choose another.

### Everything in 0.5.0

Final polish (2026-12-06 to 2026-12-07; plan [PLAN.md](agent-work/2026-12-05-final-polish/PLAN.md); notes per task in its `notes/` folder). CLAIMED: checked in the browser preview, by unit tests and by cargo; nothing here is confirmed in real use yet.

- **The name and the look.** The app is Writing Software: the window, menus, dialogs, default file names, update check and release scripts say so. Saved-data names (`com.folio.writing`, `folio.*`) are unchanged, so your projects, setup files, looks, key sets, templates and `personalword://` links still open. New logo mark (letters only, top left) and a navy app icon.
- **Settings.** One 920 px popover over the Projects page or a project, with one heading and the close X always in view. No Page or Sidebar tab, and Theme sits inside Look. Rows show where a setting applies, reset text, a setup block, a words box and a caret block, with a wider control column. The Shortcuts list hides the colour, highlight and align actions, and its groups fold. Look names, "Delete this look" and Undo inside Settings work. System is the default interface font (a one-time move for anyone on the old default). "Resume where I stopped" is gone (a stored "resume" opens the Projects page), and the Selection bar and typing settings are retired.
- **Export.** A 320 px popover under the Export button.
- **Projects page and sidebar.** The Trash is "Recently deleted". The custom columns line up with their headers. Escape clears picked rows wherever focus is on the page. The sidebar has no card view (synopsis and status stay in the project). Fragments start closed with a title and a one-line preview. Prose check issues are flat rows in a list bounded by the window. The Research panel has the line rail. In floating mode the bottom rows sit at the bottom of the window; the project title and panel headings share one style; docked panels use the sidebar's surface.
- **Writing.** A saved version opens as pages in the main area, and the sidebar no longer lists versions. A note peeks in the margin when the pointer rests on its number. Cmd+Z works from the sidebar. Cmd+Z in the find bar undoes Replace all, newest change first. The Align dropdown is a menu you can use with the arrow keys.
- **Controls and menus.** Date, colour, range and file fields share one set of form controls in place of 14 native ones; checkbox lists share one row. Dialogs size themselves and carry a close X (the bottom Close buttons are gone). Inner scroll areas fade at the edges, while menus, popovers and dialogs hide the bar with no fade. Menus may use the window's height; the 320 px dropdown cap, the context menu top below clipping parents, and the popover's 2 px scroll are fixed. Two unused toolbar rules were removed.
- **Safety.** Projects moved to Recently deleted skip the backup on close. A shortcuts status line shows next to the key-set buttons and stays on screen in a short window.
- **What's new and the change log.** What's new shows the Highlights as a short list, flush left with a dash before each, and ends "Find all the changes here", with "here" linking the change log; a version without Highlights still shows its whole section. The release-check script matches whole words.
- **Fixes from the check in the Mac app (2026-12-07; [plan](agent-work/2026-12-07-native-fixes/PLAN.md)).** The Export Font size can be typed a digit at a time. The floating sidebar starts under the open Find bar, not over it. Escape clears picked projects even when focus is on the page itself. Closing the command palette keeps the editor's scroll. Delete now in Recently deleted asks first, in its row; a double-click only asks, and Escape cancels the question without closing the list. The Shortcuts filter is one control tall. A saved custom look whose name is already used shows as "<name> 2".
- **Owner touches (2026-12-07).** Dialogs show the small grey logo where the words "WRITING SOFTWARE" were. Settings > General > Updates has a **What's new** button beside Check for updates. The Projects page's storage line carries an italic *ECMS* at its right. With focus outside every dialog, Escape closes only the newest one.
- **Under the hood.** Browser specs save pictures in their own output folder, never under `docs/`. A parity check compares computed styles before and after a change. The version is 0.5.0 in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json`.

## 0.4.0

Make it yours (2026-12-01 to 2026-12-05; plan [PLAN.md](agent-work/2026-12-01-make-it-yours/PLAN.md)). Released as 0.4.0 on the owner's say-so before the owner's own hand test: the hand test run by the coordinator found four defects (start where you stopped, footer drag order, smart quotes off, and the backup on quit missing the last edit). The 0.5.0 round settled each: "start where you stopped" (9) was removed, footer drag order (18) was the test's own drag, not a defect, the smart-quotes checkbox (77) was removed, and the backup on quit (85) was not a defect. See [the results](agent-work/2026-12-01-make-it-yours/HANDTEST-RESULTS.md).

- **Wave 0, groundwork (local commit cc94462).** Settings are one list in `src/settings/defs/`, and every action is declared once in `src/actions/defs/`, so menus, the command palette and shortcuts read the same definitions. Settings became tabs. The toolbar groups were given a registry, and the export code was split along its seams. Stored data gained optional fields only; nothing was renamed or migrated.
- **Wave 1 (local commit 61b1c1f).** Undo for deletes and layout changes, and a notice with Undo in place of confirm dialogs. Trash for projects, with a set-aside folder that the Mac's Trash receives. Shortcut keys can be changed per action, with saved key sets. A real Mac menu bar. Toolbar groups can be reordered, hidden, or replaced by a small selection bar. Looks: four built-in looks beside the default, an accent colour, text size and row density. Projects-page columns for text, choice, date and tags. Save and load a setup, a look or a template as a file. Smart quotes can be switched off. Duplicate a project or a section. Search inside every project, and Space to peek at a project. Document format: alignment buttons, a highlighter and text colour (MY24); a headings list and a table of contents in exports (MY25); four margins and six paper sizes (MY26); endnotes and note numbering that restarts (MY27); tables with merged cells, column widths and a repeated header row (MY28); image resize and captions (MY29); any installed font, with "on screen" and "exported" looks named (MY30); paragraph look and hyphenation in exports (MY31). Safety and research: automatic backups to a folder you choose, with a readable copy (MY32); a kept copy of a cited web page (MY33); a citation check before export (MY34); RIS and EndNote import and a PDF's own details (MY35); sources from the other projects in this folder (MY36). Mac: Check for updates and what's new (MY37); Dock icon colour variants (MY38). Writing aids: focus mode options (MY39); Prose check options that are remembered (MY40); split a section at the cursor and merge with the next (MY41); links that open a project or a section (MY42); storage health facts (MY43). Imported justified paragraphs now export justified; in PDF, underline and strike stay black on coloured text; a colour name outside the palette is kept but shows as nothing. An older build cannot open a project that has merged table cells: it shows an error on opening and changes nothing on disk.
- **Wave 2 (local commit d73ceb9).** A time slider in History. Find and replace in a section, with hits highlighted (MY46). Several sidebar rows selected at once. Projects page extras and research panel follow-ups. Read and Word import. A page footer with page X of Y. Long footnotes continue onto the next PDF page. Language views. Open Recent and recent projects on the Dock icon. Writes are guarded across projects, and each project has its own save queue.
- **Wave 3 (local commit f34b75b).** A footer you can reorder by drag. A health popover on the "Saved" mark. Start where you stopped. A writing surface with caret, selection, current line, line length and a paragraph look. Replace across the whole project (MY57). Several Projects rows selected at once, with Move to folder and Move to Trash. Copies and imports get fresh section ids. Undo steps of their own for block quotes and headings. Faster PDF export for long footnotes. The Trash recounts after the sweep. Long menus scroll and keep the highlight in view.
- **Wave 4.** Three panes: a third pane opens beside two, each pane has its own close button, and the toolbar follows the focused pane. A third pane opens only if every pane would be at least 420 px wide (pane area, sidebar excluded; owner decision 52). Wave 4b: the zoom keys Cmd+= and Cmd+-, Focus mode's dimmed text opacity as a slider, and Page setup changes as undo steps. This wave also updates the user guide, README, limitations, architecture and validation records. The hand-test sheet and final rebuild are a separate task (MY61).

## 0.3.0

2026-11-11 owner fixes (CLAIMED; Chromium, unit evidence only; native WebKit not checked). Notes: [owner-fixes folder](agent-work/2026-11-11-owner-fixes/).

- Research: Text-only notes moved from Sources to the Notes tab; each has a red **Delete footnote** with a confirmation, a "Before deleting a footnote" snapshot is taken first, and the marker is removed from whichever section holds it. Cited footnotes cannot be deleted this way.
- Floating sidebar in page view: the area behind the "Kept from" strip in a fragment is desk grey like the rest.
- Rulers: separate **Ruler** and **Side ruler** switches in Page setup (an old Ruler setting turns both on); the top ruler is pinned in a full-width grey strip above the pages in page view and has grey bands outside the margins; clicks on the strip leave the caret alone; under a floating sidebar the strip sits beneath it.
- Projects page: Sort, reverse and the view toggle are back in the toolbar's right group; the caption row is gone.
- Settings fonts: **Add font...** shares the Interface font row (260 px menu), no file box shows, one line before General in project Settings, and **Remove** is danger red.
- Font menu: a **Recent** section (up to five fonts) with a grey divider at the top.
- Two WebKit zoom fixes (not proven natively): table right-click menu at 125 and 150 percent, and clicking under a page's last line at 150 percent.
- Hover emphasis: a 0.3 px `text-shadow` copy (`--emph-bold`) replaces the text-stroke faux bold, the cause of the grey halo on 1x screens.

UI wave 9 (tasks T254-T276; CLAIMED; Chromium, unit and cargo evidence only: nothing has been checked in the real Mac app (native WebKit)). Plan: [the wave-9 plan](agent-work/2026-11-10-ui-wave-9/PLAN.md); per-task notes are in its `notes/` folder.

- Hover: text controls no longer grow; hover and focus show the faux bold only. Standalone icons outside the toolbar (Projects trash, reverse, view, search and gear; sidebar Open beside) grow 25 percent on hover and focus, the icon only, off under Reduce Motion.
- Fonts: Settings > General has an **Interface font** menu and **Add font...** (`.ttf`, `.otf`, several styles per family, Remove). Installed Mac fonts appear in both font menus once per family. The logo stays Futura. Added fonts are stored by the app, not in projects. PDF embeds permitted fonts as subsets; Word embeds TrueType fonts only.
- Font menu: one entry per family, no quote marks; Prose check and Page setup have different icons.
- Prose check: rule rows show a count and line up their checkboxes; the status reads "N issues" ("1 issue").
- Sidebar: no scrollbar and no sideways scroll; card view fits at narrow widths, with one-line research cards; empty cards hide their Synopsis and status until opened.
- Split view: Open beside (and Cmd/Ctrl+click) replaces the pane you were last working in.
- Editing: clicking the blank paper puts the caret at the nearest spot; a side ruler with inch numbers runs down the left of each page and sets the shared margin.
- Research: Source, Citation and Used in zones; less-used fields and the attached PDF under **More details**; repeat-citation options under **Citation rules**; **Used in** shows which section holds each footnote with a **Go to** button; lookup accepts PubMed, PMC and PMID; the panel slides in on a click.
- Header: **Export** menu (Cmd+Shift+E, also in the command palette) replaces the download icon; Export settings... opens Settings at Export document.
- Settings: a section strip stays at the top of the page.
- Projects page: Sort, direction and view are remembered; rows show the larger title first, then "Edited" and "Added"; the empty state offers Blank, Chicago, Screenplay and Import writing.
- Docs: design system, user guide, limitations, architecture, AGENTS.md.

## 2026-11-04

UI wave 7 (lanes A, B, C and tasks T236-T244; CLAIMED; T240 ran Chromium, unit and cargo; two native WebKit harness runs followed (T242), by command only: real keys, drags and resize edges are not checked; the final Chromium run on this tree had one failure, a probable timing flake, and Rust was unchanged so cargo was not rerun). Record: [wave-7 validation](agent-work/2026-11-04-ui-wave-7/VALIDATION.md).

- Sidebar: the word count and the Cmd-K hint in Find in project are gone (the count stays in the pane footer). Hovering a row grows its rail line like pointing at the line does.
- Hierarchy: the section heading you are in is bold in the normal text colour (its icon keeps the tint in Color); rows are dim until hovered, focused or open, then go to full text colour.
- Resize edges (sidebar, research panel, split divider) show no coloured line on hover or drag; the cursor changes, and keyboard focus still shows a ring. The split divider keeps its resting line.
- Format bar: the zoom, text style and font dropdowns have no box, on the bar and in More; Page setup's Paper and Margins dropdowns keep theirs.
- Snapshots page: the title, buttons and text share one left edge, with token spacing.
- Floating sidebar: starts at the same left edge as the docked one and its list hugs its content, with no painted resize edge.
- Ruler (Page setup, off by default): drag to set the real document margin (up to 2 inches), with new 1 1/4 to 2 inch presets; continuous view has an adjustable, screen-only top gap (default 32 px). The continuous column is now the page's text width (608 to 624 px), so some lines rewrap.
- Cite here moves focus to the card's Page field.
- Native WebKit: the caret stays below the ruler when page view is zoomed (T243). With only a fragment on screen, only Fragments is bold; Manuscript and Research can both be bold when both hold something on screen (T244).
- Sidebar spacing: bottom rows are equal height with a centred label, the split icon keeps a gap from the rail, and the chevron sits rightmost in one column.
- Research panel: divider lines only where there is something to divide, two helper texts removed, and **Upload PDF** adds a PDF with no source; the PDFs list and its sidebar rows appear only once one exists.
- A busy moment after an arrow key no longer leaves the caret behind the ruler until the next press.
- Inserting a footnote no longer risks sending your typing into the document if a slow frame arrives just after the note opens.
- CI fixes: select-all after a click, focus after Insert table, the reduce-motion card opacity, and the motion test's wait.
- Docs: design system, architecture, limitations, user guide, validation.

## 2026-11-03

UI wave 6 (tasks T225-T232, each independently reviewed; CLAIMED; final check, Fable review and repairs done 2026-11-03 with Chromium, unit and native WebKit captures at the fixed 1240 px window, light and dark, Plain and Color (palette, settings, Notes tab, 190 px sidebar, rail and preview cards, split view, toast beside the card, toolbar at rest and magnified, floating sidebar and card at page 50 %); hover, window resizing (1100/1600 px) and continuous 125/150 % stay Chromium-only or owner hand checks; see the [wave-6 validation record](agent-work/2026-11-02-ui-wave-6/VALIDATION.md)). Plan: [the wave-6 plan](agent-work/2026-11-02-ui-wave-6/PLAN.md).

- Command palette: the highlighted row's shortcut no longer runs into the right edge. Rows with text on the right (palette rows, project rows) now grow only their label on hover or focus, through the same one emphasis rule.
- Projects screen: the trash button has its own slot and no longer overlaps the dates on a hovered row.
- Settings: the project settings column is centred, and the sidebar options (Reveal sidebar on hover, Floating sidebar and research, and per project Read, Comments, History) live together in a new Sidebar section.
- The "Give these words a home" strip under a fragment is gone. Move a fragment's words by copy and paste from the split view or the sidebar right-click menu; the Fragments panel's Append action is unchanged.
- Scissor (Keep as fragment) and Comment work with just the cursor in a paragraph: they act on that paragraph when nothing is selected, and stay off in an empty paragraph. The scissor now magnifies in the toolbar dock like the other icons.
- Sharper toolbar icons: the artwork is drawn at 24 px and scaled down at rest, so the biggest magnification draws at full size instead of stretching a small image.
- Notes tab: the "Ideas and reminders" hint is gone, there is one line between notes with equal space either side, and the source dropdown and Delete note share a row.
- Floating mode: the fit now judges every end state together (sidebar and card floating, one of them, neither) so widening or narrowing the window settles on one layout instead of flipping, and widening hands the Research panel back to the card. The notice toast keeps clear of the card or panel.
- Sidebar: no grey box behind the group action icons at narrow widths (and they stay clickable), word counts stay visible at 190 px, and labels ellipsize at every width.
- Line rail: each Manuscript, Fragments and Research group has one short line per item (idle 6 px, open 12 px, active 16 px, evenly spaced). Click, Enter or Space on a line opens the item (in Read mode, scrolls to the section); Reorder stays row drag and Option+Up or Down. Each line is a Tab stop after its group's rows.
- Docs: design system (emphasis rows, dock artwork, line rail, Notes tab, sidebar widths), limitations (wave-5 rough edges o, p, s, t, u closed), user guide.

## 2026-11-02

Part of UI wave 5, itemised below under 2026-11-01 because the wave was planned and started that day: floating mode, citation card, sidebar search clear and the command palette component landed overnight 2026-11-01 to 2026-11-02 (tasks T201, T208-T215, T219). The scroll fade (T216), the command palette wiring (T217) and the sidebar right-click menu (T218) landed the same night and are listed below.

## 2026-11-01

UI wave 5 (tasks T194-T220, each independently reviewed; CLAIMED, final validation pending; Chromium and unit evidence only, native WebKit not yet run). Plan: [the wave-5 plan](agent-work/2026-11-01-ui-wave-5/PLAN.md). Entries dated 2026-11-02 below belong to the same wave.

- Sidebar rows: Research, Manuscript and Fragments labels now start at one x position at every sidebar width, with an icon on every Research row (source, note, Bibliography, PDF, Comments, History); a PDF row sits exactly one step deeper.
- Sidebar reorder: the up and down arrow buttons are gone. Group headings, sections, fragments, research sources and research notes all drag, and Option+Up and Option+Down move the focused row one place at once, announced to screen readers. Order is saved with the project.
- Scrollspy lines on every Manuscript, Fragments and Research row in list view; they grow toward the pointer, and the active line fills with accent as its section or fragment scrolls (not for research rows). The line gutter is 14 px, not 20.
- Research panel: spacing and type sizes on the design tokens, hints and buttons span the full panel width, the Notes tab has a labelled Note field with space above it. Side effects accepted: the Project settings heading is 19 px, and some control paddings and gaps snapped to the scale.
- Menus inside a scrolling container (the Research panel's Full citation again menu) now open inside it and wrap long labels instead of being clipped; toolbar popovers are unchanged.
- Floating sidebar and research: a new Settings > General checkbox (off by default). When on, and only where the page margin is wide enough, the sidebar floats in the left margin as bare text with no background, border or shadow, and the citation card floats in the right margin; where there is no room, or in split view, on a destination page or on Versions, the normal sidebar and Research panel show. See the design system's Floating layout.
- Citation card: a small raised card for adding or editing one citation at a time (look up or enter by hand, review, Cite here, then Page and Note form), opened from the Research heading or by clicking a footnote number. It shares its logic with the Research panel, so the footnotes it makes are identical. After Cite here, focus goes to the new footnote's text field, as in the panel.
- Research panel internals: citation logic moved into shared modules (`citationActions`, `useLookup`, `SourceForm`, `Cite`) with no change to what the panel looks like or does.
- Sidebar search: a clear button appears in the field when there is text, and Escape clears the text without leaving the field.
- Command palette: Cmd+Shift+P opens a search box over every app action, "Go to" each section, fragment and page, and New fragment; Enter runs the choice, Escape closes it and puts the cursor back where it was. The shortcut can be changed in Settings > Shortcuts.
- Scroll fade: the Research panel, the citation card and (in floating mode) the sidebar's list fade at an edge that has more content beyond it; no fade while a menu or dialog is open inside.
- Sidebar right-click menu: right-click or Shift+F10 on a sidebar row for Open, Open beside, Rename, Move up or down and Delete (sections and fragments), or Collapse/Expand and Move on a group heading. In floating mode the thin lines above Read, Comments, History and Settings are gone.
- Docs and tests: design system (Floating layout, Search, header), architecture (shared citation modules, floating measurement), limitations, validation, user guide (reordering text corrected). The hover crawl test now scrolls covered controls into view.

## 2026-10-29

UI wave 4 (tasks T171-T193, each independently reviewed; CLAIMED, final validation pending; Chromium and unit evidence only, native WebKit not yet run). Plan: [the wave-4 plan](agent-work/2026-10-28-ui-wave-4/PLAN.md).

- Page view: the page breaks were always correct; the WebKit bug was the grey paper gradient not following zoom. Pages are now drawn as real page-sheet boxes, so gaps follow zoom. Chromium fit-zoom drift (up to 4 px by page 13) fixed. Backspace or Delete next to a page break removes the break and keeps the caret; undo restores it.
- One hover and keyboard focus rule for every text control: a width-neutral faux bold (text stroke, 0.04em) plus a 4 percent grow, no layout shift, danger stays red, Reduce Motion drops the grow. Enforced by `src/hoverEmphasis.test.ts` and `tests/hover-emphasis.spec.ts`. The Snapshot button has no border. Toolbar icons use a magnifying dock instead (peak 1.5, keyboard equivalent, none under Reduce Motion).
- Split view: no "Give these words a home" strip in split panes; header and divider rules line up; each pane has its own footer (page status left, word count right) and writing goals show once, in the left pane.
- Sidebar selection: the section header of what is on screen is bold and coloured (accent blue in Plain, section tint in Color); open entries are bold in the text colour, in split panes too; destination pages light nothing. This replaces the wave-3 rule.
- Scrollspy lines beside the Manuscript rows (Read mode follows the section being read; a line click eases there).
- Focus mode hides the formatting bar until the pointer nears the top, focus enters it, or the new rebindable shortcut Show formatting bar (Cmd+Alt+T); its space is reserved so text never jumps or sits under it at the top, and in page view the band is desk-coloured.
- The Snapshot name dialog now closes on Escape even when focus left it.
- Docs updated: AGENTS.md (sidebar selection, hover emphasis), design system, architecture, limitations, validation.

## 2026-10-28

- Page view splits paragraphs like Word (owner decision 2026-10-28, task T168; CLAIMED): a paragraph runs on to the next page between lines when at least two lines stay on each page, headings keep with the paragraph after them, and Up and Down cross a page gap to the adjacent line in WebKit too.
- UI wave 3 (tasks T131-T149, each independently reviewed; CLAIMED, final validation pending T151): an icons-only toolbar at every width with no gap between groups, Shift-Enter page breaks, a right-click table menu, a Bibliography that appears only when it means something, one project name with a breadcrumb and a rename that saves on blur, Settings opened from the Projects screen's gear, no heading on Projects, no box highlights anywhere (weight and colour instead), separators, tabular-figure counters, 24 px hit areas and the optical-nudge hook, a Segmented control without a fill, a shortcut registry with Settings > Shortcuts and rebinding, drag-to-reorder sidebar groups and sections, drop targets with a labelled keyboard path, a vertical page view that moves whole blocks, a split view that keeps the left editor's history and scroll and lines both page tops up, and this documentation pass.
- Docs updated: design system (rewritten States, Toolbar, Sidebar and Split view; new Separator, Pages, Shortcuts, Optical alignment and Drop targets sections), README, architecture, validation record, limitations, this changelog and the later-fixes plan.

## 2026-10-27

- UI wave 2 (tasks T098-T129, each independently reviewed; CLAIMED, final validation pending T127): motion tokens and a motion engine with reduced-motion handling, the shared Popover behind every menu and toolbar panel, the create menu morphing out of its button, toolbar label mode with a labelled More menu, sliding selection in the sidebar and Segmented, the sidebar title row with the hover-reveal switch, per-project sidebar feature switches, split view (Cmd/Ctrl+click and the Open beside button), section colours, hidden Essay and Story templates with Chicago renamed, the Bibliography page and source list, PDF attachments opened beside the draft, and the documentation pass.
- Docs updated: README, design system, architecture, validation record, limitations, this changelog, the feature guide and the later-fixes plan.
- Native smoke and native screenshots need an unlocked, visible desktop session with the window in front (T129); a sandboxed process cannot drive a visible window (T125).

## 2026-10-26

- UI polish wave (tasks T071-T096, each independently reviewed; CLAIMED, final validation pending T082): native screenshot tool (`scripts/native-screens.py`), type-scale and spacing tokens, complete hover/focus/pressed/disabled states, `docs/design-system.md`, Appearance (System, Light, Dark; Cmd/Ctrl+Shift+L) and Palette (Plain, Color) settings with the Mac title bar following the choice, helper captions removed, Projects screen search, the Start new project button growing into a panel (templates, Import a file…, Recover from a project.json file…), drag-and-drop import onto the Projects screen.
- Critique pass and its fixes: create-panel items no longer fade in, short Projects lists centred, sidebar entry title/count hierarchy, move arrows no longer cover the count, remaining captions replaced by a tooltip, Goals selects use the app dropdown, sidebar labels fit at 190 px. Plain-dark primary button contrast (2.45:1) is recorded, not changed.
- README, design system, architecture, limitations and validation record updated.

## 2026-10-25

- Cheap-fixes wave (T050-T057, each independently reviewed): import size label, "newer version of Folio" error text, notice toast position and auto-dismiss, PDF image gap, Word and PDF exports now print project and section titles, BibTeX "Jr." suffix, browser-preview Zotero fetch, import cancel test coverage; full validation list rerun and the app rebuilt (commit `4659847`).
- Quick start added below the project description in the README (`72732d8`).
- Owner acceptance: the owner confirmed all nine real-use checks; Personal Word marked **beta** (`d499b88`).
- README refreshed for the completed beta board and owner decisions; owner answers to board questions Q001-Q004 recorded (`6f3027c`, `d95b6d0`). Q005 (Chicago first-page title) answered the same day.
- Beta board completed: waves 3-5, Gates B-D, fresh normal app build; native print probe stopped and the legacy PDF exporter kept; T043 multi-paragraph footnotes in Word and PDF export.

## 2026-10-24

- Wave 0 work (image assets, tables, BibTeX, Markdown notes) checkpointed as unreviewed, and the delegation baseline pointed at that checkpoint.
- D1 native durability run completed and stale portable copies repaired.

## 2026-10-23

- Beta roadmap work checkpointed after independent review. Signing and downloadable distribution removed from beta scope by the owner.

## 2026-10-20

- Current source alpha qualified and release evidence refreshed.

## 2026-10-19

- Local source alpha prepared; deadline, citation and text export edge cases repaired.
- Alpha URL handling and sidebar selection hardened; DOCX hyperlinks restricted to http, https and mailto links.
- Reviewed source-alpha evidence and privacy audit finalized; PDF font format wording in THIRD_PARTY corrected.

## 2026-10-18

- Writer features: short notes, Zotero CSL JSON import, quote capture, writing goals, prose check, whole-project text export.
- Completion pass: Markdown import with preview, bundled Noto font subsets for PDF, DOCX XML checks, keyboard-focusable dropdown, three-phase isolated native smoke harness; writing workflow qualified and source release prepared.

## 2026-10-17

- Sidebar reorganized: collapse chevrons, features at the bottom, no switch arrow or placeholder. Bounded save scheduling, plain-text import, list/strike export support and an advisory single-instance lock.

## 2026-10-16

- Workspace update: project tabs, page view, templates, research with Chicago citations, DOCX/PDF export, comments, fragments, revision comparison.
- One-row toolbar, flat dropdowns, Word-style indent, research rework with citation lookup.
- Editable footnotes, fragment split view, visual polish.
- Durability: recovery lockouts fixed, project delete and rename added, Personal Word UI; saves now write only changed entries, projects rebuild from entry rows, history is time-bucketed; per-section saves merged.

## 2026-10-14

- Initial Folio local-first writing workspace and durability checks: projects, sections, rich-text editing, SQLite persistence, recovery journaling, snapshots, portable copies.
