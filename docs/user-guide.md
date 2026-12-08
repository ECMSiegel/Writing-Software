# Writing Software user guide

The step-by-step guide that used to live in the README. For the short version, see the [README](../README.md).

## A short workflow

1. **Start a project.** On the Projects screen, choose **Start new project**, then **Chicago**. The template sets 12-point serif type, double spacing, one-inch margins, and a title page. Blank and Screenplay are offered too; Essay and Story are hidden from the menus, and projects already created from them still open.
2. **Write in sections.** The sidebar lists the paper's sections. Click one to open it, and add more with the **+** button beside Manuscript. Drag a section, a fragment, a source, a note or a sidebar group to reorder it, or focus it and press Option+Up or Option+Down to move it one place. The toolbar's **Page view** stacks the section as pages and splits a paragraph across a page break the way Word does, keeping at least two lines on each page.
3. **Add a source.** Open **Research** in the sidebar. Paste a DOI, ISBN, PubMed or PMC link, or PMID (for example "PMID 33301246"; a bare number is not read as a PMID) or web address and choose **Look up**, choose **Enter manually**, or import a local Zotero **CSL JSON** or **BibTeX** (.bib) export. Review the preview before adding sources. The panel shows the Chicago note and bibliography entry as you type.
4. **Cite it.** Put the cursor where the note belongs and choose **Cite here**. A numbered footnote appears in the text and at the bottom of the page. New projects shorten repeated citations automatically; existing projects keep that option off until enabled. Choose a Short title and override a note to Always full or Always short when needed. **Capture quote** saves a passage with its page and can insert both quotation and citation together.
5. **Take a snapshot.** Before a big revision, choose **Snapshot** at the top right and name it. **Snapshots & history** lets you compare versions side by side and restore a section or a single paragraph. Click a version and it opens as pages in the main window (nothing in the sidebar changes); **Back to the manuscript** returns to your draft, and **Restore this version** restores it at once, after taking a safety snapshot of what it replaces.
6. **Export.** Choose **Export** at the top right (next to **Snapshot**), or press Cmd+Shift+E, or pick "Export..." in the command palette. Export opens a small popover under the button. At the top are Font size, Line spacing, First-line indent and Include bibliography, one row each; below a thin line are Word (.docx) for an editable file with real footnotes, PDF, Markdown, Markdown with images (.zip), Plain text, Preview PDF (a small "PDF preview" window) and Complete project (.json). Margins, page numbers and the exported typeface are set in Page setup and Settings > Writing > This document, not here. Arrow keys move through it, Enter picks, Escape or a click outside closes it. Markdown and Plain text include the whole project, including notes, fragments, and research notes. **Markdown with images (.zip)** adds the pictures and a checksum manifest, and can be imported again.

**Bibliography.** The Research part of the sidebar lists **Bibliography** and then every source, with research notes under **Notes**. Bibliography appears only when it means something: for a project started from the **Chicago** template, or once the project has a source or a footnote that cites one; otherwise the entry is hidden. The page is read-only: choose the entry order (Alphabetical by author, Order first cited, By source type) and whether to include uncited sources. The choice is saved with the project and used by Word, PDF, Markdown and plain-text export. **Read manuscript** ends with the same Bibliography.

**PDFs.** Attach a PDF (up to 25 MB) to a source in Research, or press **Upload PDF** in the Research panel to keep one that belongs to no source; it gets its own PDFs list. Open either beside the draft. PDFs are stored in the project folder and are never fetched from the internet; they are not carried inside the project's `.json` archive or the Markdown bundle (see [Limitations](limitations.md)).

**Headers.** The three sidebar parts (Manuscript, Fragments, Research) are headers, and you can add more beside Manuscript: press **Add header** under the list (or right-click empty space, or use the command palette), give it a name, then add sections inside it with its "+". Right-click a header you added to **Rename** or **Delete** it. When Settings > Appearance > Look > Palette is Color, every header's right-click menu ends with a row of colour squares: click one (or use the arrow keys and Enter) to recolour that header's icons in this project only; a header you added starts with Manuscript's colour. Deleting a header moves its sections to Manuscript, and a snapshot is kept first.

