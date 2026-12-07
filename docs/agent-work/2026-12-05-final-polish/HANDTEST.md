# Writing Software hand-test sheet (final polish round, 0.5.0)

**Build:** `Writing Software.app` from the final gate (FP43). The coordinator names the exact path when the build is ready. Status of everything below stays CLAIMED until you confirm a line in real use. Your report outranks any passing check.

**How to read a line:** do the thing, look for the result, and write what you saw after the "Result:" mark. Leave it blank if you did not try it. "(old N)" means the line is a rewrite of line N in the old sheet (`docs/agent-work/2026-12-01-make-it-yours/HANDTEST.md`), whose expected result changed.

**Be safe:** use throwaway test projects for every line that deletes, restores, merges, imports or replaces. Do not use real writing for those.

## 0. First launch (do this first)

0. Open `Writing Software.app` for the first time. Check that your projects, your look, your font, your sidebar width and your shortcuts are all as you left them in Personal Word. If any is missing or different: STOP, quit, and say so. The old app still has them. Result: ____

## 1. Old lines whose expected result changed

[old 9] The "start where you stopped" choice is gone. Settings > General > Launch now has two choices only (Projects page, Open tabs). Quit and reopen with each: Projects page opens the Projects page; Open tabs brings back your tabs. No "Resume" choice anywhere. Result: ____

[old 10] Open Settings (Cmd+comma). It is now one popover, the same on the Projects page and inside a project, with six tabs: General, Appearance, Writing, Shortcuts, Goals, Storage (no Page tab, no Sidebar tab). Search box works. Only per-project rows show a mark, and the mark reads "This project" (there is no "Every project" mark). Each row has its own reset; "Reset all" says "All settings reset." with Undo. Result: ____

[old 14] Settings > Writing > Dimmed text opacity: a flat 1 px line with a square thumb and no fill. Arrow keys, Home and End move it. Check light and dark. This row has no mark (it applies to every project; the old "Every project" mark is gone). Result: ____

[old 17] Settings > Appearance > Caret and selection (these rows moved here from Writing). Before you choose a colour the swatch shows the colour actually in use, not black. Caret colour and Selection colour are each a Default / Custom dropdown with a small swatch. Result: ____

[old 20] Typeface moved: Settings > Writing > "This document" > Type (no Page tab now). "On-screen typeface" and "Document typeface" are separate: changing On screen changes the editor only; changing Document typeface changes the export only, and the note says what Word and PDF will do. Result: ____

[old 22] In a project, the Export button opens a small popover under it (not Settings). There is no "Export settings..." jump. The popover holds Font size, Line spacing, First-line indent and Include bibliography, then the export formats and Preview PDF. The exported typeface is in Settings > Writing > This document > Type, and the margins are in the toolbar's Page setup panel, not in the popover. Result: ____

[old 27] Settings > Shortcuts: give Bold another key; Format > Bold shows it at once. The list is shorter now (the four Align, text colour, highlight and the two clear actions are not listed) and the groups start folded. Click a group heading to open it; searching opens every matching group. Result: ____

[old 33] Toolbar groups: reorder and hide a group. (The "Selection bar" half is removed; there is no Toolbar mode row now. See part 4.) The toolbar is always the full bar. Result: ____

[old 44] Caret colour, selection colour and current-line highlight: caret and selection are in Appearance > Caret and selection; current line stays in Writing. Each change shows in the editor. Result: ____

[old 45] Save a look, template, key set. (a) Load back a look whose name is already taken (for example the saved Default): the loaded look gets a free name ("Default 2"), the note says so, and nothing is overwritten. (b) A custom look can be deleted: choose it, press "Delete this look", the app switches to Default and shows "Deleted the look ..." with Undo; Undo brings it back and chooses it. Do this once from the Projects-page Settings and once inside a project. (c) Default file names now read "Writing Software Setup.pwsetup" and "Writing Software Key Set.pwkeys". Result: ____

[old 46] Move to Recently deleted. On the Projects page remove a throwaway project: the notice says "Moved to Recently deleted" with Undo; Undo brings it back with sections and History. Result: ____

[old 47] Close with unsaved typing. Open a test project, type a sentence, at once go to Projects, right-click it, "Move to Recently deleted". The tab disappears and the notice stays "Moved to Recently deleted" with Undo (it must NOT turn into "Automatic backup ... failed"). Undo, reopen: the sentence is there. Then leave that project and wait: backups still run for it afterwards. Result: ____

[old 48] Open "Recently deleted (n)" on the Projects page. A dialog opens with a title, date and words per row; Restore returns the whole project with its history and the count updates. Result: ____

[old 49] Right-click a project: the item reads "Move to Recently deleted" (not "Trash"). "Delete now" is in the Recently deleted dialog. Result: ____

