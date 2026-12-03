# Wave 2: what is still owed (from the task notes, read 2026-12-02)
Notes folder: docs/agent-work/2026-12-01-make-it-yours/notes/. Bracket = source file. "(check)" = unsure if later done.
Items marked "(inferred)" are not in the notes as a hand test; I wrote them from the feature.

## 1. Hand tests for the owner (things only provable in the built Mac app)

History slider
- [MY45b] Slide the thumb on the History strip: it looks crisp on a Retina screen (square 12 px thumb, 1 px line, no fill).
- [MY45b] Tab onto the slider: a focus ring shows whole around the strip; mouse-click the strip: say whether WebKit draws a ring on click.
- [MY45b] Light mode: the thin rule and tick marks are visible enough (they are faint by design). Dark mode: same check.
- [MY45b] Drag with trackpad, and click on the rule: it jumps to the nearest save; the open section's text does not change while sliding; "Restore this" makes a "Before restoring" snapshot.
- [MY45b] VoiceOver reads the date and time of the state.

Find and replace
- [MY46] In a section press Cmd+F, Cmd+G, Shift+Cmd+G, Option+Cmd+F: the bar opens or steps. If the Mac swallows a key, rebind it in Settings > Shortcuts.
- [MY46] Edit menu lists only Find, Find next, Find previous, Find and replace (and Find in project); check Cmd+G is not also given to another action.
- [MY46] Hover and Tab onto the bar's icons: they grow 25 percent (off under Reduce Motion). (inferred)

Sidebar multi-select
- [MY47] Shift-click a range, Shift+Cmd-click to remove one, Escape clears; Cmd-click still opens beside; rows turn the accent colour with no fill, in Plain and Color, light and dark.
- [MY47] Drag a selected block: it moves together. Right-click, "Move to header", "Delete n sections": one "Before deleting n sections" snapshot, one Undo notice that brings back all.
- [MY47] Card view: open one section, Shift+Cmd-click three empty cards top-down: all three turn accent, none opens Synopsis/Notes, nothing jumps. Tab onto a card: its details still show.
- [MY47] Caret in the editor, Shift-click two rows, press Escape: picks stay; then click the open row: picks clear.
- [MY47] With only the Manuscript header, Shift-click two rows, right-click one: normal one-row menu opens and the other row's colour clears. (may be unreachable now that delete-many exists; check)

Projects page
- [MY48] Show Trash (menu, palette, or Trash row) opens ONE Trash window; Restore and Delete now update the row count. The browser test faked the Mac Trash, so real native Trash is unproven.
- [MY48] Select a row and press Space: Peek opens, Space/Escape closes; square corners, padded text. Type a filter, then a letter and Backspace fast: results come back, not stuck on "Searching...".
- [MY48] Search shows at most 100 results and says so. (inferred)

Research panel
- [MY49b] Folder with 3 projects, damage one project's project.sqlite3 (a copy of a test project): the "From this folder" tab lists the other two's sources and shows "Could not read: <title or id>" once.
- [MY49] Import a real .ris and .enw file (Zotero/EndNote), attach a PDF and use "Look up DOI": year fills only from a real publication date. (inferred)
- [MY45w] Look up a web page, then "Open saved copy"; start a lookup and switch project before it answers: nothing lands in the other project. (inferred)

Read and Word import
- [MY45w] Turn on Settings > Table of contents: Read shows a Contents list (paged and continuous), links in text colour, anchors scroll. (inferred)
- [MY50] Import a real Word file with colours, highlights, merged cells, a caption, content controls and a TOC: words kept, nothing lost silently (see limitations in section 2). (inferred)

Page footer and Word export
- [MY51] Export .docx with "page 3 of 12", open in real Word, check the footer; press F9 if blank (Word counts pages with a PAGEREF field, never run in real Word).
- [MY51] Front matter set: roman numbers (i, ii) in front section, "page X of Y" in the body; footer text bottom-left, number bottom-right, footer text cut at 40 percent of the line. (inferred)

Long footnotes
- [MY52] Export a PDF with a 900-word footnote: every word once, in order, no "too long" error. Only unit-tested; slow on a busy Mac. (inferred)

Language views
- [MY53] Prose check > Views tab: word counts, repeated phrases, sentence bars (48 px tall, 6 px wide); click a bar selects that sentence in the editor. (inferred)