**Open a section or a fragment beside the draft.** Cmd+click its sidebar row, or use the **Open beside** button that appears on hover or keyboard focus. Drag the divider to change the split, and each pane edits its own entry, so you can type in both. A new two-pane split starts at the divider position you last chose; an open split keeps its own. Opening or closing a pane keeps every other pane's undo history and scroll position, and the panes line their pages up under matching headers. With two panes open, **Open beside** (or Cmd/Ctrl+click on a row) adds a third pane on the right, but only if every pane would be at least 420 px wide. The width is measured on the area the panes use, sidebar excluded, so with the sidebar pinned it takes a window about 1,530 px wide. If a third pane would be narrower, a notice says "A third pane needs at least 420 px for each pane." and the two panes stay. A split saved with three panes still opens with three. With three open, it replaces the pane you are working in. If the entry is already showing, focus just moves there. A PDF opens in a new pane on the right, or replaces the PDF already open. Each pane has its own close button.

**Click the blank page.** In page or continuous view, click the grey paper beside or below the text to put the caret at the nearest sensible spot: a side margin goes to the start or end of the line level with the click, and below the last line goes to the end of the document. Shift+click in the margin extends the selection. The ruler, footnote markers, page gaps and ordinary text behave as before. (Clicking blank paper in a split pane that is not focused is not yet confirmed.)

**Interface font and added fonts.** In **Settings > Appearance**, **Interface font** sets the font for the whole interface; the logo stays Futura. **Add font...** takes one or more `.ttf` or `.otf` files (one family may have several styles: Regular, Bold, Italic, Bold italic); each family is listed with its styles and a **Remove** button. Added fonts and the fonts installed on your Mac both appear in the Interface font menu and in the toolbar's Font family menu, once per family. Added fonts are kept with the app, not inside a project (see [Limitations](limitations.md)). **Add font...** sits on the same row as the Interface font menu, with no file box showing, in project Settings and in the Settings opened from Projects; **Remove** is red. The toolbar's **Font family** menu starts with a **Recent** section (up to five fonts you picked from the menu, newest first, each in its own face) and a grey line, then the whole list. It is empty until you pick a font. Choosing the font that is already current does not move it to the top (see [Limitations](limitations.md)).

**Side ruler.** Turn on **Side ruler** in Page setup (it is its own switch; **Ruler** controls only the top ruler, and a project that had Ruler on before now has both on). In page view a second ruler with inch numbers runs down the left of every page, with the top and bottom margins shaded. Drag the top or bottom arrow, or focus one and press Up or Down (Shift for bigger steps, Home and End for the limits), to change the margin. With **Link margins** ticked in Page setup (the default) a marker moves all four margins; untick it and a marker moves only its own side. Cmd+Z takes a ruler change back. It is hidden in continuous view, in focus mode, and while the sidebar floats. CLAIMED: Chromium only.

**Text-only notes.** Footnotes that cite no source are listed in Research > **Notes**, under your notes, with **Insert footnote at cursor** and the same Used in and Go to buttons. **Delete footnote** (red) first takes a snapshot called "Before deleting a footnote", then removes the note and its numbered marker from whichever section holds it, and the remaining footnotes renumber. A notice offers **Undo**, and Cmd+Z works too, until the next project change; the snapshot stays in Snapshots & history. A footnote that cites a source cannot be deleted this way (use **Unlink source** first). CLAIMED: Chromium only.