[old 50] In Recently deleted, press "Delete now" on a test project. In Finder's Trash look for a folder named "<id>.deleted". Drag it back into the projects folder without ".deleted" to recover it. Test project only. Result: ____

[old 51] Settings > Storage > "Keep in Recently deleted for": Never, 7, 30 (default), 90 days. A project goes to the Mac's Trash only after that many days. Just check the four choices unless Recently deleted holds only test projects. Result: ____

[old 52] Skip unless you have a test project older than the keep time: quit and reopen, it goes to the Mac's Trash and the "Recently deleted (n)" count is right without opening the dialog. Note: the 12 older projects set aside before the update are due to move to the Mac's Trash around 2027-01-03. Result: ____

[old 63] Card view is gone from the sidebar. There is no Card/List button under any heading, a project saved with cards opens as a list, and section synopsis and status are still there. (Do not test card picks.) Result: ____

[old 64] Bottom rows (Read, Comments, History, Settings): drag to reorder; the order sticks. With floating mode on, the rows sit at the bottom corner like the docked sidebar, and the footer text starts to the right of them (no overprinting at 1280 and 1600 wide). Result: ____

[old 65] Alignment is now ONE "Align" dropdown in the toolbar (not four icons). It opens a menu with left, centre, right, justify; the trigger icon follows the paragraph; Arrow keys move, Home and End jump, Tab closes, Escape closes. Inside More the names line up with the other More rows. Highlighter and text colour work as before. Result: ____

[old 85] Backup on quit, rule as built: a project is backed up when it is opened (if none exists or the newest is a day old), when its tab is closed, and on quit ONLY IF the newest backup is over an hour old and the project changed since. Settings > Storage: pick a new empty test folder, keep 10. Open a project, edit it, wait an hour (or use a project whose last backup is old), press Cmd+Q: a new dated folder appears. Result: ____

[old 86] Same folder: quit again within an hour of the last backup with a new edit: no new dated folder. Open and quit with no typing: no new folder. After an hour with an edit: a new one. Result: ____

[old 87] Two projects. Edit A, switch to B, edit B, wait for "Saved". Quit after more than an hour since each one's last backup: both get a new dated folder. Closing the window with the red button counts as quitting: after an hour with an edit it makes one, within the hour none (that is the rule, not a fault). Closing a project's tab always makes one. Result: ____

[old 118] Settings > General (About / updates) block: "Check for updates" works with a "what changed" disclosure. Open What's new: it shows a short Highlights list (seven lines), then the full list, a "Full change log" button beside Close, and focus starts on Close (Return closes it). It shows once per version. Result: ____

[old 127] Settings > Writing > This document > Type (the Export popover no longer has a typeface): open the "Document typeface" list. Sans reads "Sans (Arial in Word, Noto Sans in PDF)"; the "On-screen typeface" Sans reads "Sans (the interface font)". The Document typeface row shows its whole value at 900 and 1280 wide, not cut off. Result: ____

## 2. What changed in this round (one line per visible change)