Open Recent, window position, Dock menu
- [MY54] Open 3 projects, File > Open Recent lists them newest first; click the oldest, it opens and moves to top; rename shows the new title next time.
- [MY54] Trash a listed project, go to another project and back to Projects (or click its row): "no longer in your list", nothing opens, row gone. Nine projects: only eight listed.
- [MY54] Clear Menu empties the list and leaves every project; with nothing recent it is dimmed. A project titled "Tom & Jerry" shows one "&".
- [MY54] Drag window to bottom-left, resize, Cmd+Q (wait half a second after last move), reopen: same size and place; three relaunches in a row: height does not grow by about 28 pt.
- [MY54] Window on a second monitor, quit, unplug it, reopen: opens on remaining screen. Full screen, quit, reopen: earlier windowed size.
- [MY54b] Right-click Dock icon after opening two projects: they are listed newest first; click one: window comes forward (even if minimised) and the project opens. If the list is missing, tao's delegate class differs.
- [MY54b] Launch: window appears at saved size and place with no jump; no saved place: default size. Break the page in a test copy: window still appears after about 1.5 s. Launch must NOT show a doubled startup (the one unverifiable risk).
- [MY54b] Clear Menu in File also empties the Dock list (check after a moment).

Saving and switching projects
- [MY21f] Type in project A, switch to B within a moment, type in B, reload both: A's last edit is on disk, no "Recovered pending edits" notice. (inferred)
- [MY21f] Trade-off to feel: if a project you just left keeps failing to save, switching, closing tabs, deleting, snapshots and quit all stop until it saves (edit stays in the journal).

Duplicate / import overwrite fix
- [MY21e] Duplicate a project, open the same section in both tabs, edit one, switch tabs and type: each keeps its own text (also in split view and with a late image insert). (inferred)
- [MY21e] The owner's INSTALLED v0.3.0 build (2814f80) still has the hole: exporting a project and importing it while the original exists, both open on the same section, can overwrite writing. Only a rebuilt app closes it.
- [MY45w] The installed build also lets a lookup that answers after a project switch replace the other project's research. Recovery: open the project, Versions, "Recovery history", open the state just before the lookup, "Restore this version".

## 2. Lines owed to docs/limitations.md and other documents (for task T413)

docs/limitations.md
- [MY45w] "A web lookup's saved page copy is kept only after the source is saved; if the source is deleted while the copy is being stored, the copy stays unused in the project's storage."
- [MY45w] "A lookup or PDF attachment still running when you close the Research panel or open another project is dropped: nothing is written; run it again."
- [MY21f] Save trade-off (no exact sentence): if a project you just left keeps failing to save, every flush throws, and switching, closing tabs, deletes, snapshots and quit stop until it saves; the edit stays in the journal.
- [MY50b] Word import (no exact sentence): endnotes are not imported; content controls still showing Word's prompt are skipped; tabs become a space (leading tabs dropped); a picture inside a link imports without the link.
- [MY50] Word import (inferred from review): nested tables inside a cell import as plain paragraphs with a warning; Word text colours import only as the app's named swatches by hue; grey/black/white give no colour; Word "Orange" FFC000 imports as yellow.
- [MY51] "With front matter or the Chicago template, 'page X of Y' in Word counts up to the last body paragraph; native endnotes set after it (Notes at end, continuous numbering) are not counted, so Y is short by the endnote pages. The PDF counts them. Not checked in real Word."
- [MY51] Roman numerals show in PDF and Word only, not in Page view; page view's "of Y" counts the pages of the section shown. (check)
- [MY52] PDF: a note too long for a page is split across pages; two near-page notes cited on one line still fail with "A footnote is too long to fit on one PDF page" (use DOCX). Also the page before the citing line may end early.
- [MY54] Window jump at launch: placement now happens before the window shows, but a page that takes over 1.5 s to load may still show a late move. (inferred)
- [MY47] Escape clears sidebar picks only when focus is in the sidebar (caret in editor: picks stay until a plain click on the open row).
- [MY53] Language views figures can lag a second or two behind typing in a very long section. (inferred)