**Sources and where they are used.** An open source in Research reads in three parts: the source fields, the **Citation** previews with **Cite here**, **Add quote** and **Delete source**, and **Used in**, which counts the footnotes and quotes and shows, for each footnote, which section holds it ("in <section>") with a **Go to** button that opens that section with the footnote selected. If one footnote appears in several entries, only the first is reported. Less-used fields (Short title, Edition, DOI, URL, the manual overrides and the attached PDF with **Open beside**) are under **More details**, and the repeat-citation options are under **Citation rules** below the source list. Lookup needs an internet connection; everything else works offline. The Research panel slides in when you click Research, but not when you open it from the keyboard or the palette.

**Settings.** Settings is one popover with tabs across the top (see [Settings](#settings) below). It opens over whatever you are doing and puts you back where you were when you close it with the X or Escape.

**Fragments.** Select text and choose the scissor (**Keep as fragment**) to set it aside; with nothing selected the scissor, and **Comment** beside it, act on the paragraph the cursor is in. A fragment has no restore strip: to move its words into a section, open the fragment beside the draft (Cmd+click its row, or **Open beside** in its right-click menu) and copy and paste. The Fragments panel's **Append** action still adds a fragment to a section.

**Ruler and top gap.** Open **Page setup** (in More on a narrow window) and press **Ruler** to show a ruler above the page (grey bands outside the margins show where the text ends). In page view the ruler is pinned in a full-width grey strip above the pages, so it never sits on the paper and the pages scroll beneath it; clicking the strip does nothing to the caret. With the sidebar floating, the strip sits beneath the sidebar. Drag either triangle to change the page margin (with Link margins ticked all four sides move together, otherwise only that side; the same margins your Word and PDF exports use, from 1/2 to 2 inches), or focus a triangle and use the arrow keys (Shift for bigger steps, Home and End for the limits). In continuous view a small handle also appears at the top of the text: drag it, or use Up and Down, to change the space above the first line. That gap is only on screen; exports ignore it. Cmd+Z takes back a ruler drag.

**Sidebar look.** The section you are in is bold and the rest of its list stays dim until you point at a row, focus it or open it. Dragging a sidebar edge or the split divider shows no coloured line; the cursor changes instead. The word count is only at the bottom of the page.

**Line rail.** In list view each Manuscript, Fragments and Research group ends in a rail of short lines, one per item, in the same order as the rows. Click a line (or focus it and press Enter or Space) to open that item, and in Read mode to scroll to that section. The lines do not reorder anything: drag a row, or press Option+Up or Option+Down on it. Each line is one extra Tab stop after its group's rows.

**Find in project.** The field at the top of the sidebar filters its rows and lists the sections whose text matches, each with its count and a snippet (Cmd+K focuses it; the field reads "Find in project"). When it has text, a small **x** appears at its right to clear it and keep typing; Escape does the same without leaving the field.

**Floating sidebar and research.** In **Settings > Appearance > Sidebar**, turn on **Floating sidebar and research** (off by default). When the page has wide margins, the sidebar then floats in the left margin as plain text on the page, without its own background, and the **Research** heading opens a small citation card in the right margin instead of the side panel. It never covers your text: if the window or the page is too narrow, you are in a split view, or a page such as Snapshots & history is showing, the usual sidebar and Research panel appear instead. If you widen the window while the panel is open, the card takes over again once there is room.

**The citation card.** Open Research (or click a footnote number in the text). Paste a DOI, ISBN or web address and choose **Look up**, or choose **Enter manually**; check the details, then choose **Cite here** to add a footnote where the cursor is. The card then lets you set the page and note form, **Add another** or finish with **Done**. After Cite here the cursor stays in the card's Page field, so you can type the page straight away (the owner's choice); the Research panel instead moves it to the new footnote's text. **Open full research panel** at the bottom of the card switches to the side panel. Escape closes the card.

**Peek at a note.** In a window wide enough for it (about 1470 px with the sidebar showing, about 1200 px with it hidden; Page or Continuous view at 100% zoom) rest the pointer on a footnote number for a third of a second and the note appears as plain text in the right margin beside the number. It never covers your writing and has no box; a key press, scroll, click or moving the pointer away closes it. It works in Read too. From the keyboard, put the cursor next to a number and run **Peek at note** from the command palette (it has no key of its own).

**Command palette.** Press Cmd+Shift+P to search every action the app owns (Save, Take snapshot, New section and so on, each showing its shortcut), jump to any section or fragment with "Go to ...", or open Research, Comments, Snapshots & history, Settings or Read. Actions you used recently come first. It also opens on the Projects page, where it lists the actions that need no open project (for example Settings, Show Recently deleted and Switch light or dark). Type to filter, use Up and Down, press Enter to run, Escape to close; your cursor returns to where it was. You can change the shortcut in **Settings > Shortcuts**.

**Right-click a sidebar row** (or press Shift+F10 on it) for Open, Open beside, Rename, Duplicate, Move up, Move down and Delete (a section also has **Copy Link**); on a group heading it offers Collapse or Expand and Move. The bottom rows (Read, Comments, History, Settings) offer Move up and Move down.

The **Projects** screen is one outline list of folders and projects under a header row (Name, Edited, Words, Sections, Added). The search button, the **Sort** menu and the gear sit at the right end of the top bar; your choices are remembered (see [Projects page](#projects-page) below). With no projects it offers Blank, Chicago, Screenplay and Import writing. **Start new project** opens a panel listing the templates, then **Import a file…** and **Recover from a project.json file…**. The **gear** at the right of the display row opens the **Settings** popover without leaving Projects. You can also drag one `.txt`, `.md`, `.docx`, `.html` or `.zip` file onto the Projects screen to open the import preview, or choose **Import writing** for the same picker from the keyboard; Cancel creates nothing.

**Appearance:** in **Settings > Appearance**, choose Appearance (System, Light or Dark) and Palette (Plain or Color). The sidebar options (reveal on hover, floating, and per project which of Read, Comments and History show) are under **Settings > Appearance > Sidebar** and, just below it, **Bottom rows**. Appearance and Palette sit in **Appearance > Look**, with the interface font (the Mac's system font unless you pick another). Cmd/Ctrl+Shift+L switches between Light and Dark. System follows macOS live; Color adds section tints in the sidebar and colored buttons without changing the document area.

Set manuscript/daily word goals and a deadline in **Settings > Goals**. **Settings > Shortcuts** lists every shortcut the app binds and lets you change the ones it owns; menu hints follow your changes. The toolbar offers **Focus mode** (Cmd/Ctrl+Shift+F) and an optional local **Prose check** with a keyboard-accessible issue list; their options are in **Settings > Writing** (see [Writing aids](#writing-aids) below).

The app saves as you type. **Export > Complete project (.json)** at the top right saves a complete copy of the project, which is useful as a backup. Prose check shows "N issues" ("1 issue" for one), with each rule's count in its row.

Everything new in wave 9 is CLAIMED, not verified: it has been checked in a browser and by unit tests, not yet in the real Mac app.

## Make it yours (waves 0-4)

Everything in this part is CLAIMED: it has been checked in the browser preview and by unit tests, not yet in the real Mac app. Someone who never opens Settings sees the app as before; every new control is an addition.

### Settings

Settings is one popover with six tabs across the top: General, Appearance, Writing, Shortcuts, Goals and Storage (the old Page tab's rows are under Writing > This document, and the Sidebar rows are under Appearance). Cmd+comma opens it from anywhere, the Projects page included; rows that belong to one project show only while a project is open. The **Search settings** box finds a row on any tab. A row that belongs to one project is marked **This project** (a row with no mark applies everywhere) and every row has its own **Reset** (greyed while the row is at its default). **Reset all settings** resets the settings but keeps your custom looks, saved defaults for new projects and each project's own settings; **Reset everything to defaults** asks first, also clears your shortcuts and saved defaults, never touches your writing, and offers Undo.

**Save your setup.** Settings > General > **My setup** has **Save...** and **Load...** (a `.pwsetup` file), to carry your settings to another Mac. Loading applies at once and offers Undo; a damaged or unknown file is refused whole. Settings in a setup are merged one by one, but its shortcuts replace your whole key set.

**When the app opens.** Settings > General > **When Writing Software opens**: show the Projects page (the default) or reopen the last project and its tabs. An older saved choice that reopened a single place now opens the Projects page.

### Looks and colours

Settings > Appearance > **Look** offers Default plus four built-in looks: Paper, Sepia, Night and High contrast. Paper and Sepia keep their own colours; Night and High contrast have a day and a night version. **Save this look...** and **Load a look...** use a `.pwlook` file. Under **Personal colours**: **Accent colour** (Default, System for the Mac's accent, or Custom), **Page colour**, **Desk colour**, **Keep the page white in dark mode**, **Interface text size** (Smaller, Default, Larger, Largest) and **Interface density** (Compact, Regular, Roomy). The **Theme** block (Appearance: System, Light or Dark; Palette: Plain or Color) and **Interface font** are on the same tab.

Settings > Appearance > **Caret and selection**: **Caret colour**, **Blinking caret** (on by default), **Selection colour** and **Tint the current line** (off by default). Empty colours mean the Mac's own.

### Actions, keys and the menu bar

Every action lives in one list, so the command palette (Cmd+Shift+P), the Mac menu bar and Settings > Shortcuts all show the same names and keys. In **Settings > Shortcuts**, **Change** a key, **Reset** one, **Reset all**, or use **Save key set...** and **Load key set...** (a `.pwkeys` file). Loading a key set replaces all your keys; a file with a clash or a reserved key is refused and nothing changes. Undo, Redo, Insert page break and Settings keep fixed keys. A key you set yourself wins over a find-bar key that uses the same keys by default.

The menu bar has File, Edit, View, Insert, Format, Go, Window and Help. **File > Print...** makes the project's PDF and opens it in Preview. **Zoom in** (Cmd+=) and **Zoom out** (Cmd+-) are under View and in the palette. If another action in Settings > Shortcuts already has one of those keys, your key wins and Zoom has no key until you give it one there (the same as Find).

### Toolbar

Settings > Writing > **Toolbar**. **Customise toolbar** lists the toolbar's groups: drag one (or press Option+Up or Option+Down) to reorder it, and untick its box to hide it. History and the right-hand group always show. The full toolbar is always shown (the small bar over selected text is gone). **Show formatting bar** (Cmd+Option+T) moves keyboard focus into the full toolbar, showing it first if focus mode hid it. When the window is narrow, groups fold into **More formatting** in this order: Headings, Text colour and highlight, Alignment, Page view, then the older groups.

### Formatting and the page

- **Alignment.** One **Align** dropdown on the toolbar with Align left, Align center, Align right and Justify (its icon follows the paragraph with the cursor); the four actions are also in the command palette. Word export keeps justified paragraphs; PDF stretches the spaces on each full line and leaves a paragraph's last line ragged.
- **Text colour and highlight.** One toolbar button opens a **Text colour** row and a **Highlight** row, eight colours each (red, orange, yellow, green, teal, blue, purple, pink), with **Clear text colour** and **Clear highlight**. Choosing the highlight already on the text removes it. Word and PDF use the light-page colours.
- **Headings list and contents.** The **Headings** toolbar button lists the level 1 and 2 headings of the open section; click one to jump to it. Settings > Writing > This document > **Contents** > **Table of contents** (off by default) adds a contents page to PDF and Word and a contents list to Read. Word fills in its page numbers when you agree to update fields on opening, or press F9.
- **Page numbers and footer.** Settings > Writing > This document > **Page numbers and notes**: **Page footer text** (up to 60 characters), **Page number style** ("3" or "page 3 of 12") and **Body starts at**, which numbers the pages before the chosen section i, ii, iii and starts the body at 1. Page view shows the footer text and "page X of Y"; roman numerals appear in PDF and Word only.
- **Margins and paper.** Toolbar **Page setup**: **Paper size** (Letter, A4, Legal, A5, B5, Executive), a margins preset, **Link margins**, and separate Top, Right, Bottom and Left fields from 0.5 to 2 inches. The editor and the exports share these margins.
- **Endnotes and note numbering.** Settings > Writing > This document > **Page numbers and notes**: **Note placement** (Footnotes or Endnotes) and **Note numbering** (Continuous or Restart each section). Endnotes are gathered under "Notes" before the Bibliography in PDF and Word. The editor still shows each note under its own text.
- **Tables.** Right-click in a table for **Merge cells**, **Split cell** and **Toggle header row**; drag a column edge to set its width. Word and PDF keep merged cells and widths, and repeat the header row on later pages.
- **Images.** Select an image and drag a corner handle to resize it (Shift+Left or Shift+Right steps 10 percent of the column). Type a caption in the **Add a caption** box under it; exports print it centred under the image.
- **Document fonts.** Settings > Writing > This document > **Type**: **On-screen typeface** and **Document typeface** (with **Typeface source** and **Copy from on screen**) list Sans, Serif, Mono and every installed or added font. A Sans document follows the interface font on screen; an export keeps the font it names. PDF embeds a font only when its file allows it, otherwise it says so and falls back; Word names the font without embedding it.
- **Line length.** Settings > Writing > This document > **Type** > **Line length**: As today, or 50 to 110 characters, in continuous view.
- **Paragraph look and hyphenation.** Settings > Writing > This document > **Type**: **Paragraph look** (As today, First-line indent, or Space between paragraphs) and **Hyphenate words** (off by default; on screen and in Word, not in PDF).
- **Long footnotes in PDF.** A footnote too tall for one page now continues on the next PDF page (see [Limitations](limitations.md) for what still fails).
- **Smart quotes.** The app curls quotes and dashes as you type, as before, and never changes existing text. There is no switch for it; the Mac may also curl quotes itself.

### Writing aids

- **Focus mode.** The toolbar button (Cmd/Ctrl+Shift+F) turns it on and off. Settings > Writing > **Focus mode**: **Keep bright** (Paragraph or Sentence), **Dimmed text opacity** (a slider from 0.1 to 0.6 in steps of 0.05, default 0.35, with the value shown beside it; the arrow keys step it and Home and End go to the ends), and whether to hide the toolbar (on by default), the sidebar or the footer.
- **Prose check options.** Settings > Writing > **Prose check** remembers which **Rules** are on (Repeated words, Possible passive voice, Filler words and Long sentences by default; Adverbs ending in -ly, Common clichés and Repeated sentence openers off), the **Long sentence threshold** (default 40 words), and ignored words for every project and for this project. Repeated sentence openers are compared within one paragraph only.
- **Language views.** The Prose check popover has a **Views** tab: **Common words** (top 30), **Repeated phrases** (two to four words used three or more times) and **Sentence lengths** (one bar per sentence; arrow keys move between them and each shows its word count). They cover the open section and are never saved.

### Find and replace

- **In a section.** Cmd+F opens the find bar ("Find in this section"); Cmd+G and Cmd+Shift+G go to the next and previous match, Cmd+Option+F opens it with **Replace with**. Buttons: Match case, Whole word, Replace, Replace one and Replace all (one Undo step). Every match is highlighted, the current one in the accent colour.
- **Across the project.** Cmd+K or the sidebar's **Find in project** box lists matching sections with counts; click one to open it with the find bar ready. **Edit > Replace in project...** opens a dialog with Match case, Whole word, **Titles too** and a live count; **Replace all** takes a safety snapshot first and offers Undo. It skips some text (see [Limitations](limitations.md)).

### Sections and the sidebar

- **Split and merge.** **Split section at cursor** and **Merge with next section** are in the Edit menu and the palette. Split needs a plain cursor, not at the very start or end; merge needs the next section in the same header. Both take a snapshot and can be undone.
- **Duplicate.** Right-click a section or fragment and choose **Duplicate**; the copy, "<title> copy", goes after it.
- **Several rows at once.** In Manuscript, Shift-click selects a range and Cmd+Shift-click adds or removes one row (Shift+Enter from the keyboard). Right-click the selection to move it to another header or delete it in one step with one Undo, or drag it. Escape in the sidebar clears the selection; plain Cmd-click still opens beside.
- **Three panes.** With two panes open, Open beside adds a third on the right only if every pane would be at least 420 px wide (see Open beside above). At that width each pane's text is about 220 px wide at the default margins (see [Limitations](limitations.md)).
- **Bottom rows.** Read, Comments, History and Settings can be dragged into another order, or moved with Option+Up or Option+Down or their right-click Move up and Move down. The order is kept per project.

### Undo

Deleting a section, several sections, a header, a source or a text-only footnote shows a notice with **Undo**. Cmd+Z takes back the most recent project change while nothing newer has happened: those deletes, ruler drags and ruler keys, margin, paper-size and Page setup changes (Page numbers, Page header text as one step per burst of typing, Different first page, Page number position), bottom-row moves, split, merge, duplicate and Replace in project. It keeps the last 20. Switching Page view and zooming are not undo steps. Shift+Cmd+Z does not redo ruler, margin, paper-size or Page setup changes, because the app has no project-level redo. Deleting a project goes to Recently deleted instead.

### Projects page

- **Your own columns.** Right-click the header row and choose **Add column…**: give it a name and a kind (Text, Choice, Date or Tags). Click a header to sort by it, or use the **Sort** menu, which also sets the direction, folders on top or mixed, and **Exact dates** or **Relative dates**. Each column has a filter box; **Clear all filters** removes them. Drag a column's edge to set its width and drag the column (or Alt+Arrow) to move it.
- **Search inside every project.** Typing in **Search projects** filters titles and adds an **In the text** list of matching sections, grouped by project; click a hit to open that section with the find bar.
- **Peek.** Press Space on a focused project to peek at it without opening it; Space or Escape closes the peek.
- **Several rows at once.** Cmd-click adds a row, Shift-click selects a range, Shift+Space works from the keyboard. Right-click the selection for **Move to folder…** and **Move N to Recently deleted** (one notice, one Undo).
- **Duplicate project.** Right-click a project and choose **Duplicate**; the copy goes after it in the same folder with its column values.

### Recently deleted

**Move to Recently deleted** sets a project aside; it never erases it. The Projects page then shows a **Recently deleted (n)** row that opens a list with each project's name, when it was deleted and its words, and its **Restore** and **Delete now** buttons. **Delete now** asks first, in its row: **Delete** hands the project to the Mac's Trash at once; **Cancel** or Escape leaves it. Settings > Storage > **Keep in Recently deleted for** is 30 days by default (Never, 7, 30 or 90 days); after that the project is handed to the Mac's Trash the next time the app starts. Projects deleted before this build are counted too: they go to the Mac's Trash 30 days after the new build first runs. **Never** keeps them.

### Templates and defaults for new projects

- **Templates.** Settings > Writing > **Templates** (with a project open): choose a template, then **Save template...** to write a `.pwtemplate` file, or **Load a template...**. **Save current project as reusable template**, in the same block, keeps the section titles and document settings for the Start new project menu.
- **Defaults.** Settings > General > **My setup** > **New projects**: **Use this project's settings** (its page and export settings), or **Clear**. Blank projects then start with those settings.

### Backups and the Saved mark

- **Automatic backups.** Settings > Storage > **Backups**: choose a folder (**Choose...**), then **Back up now**, **Show in Finder**, and **Keep backups** (5, 10 or 30; default 10). An open project is backed up when it has none from the last 24 hours, when its tab closes, and on quit if it changed. Each backup is a dated folder holding the project file, the images and PDFs, and readable `manuscript.txt` and `fragments.txt` copies.
- **Health popover.** Click **Saved** at the bottom of the page: it shows the last save, the storage check, the last safety copy, whether the readable copy is up to date and the last backup, with **Show in Finder**.

### History time slider

Sidebar **History** > **Recovery history**: slide through your automatic saves. Each position shows that state read-only with its date and time; **Compare** and **Restore this** sit below. Moving the slider never changes the open project.

### Research

- **Saved web-page copy.** Looking up a web address keeps a readable copy of the page with the source once the project saves. The source shows "Saved copy -- <date>" with **Open saved copy**; the page itself is never shown, only its text.
- **Citation check.** Before an export, a **Check citations before export** dialog lists missing page numbers, incomplete sources, uncited sources and broken footnote links, with **Go to citation**, **Export anyway** and **Cancel**. It appears only when there is something to report.
- **RIS and EndNote.** Research > Sources > **Import file** takes CSL JSON, BibTeX, RIS (`.ris`), EndNote tagged text (`.enw`) and EndNote XML (`.xml`), up to 5 MB, through the import review.
- **PDF details.** Attaching a PDF to a source fills empty fields (title, authors, DOI, year) from the PDF's own properties and offers a DOI lookup.
- **Sources from this folder.** Research > **From this folder** lists sources from the other projects in the same Projects-page folder; **Add to this project** copies one in (without its PDF or saved page copy).

### On the Mac

- **Updates.** Settings > General > **Updates** > **Check for updates** asks GitHub for the latest release; if there is one, **What changed** shows its notes and **Open the download page** opens it. Nothing is checked unless you press the button. After an update, a "What's new in Writing Software" note shows once for that version; **What's new**, beside Check for updates, shows it again at any time.
- **Dock icon.** Settings > Appearance > **App icon** > **Dock icon**: Default, Dark, Cream, Blue or Green.
- **Open Recent and the Dock list.** File > **Open Recent** lists up to eight projects, with **Clear Menu**; right-click the Dock icon for the same list.
- **Window position.** The window opens where you left it, at the same size, kept on a screen that is still connected. Full screen is not restored.
- **Links.** Right-click a project (Projects page) or a section (sidebar) and choose **Copy Link** for a `personalword://` link that opens it, for example from the Shortcuts app or a note. It works in the built Mac app only.

## Where your writing lives

Each project is stored in its own folder in your Mac's application-data area, under the name `com.folio.writing`. In **Settings > Storage**, choose **Show path** next to Storage location to see the exact folder. Each folder holds a SQLite database, which is the real copy, plus readable JSON and plain-text copies.

To back up, quit the app and copy the whole project folder somewhere else. The app uses the internet only when you choose **Look up** for a citation or press **Check for updates** (which asks GitHub for the latest release details). Look up sends the DOI or ISBN you entered to Crossref or Open Library (a PubMed or PMC link or PMID goes to NCBI, which may then lead to Crossref), or fetches the web page you named. A DOI found in that page’s metadata may trigger a follow-up request to Crossref. The optional Zotero refresh (off by default) talks only to Zotero on your own Mac.

## Beta status

Version 0.1.1, under the app's earlier name, was the **beta**. Gate D passed automated acceptance, and on 2026-10-25 the owner confirmed personally completing all nine real-use checks successfully. Those owner gates are VERIFIED by owner report. See the [owner results](agent-work/2026-10-24-team-reconciliation/OWNER_TEST_RESULTS.md) for the confirmation and its scope, and the [validation record](validation.md) for automated counts, run IDs and binary hashes.

The nine checks covered keyboard editing and comment navigation, blocked-close retry, recovered images, pre-restore safety copies, Microsoft Word rendering, Apple silicon, VoiceOver and input methods, a long writing session, and native WebKit light/dark visuals. See the [roadmap](../ROADMAP.md) for future work.