2.1 Logo and icon. The Dock icon is the new navy mark (W with an S). The top-left logo on the Projects page is the small mark in letters only; it reads "Writing Software" to VoiceOver. Light and dark. Result: ____
2.2 Product name. "Personal Word" appears nowhere you can read: menus (app menu, About, Hide, Quit), the new-project dialog eyebrow, Settings update block, What's new, window title. The one place it should appear is What's new's first Highlights line, which says the app was renamed. Result: ____
2.3 Four open looks (FP03). Open `docs/agent-work/2026-12-05-final-polish/options/NOTES.md` and its 16 pictures. Pick or confirm your four answers if you have not. Result: ____
2.4 Undo after deleting. Delete a section from the sidebar (right-click > Delete), press Cmd+Z without clicking in the editor: the section returns. Also after clicking another row, and after Duplicate. Result: ____
2.5 Find and Replace all. Cmd+F, type a replacement, click Replace all, press Cmd+Z with the cursor left wherever the click put it: only the replace is undone. Then type one letter in the Replace box and press Cmd+Z: only that letter goes. Result: ____
2.6 Shortcuts note. Settings > Shortcuts, short window, press "Load key set...": "Loaded N shortcut." sits right under the Load/Save buttons. Result: ____
2.7 Escape on the Projects page. Pick two rows, click the page header, press Escape: the picks clear. Result: ____
2.8 Smart quotes and Selection bar are removed. Settings > Writing has no Typing group and no Toolbar mode row. Typing a straight quote and a double hyphen still turns smart. Result: ____
2.9 Looks. Load a look file whose name already exists: it gets a new name (see old 45). Delete a custom look from Settings in the Projects page: the Undo button is reachable inside the dialog. Result: ____
2.10 Native file picker. Projects page > Settings: General "Load a setup", "Load a look...", Appearance "Add font", Shortcuts "Save/Load key set" each open an app file chooser (one line each, no "Choose File" box). Result: ____
2.11 Three lists line up. Settings > Writing > Footer items, the toolbar customise list and Prose check rules: same row look, tight pitch, no "Show" word on the toolbar list. Drag from the name, from the empty part of a row and from the dots: the row moves. A plain click on the name still toggles the box. Result: ____
2.12 Dialogs. Every dialog has the same X at the top right, in three widths; What's new has its button at the right; Settings is the same 560 px wide where it used to be. Result: ____
2.13 Quiet scrolling. Scroll the Settings dialog, a long right-click menu and the command palette: no grey bar. Writing page, Read, Bibliography and the Projects list still show the bar. Result: ____
2.14 System font. A fresh start shows the system font everywhere except the logo. Settings > Appearance > Interface font > Futura sticks after a restart. An install that still had Futura saved switches to System once. Result: ____
2.15 Right-click menus. Right-click a manuscript section in a tall window: the whole menu shows with no scroll bar. Shrink the window to about 600 px tall and right-click mid-sidebar: the menu starts just under the tab strip with "Open" fully visible. Right-click a project on the Projects page in a short window: not squeezed. A list longer than 320 px (for example Settings > Appearance > Interface font, which lists your Mac's fonts) stops at 320 px and scrolls; the toolbar Font family list is shorter than that. Result: ____
2.16 Settings as one popover. Open Settings over a project: your caret and scroll are kept; the X stays put while a tab scrolls; Escape returns focus to the button that opened Settings. Result: ____
2.17 Shortcuts groups. Group headings are bold buttons; hover and Tab show them; the folded groups open and fold; the filter field is not tall. Result: ____
2.18 Export popover. Click Export: a popover under the button, right edges aligned. Change line spacing and font size. "Preview PDF" opens a dialog. Result: ____
2.19 Settings rows. General > My setup is two rows ("Setup", "New projects"); the Ignored words box shows all of 60 typed letters; Appearance > Caret and selection group; the typeface rows read whole at 900 wide. Result: ____
2.20 Projects-page custom columns. Add a text column. The header word and the values start at the same left edge; no grey underline under values; clicking a value shows a caret and focus ring. Result: ____
2.21 Versions as pages. History panel > click a version: the pages replace the manuscript in the main area; Back returns; Restore restores at once (no question) after a safety snapshot; check the snapshot appears in History. Try a narrow window too. The sidebar shows no version list. Result: ____
2.22 Recently deleted. On the Projects page move three test projects to Recently deleted, then open "Recently deleted (3)": the columns line up, Restore and Delete now align. Result: ____
2.23 Floating bottom rows and headings. Floating on, wide window: bottom rows at the bottom corner as in the docked sidebar; open Research and Versions beside the sidebar: same heading size and line. "Settings" bottom-left and "Section page 1 of 1" to its right, not printed over each other (1280 and 1600 wide). Result: ____
2.24 Fragments. Open the Fragments panel: all closed, each shows a title and a grey one-line preview. Click a title or chevron, or press Enter on the title: only that one opens. Result: ____
2.25 Prose check issues. Open Prose check with several issues: flat rows with a thin line between, "Dismiss once" at the right. With a long document (40+ issues) the list stops above the window bottom and scrolls quietly; at a narrow window (Prose check inside More) More scrolls to the last issue. Result: ____
2.26 Research rail. Research panel with many sources: short lines at the right edge, the current one in the accent, click jumps; narrow panel text keeps clear of the rail. Open "From this folder" with several rows. Result: ____
2.27 Note peek. Wide window: rest the pointer on a footnote number for about a third of a second: a peek shows the note in the margin. Read view too. "Peek at note" in the palette with the caret by a number. Result: ____
2.28 Card view picks and styles. Heading rows show only [+] and the chevron; Manuscript, Fragments and Research are plain lists. The old Selection-bar styles are gone (nothing odd on selection). Result: ____
2.29 Settings tabs (FP31). Writing ends with a "This document" group under three small headings (Type, Page numbers and notes, Contents). Appearance has Theme rows inside the Look group and a "Sidebar" group with the "Bottom rows" block right after it. Opening a Page or Sidebar link lands in the right place. Result: ____
2.30 What's new text. 0.5.0 Highlights list reads in order: new name and icon; Settings popover; Export popover; note peek; versions as pages; Recently deleted; system font. Result: ____

## 2b. Extra lines from the coordinator

2b.1 With a saved version showing as pages, the command palette cannot open (intended). Check it feels right, not stuck. Result: ____
2b.2 Read view with floating mode on: the footer text clears the bottom rows. Also note (floating, any view): the footer's thin top line runs the full width, so "Settings" sits inside the footer band under that line. Note whether it bothers you. Result: ____
2b.3 The note peek shows only in windows at least 1470 px wide with the sidebar docked, or about 1200 px with it hidden. Try a narrower window: no peek, nothing broken. Result: ____
2b.4 Turn VoiceOver on, open Settings > Shortcuts and press "Load key set..." and load a key set file (the status line is empty until then): VoiceOver reads "Loaded N shortcuts." when the line first appears. Result: ____
2b.5 Projects-page custom columns read from the left (headers used to sit to the right), with about 8 px after Edited; date and choice cells no longer have a boxed border; empty text cells show no mark until hovered or focused. Note whether any of it bothers you. Result: ____
2b.6 In Recently deleted the "Words" heading sits about 13 px right of its numbers. Note whether it bothers you. Result: ____
2b.7 In the Export popover the Font size value sits about 8 px left of the Line spacing value. Note whether it bothers you. Result: ____
2b.8 In dark mode, a Custom caret colour swatch near black is hard to see on the dark dialog. Note whether it bothers you. Result: ____
2b.9 At 900 to 1280 wide, Prose check sits inside More; it scrolls inside More's own scroll and its rows wrap to three lines. Note whether it is readable. Result: ____
2b.10 Menus, popovers and dialogs hide their scroll bar with no fade at the cut edge. Note whether you want a fade. Result: ____
2b.11 The System font shows for Sans documents on screen (exports still Arial in Word, Noto Sans in PDF), and the toolbar Font family list has a "System" row. Result: ____
2b.12 A long list may open upward even when 320 px would fit below it. Settings > Appearance: scroll until the Interface font row sits a little below the middle of the window and open its list (long in the real app, because it lists your Mac's fonts). Note whether it opens upward, and if you ever see another list do that, note where. Result: ____
2b.13 Settings > Shortcuts: click a group heading while searching; this changes which groups are saved as open. Note whether it surprises you. Result: ____
2b.14 In a project the Settings dialog has one heading, "Settings" (the page's old "Project settings" heading is no longer drawn). Result: ____

## 3. Retests (in the review's order)

3.1 Import half of line 123. Duplicate a test project, then import an exported copy while the original still exists. Open the same section in both tabs (also in split view, and with a late image insert): each keeps its own text. Test projects only. Result: ____
3.2 Fast quit, lines 1 and 122. By hand, press Cmd+Q within a blink of the last typed key (do not wait). Reopen: the word is there, no "Recovered pending edits" notice. Then type in A, switch to B at once, type in B, quit: A's last edit saved. Result: ____
3.3 Merged cells, line 70. In a test project insert a table, merge two side-by-side cells, widen a column by dragging its border, quit and reopen: the merged cell and width are kept. Result: ____
3.4 Print, line 31. File > Print in a project: does a PDF open in Preview? Say whether Preview showed its own Open chooser first. Result: ____
3.5 Cmd+End and Cmd+Down, line 82. In a long section try Cmd+Down (Mac "end of document") and Cmd+End: where does the cursor go? Result: ____
3.6 Line 60, sidebar half. Pick several sidebar rows with the cursor in the editor, press Escape; then pick rows with the cursor in the project search box and press Escape. Say which clear. (The Projects-page half was reproduced and fixed by FP15: see 2.7.) Result: ____
3.7 Line 45c (reproduced and fixed by FP15). Settings > Shortcuts in a window about 700 px tall, "Load key set...": the "Loaded N shortcuts." line shows right under the buttons, on screen (the same check as 2.6). Result: ____
3.8 Move to Recently deleted failing backup. Move a project out with unsaved typing, several times. Does an error ever replace the Undo notice? (Last round it did.) Result: ____
3.9 Cmd+Z after Replace all in WebKit. Click Replace all, then without clicking anywhere press Cmd+Z. Did it undo the replace? (The test could only check this in a browser.) Result: ____
3.10 Footer drag, line 18. Drag "Page count" in Settings > Writing > Footer items by hand once from its name and once from the empty part of the row. Result: ____
3.11 History restore, line 90. In a test project restore an old version: "Before restoring" snapshot appears. Result: ____
3.12 Citation after a block quote (line 74) and comments on identical passages (line 75) were "not reproduced" last time. Try each once. Result: ____

## 4. Do not retest

- Old 63's card-view picks (card view is gone).
- The Selection-bar half of old 33 (removed).
- Old 9's start-where-you-stopped checkbox as written (the choice is removed).
- Old lines 119-121 (need a special build).