docs/design-system.md
- [MY53] Sentence bars are 6 px wide, narrower than the 24 px hit rule (owner answer 32 accepted a written exception for data bars; keyboard path and word-count hover exist). Record the exception if not yet written (check).
- [MY47] Multi-selected sidebar rows are marked by accent colour only, regular weight, no fill (decision 17 / owner answer). Confirm it is recorded (check).
- [MY46] Edit menu rule: find-bar-only actions stay out of the Mac menu (skip list in menuModel.ts, owner decision 33) (check).
- [MY25c/MY25d] Toolbar fold order (owner answer 26): Headings, Text colour, Alignment, Page view, then older groups. Record in design-system/user guide if it lists the order (check).

docs/architecture.md and docs/user-guide.md
- [MY54b] architecture.md: new src-tauri/src/dock.rs (Dock list, show-fallback thread; window starts hidden "visible": false) and the Rust delegate patch beside quit.rs. (inferred)
- [MY49b] architecture.md: folder_sources now returns {projects, skipped}; damaged siblings are named, not fatal. (inferred)
- [MY51] user-guide/architecture: page footer text, "page X of Y", front-matter end live in documentSettings (pageFooterText, pageNumberStyle "n"|"n-of-total", frontMatterEnd), setting ids stay page.*; a template's frontMatterEnd names a section id so new projects from it get no front matter (reviewer asked for one line).
- [MY46] user-guide: find and replace keys and yieldsKey (a saved key beats Find's default). (inferred)
- No notes file names user-guide.md directly; these are my inference.

## 3. Follow-up code work not done (not blocking wave 2)
Risk to writing
- [MY21e] New section ids for duplicates and imports (src/organization/duplicate.ts 93-112; App.tsx importProject ~1711-1725): shared ids are safe only because of the Writer key and project-id guards. Reviewer: schedule next wave, not urgent. Risk-to-writing class if more shared-id bugs appear.
- [MY21e] extract() in App.tsx ~1430 still has no project-id check (sync, tiny window between enter() and editor commit). Reviewer: minor.
- [MY21f] save-queue.ts:188-192 and drain ~259, 270-276: open(id) replaces the slot even if that project is in flight; next save uses an older base revision. Harmless natively (sends more entries); minor.
- [MY45w] onInsertImage (App.tsx ~526-545) and showVersions/snapshot setVersions after await (~1570-1576, ~2452): display-only or safe since Writers remount; reviewer: fine as is.
- [GATE2a] closeHistory only added to Replace; Block quote (Cmd+Shift+B), Heading 1/2 (Cmd+Alt+1/2) in src/actions/defs/format.ts:19-22 and paste right after typing can join the typing's undo step if done under 500 ms (Redo restores). Optional; minor.
Visible
- [MY47] Move to / drag of a selection make n mutates (n revisions, no Undo). Wanted: onMoveMany/onReorderMany in ProjectSidebar, one mutate with undo:true. Visible; follow-up.
- [MY47] aria-selected on a button is not exposed; no aria-multiselectable. Row-menu labels typed in the sidebar, not in src/actions/defs. Minor.
- [MY48] src/app/overlays/TrashSweep.tsx:22: send "personal-word:trash-changed" after sweepTrash resolves, so the Projects page Trash row recounts. Visible, minor.
- [MY48] SearchResults: one frame may paint the previous query's hits when the debounce fires (setLoading(true) beside setNormalized). Minor.
- [MY51] Reset link missing on the "Page footer text" row; PageLabels.tsx imports "../export/pageLabel" on two lines; 40 percent cap needs page numbers on (header text alone at bottom can run under footer text, page view and PDF). Minor/visible.
- [MY45w] ResearchPanel.tsx: "Open saved copy" button centred on its own line and monospace copy look; FolderSources fixed. Minor.
- [MY45w] Optional "PDF details added" status shows in the other project's panel after a tab switch (message only). Minor.
- [MY53] Sentence strip wraps into several rows on long sections; 900x700 More panel is a nested scroll. Minor.
- [MY54] pruneToSaved announces on every Projects visit (one coalesced rebuild). Minor.
- [MY49] researchDropProblem / RESEARCH_IMPORT_EXTENSIONS have no caller; Rust refusal text dropped.rs:22 lists research types though only writing route uses it. Follow-up when a research drop route exists. Minor.
- [MY49] .enw: continuation lines of multi-line %X/%T dropped; bare %0 / old Mac CR line endings not read; after a failed DOI lookup the "Look up DOI" button is gone. Also useLookup.ts: say "saved copy may be incomplete" near 3 MB (lookup.rs MAX_BYTES). Minor.
- [MY50b] docxImport.ts: a tab right after w:br still becomes a space; noteInlineText (~:68) ignores w:tab; trailing tabs leave spaces; no test pins tracked deletions staying out. Minor.
- [MY52] Split in paginate so piece 1 uses the space left on the citing line's page (geometry.ts); notes.ts expandLines: `first<2` check runs before last-piece borrow (can give a one-line first piece); carrier after table row stops header-row repeat (geometry.ts); no end-to-end exportPdf test for a 900-word note (only scratch); memoise notes.ts fullLines per id (900-word note export took 30-150 s on a busy machine). Minor/visible.
- [MY25c] tests/my-toolbar-more.spec.ts:74-75 comment and describe title still cite answer (25); the test writes screenshots every run, and the 1600 light shot catches the More menu mid-close. Tests-only tidy.
- [MY45b] src/layoutPrimitives.test.ts SPACING_PROP should also count block-size and min-block-size (closes a spacing-budget loophole). Minor.
- [MY53b] Comment above layout-invariants.spec.ts ~216 still says the summary line is "in a stack inside the panel". Trivial.
- [MY53] repeatedPhrases ignore-list done; typing in a long section queues one worker computation per pause (answers dropped, work not cancelled). Minor.

## 4. Known flaky tests and test-harness notes
- [MY47/MY45w] tests/sidebar-context-menu.spec.ts:182 (90 s timeout clicking "Open") is the "known load flake"; passes alone. Seen in several runs.
- [MY45w] tests/my-multiselect-sidebar.spec.ts:214 (menu item "not stable", detached): flake of the animated menu; not reproduced in 4 runs; if it fails under 3 workers, re-run it alone first.
- [GATE2a/GATE2b] tests/my-language-views.spec.ts:85 (footnote "Zeta eta theta.1") failed under load because caret placement raced; fixed by select(editor, 18) plus an assertion; 5 clean runs.
- [GATE2a] my-find.spec.ts:15 (Cmd+Z after Replace all) only failed on a fast, idle machine (under 500 ms history grouping), passed under heavy load; fixed with closeHistory in src/editor/find.ts. Lesson: green approvals under load average ~860 can hide timing bugs.
- [MY25c] Baseline failures without T469 work: tests/layout-invariants.spec.ts:218 (fixed by MY53b selector) and tests/markdown-roundtrip.spec.ts:322; tests/performance.spec.ts:175 passes alone.
- [MY50/MY52b] Vitest PDF/export tests time out under load average 850-860 (document.test.ts, multiparagraphNote.test.ts, pageFooterExport.test.ts, pdf-fonts.test.ts, pdf/toc.test.ts); each passes alone. Re-run `npx vitest run src/export` when quiet: expected 27 files, about 308 tests.
- [MY50] tests/markdown-roundtrip.spec.ts read dist/ instead of the slot's folder (slot 2 builds dist-2): fixed to PW_DIST_DIR ?? (PW_OUTDIR || "dist"). Other specs reading dist/ directly were not searched (check).
- [MY45/MY25c] Specs write screenshots to "${MY_SHOTS}/...": MY_SHOTS=1 makes a project-root folder named "1" (that is the untracked 1/ in git status). MY45's history spec now writes to node_modules/.cache/.../t396-shots; other specs may still do it (check). Folder "1/" is safe to delete (authorisation needed).
- [MY25c] tests/my-toolbar-more.spec.ts writes screenshots on every run, not only under MY_SHOTS.
- [MY49] Playwright local server can fail with "listen EPERM" on 127.0.0.1:1420 in the sandbox; use scripts/test-slot.sh. A build once failed because FolderSources.tsx and folderSources.ts differ only by case; import is now explicit "./FolderSources.tsx".
- Playwright emptying output folders: NOT found in the notes I was given (not determined).
- [MY47] Fixme tests: my-multiselect "delete many" fixme was un-fixmed in T470; the "Go to citation" and saved-copy fixmes were also un-fixmed. No fixme from these notes still open (check).
