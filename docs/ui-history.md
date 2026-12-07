# Personal Word: a history of the interface and visual design

Written 2026-12-06. It covers 2026-10-14 (first commit) to 2026-12-06 (the final-polish decisions after v0.4.0). It is about look, layout, interaction feel and visual design. Features come in only where they changed what the app looks like or how it feels to use.

**How to read this**

- **Sources.** Every claim names its source: a commit hash, a file path (relative to this `docs/` folder unless it starts with `src/`, `team/` or `AGENTS.md`), or an owner chat. "Chat 2026-10-28 04:01, b8882d49" means the owner's own message in the Claude Code transcript whose file name starts with `b8882d49`. Those transcripts live outside the repo, in `~/.claude/projects/-Users-ethansiegel-Local-Projects-VC-Projects-Project-13---Word-Processor/`. A few came from sessions started one folder up, in `~/.claude/projects/-Users-ethansiegel-Local-Projects/` (sessions `2571f6f9`, `dfe6c492`, `e5cde556`). Chat times are UTC, as the transcripts store them. The owner's local clock is probably US Eastern (inferred: the dates the owner gives in AGENTS.md run one day behind late-evening UTC stamps), so a chat stamped "11-24 04:10" was the evening of 11-23 locally, which is the date AGENTS.md gives for that decision.
- **Evidence words** follow the project's rules. CLAIMED means built and checked, but not confirmed by the owner in real use. VERIFIED means the owner confirmed it. "Chromium only" means it was checked in the browser engine used by the test suite, not in the Mac app's own engine (WebKit). Nearly everything below is CLAIMED. This history never upgrades a label.
- **(inferred)** marks a conclusion drawn from the evidence that no source states outright.
- **Dates.** Most batches have two dates. The folder date is when the plan was written. The commit date is when the work was saved to git, often a day or more later.
- **Old hashes.** `docs/app-history.md` cites hashes (`6f1e6e9`, `c5d8647`, `3fb5abe`, `f292dfc`, `c62332c`, `f3638bc`, `6caf35e`, `0811bb7`) that are not on `main`. They survive only in the backup references a history rewrite left behind (`refs/original/`). The rewrite's purpose is not stated in the files read; removing Claude credit lines is inferred from the owner's standing rule against them. Matched by subject and date, the `main` hashes are `5048e98`, `9bc3e6e`, `7fa96ea`, `bdd4775`, `b3622af`, `ebe087c`, `a8d745a` and `eb917ab`. This file cites only `main` hashes.

The research behind this file was done read-only, from the files named here. Nothing in the app was run for it.

---

## At a glance

| When (commit) | Batch | What it did to the look and feel |
|---|---|---|
| 10-14 to 10-17 (`5048e98` ... `b3622af`) | Before the waves | Folio becomes Personal Word; square app dropdowns replace WebKit's capsule selects; one-row toolbar; no blue fills; sidebar chevrons and bottom rows |
| 10-26 (`5be13b9`, `cb1c3a8`) | UI polish ("wave 1", inferred name) | Type and spacing scales, full control states, Light/Dark/System, Plain/Color palettes, `design-system.md`, native screenshot tool |
| 10-27 (`b3a151a`) | Wave 2 | Motion engine, one Popover for every menu, create menu morphs from its button, toolbar labels at wide widths, split view, section colours |
| 10-28 (`9d7cd40`) | Wave 3 | Icons-only toolbar, no grey boxes anywhere, project name shown once, vertical page view, optical alignment hook, review checklist |
| 10-29 (`22eba9a`) | Wave 4 | Real page sheets that zoom, the one shared hover rule (stroke faux bold plus a 4 % grow), magnifying toolbar dock, pane footers, scrollspy lines |
| 11-02 (`08e9f85`) | Wave 5 | Floating sidebar and citation card, drag to reorder, command palette, scroll fade, right-click menus |
| 11-03 (`0d8683f`) | Wave 6 | Sharper dock icons, line rail, label-only hover on rows with right-hand text, floating fit that cannot flip-flop |
| 11-05 (`cac83b5`), v0.3.0 11-06 | Wave 7 | New sidebar hierarchy (bold heading, dim rows), no coloured resize edges, unboxed toolbar dropdowns, ruler |
| none | Wave 8 | Ideas only, parked; some picked up by wave 9 |
| 11-12 (`1361f1e`) | Wave 9, owner fixes, home stretch | Hover stops growing; standalone icons grow 25 %; Interface font setting; the blur fix (text-shadow replaces text-stroke); square checkboxes; rulers moved off the paper |
| 11-13 (`12d9804`) | Layout primitives | Five shared spacing pieces and a spacing budget that may only go down; "headers"; per-project header colours |
| 11-18 (`3ac28af`) | Shelved batch | Page header text, Projects counts, two pointer-only motions, menu and focus-ring fixes |
| 11-22 (`7ad7b5f`) | Folders batch | Folders on the Projects page, fixed meta columns, cover-mode sort menu, real page view in Read and Bibliography |
| 11-23 to 11-25 (`2814f80`, `90a0955`) | Projects outline | Projects page rebuilt as one outline list; card view removed; pins in the icon slot; no icon on project rows |
| 12-01 to 12-05 (`cc94462` ... `979e992`) | Make it yours, v0.4.0 | Settings as tabs; looks, accent, density; toolbar and footer customisation; notice with Undo instead of confirm boxes; 12-line interface checklist |
| 12-05 to 12-06 (not committed) | Final polish (research only) | The owner's 29 UI notes and decisions; system font as the default; one layout for every checkbox list |

---

## 1. Chronological account

### 1.1 Before the waves (2026-10-14 to 2026-10-20)

- **First build, 10-14 (`5048e98`).** The app was called Folio. It had its first `src/styles.css`, a library screen, a sidebar and a writer. The oldest saved screenshot, [evidence/writing-view.png](evidence/writing-view.png), comes from this commit.
- **Renamed to Personal Word, 10-16 (`ebe087c`).** The stylesheet was rewritten (594 lines changed), the app followed the system's light or dark setting, and a reading progress bar appeared. The owner approved the direction that day: "personal word and those UI changes are the right one" (chat 2026-10-16 07:36, 2bed122d).
- **Workspace update, 10-16 (`9bc3e6e`).** Project tabs, Read view and the first page view arrived. That page view laid pages out side by side with CSS columns and scrolled sideways, as `agent-work/2026-10-28-ui-wave-3/RESEARCH.md` §2H later found.
- **One-row toolbar and flat dropdowns, 10-16 (`7fa96ea`).** A shared square `Dropdown` replaced the native selects, which the commit says WebKit draws as capsules. This is the earliest recorded case found of the Mac's engine forcing a visual decision (inferred from the commits read). The toolbar became one full-width row with a More overflow. The selected sidebar group header went semibold, and project rows went bold on hover.
- **Footnotes and polish, 10-16 (`bdd4775`).** The commit names "Neutral selection styling (no blue fills), red trash icons without boxes". It is the first appearance of the no-fill taste that later became a rule.
- **Sidebar, 10-17 (`b3622af`).** Collapse chevrons arrived. Read manuscript, Comments, Snapshots and Settings moved to the bottom. The switch arrow and the empty-editor placeholder were removed.
- **Completion pass, 10-18.** The dropdown became a keyboard listbox and toolbar controls got 32 px hit areas (`agent-work/2026-10-18-completion/ui-log.md`). The same day the owner said "some UI polishing could help" and that "the app itself is less important I think than what the app says about me, a words guy for the most part" (chat 2026-10-18 09:35 and 09:39, 67c73fc7). An outside UI guide was assessed and mostly set aside ([ui-reference-assessment.md](ui-reference-assessment.md), 10-18).
- **Beta, 10-25.** The owner accepted nine real-use gates, including one named `webkitVisuals`, with a "yes" (VERIFIED; `agent-work/2026-10-24-team-reconciliation/OWNER_TEST_RESULTS.md`). The file records no individual UI remarks.

### 1.2 UI polish (folder 2026-10-25; commits `5be13b9` and `cb1c3a8`, 10-26)

**What the owner asked.** "I want to optimize the UI. Do a deepdive into all these sources of UI element", with links to bencho.dev components (chat 2026-10-26 00:29, 153c8c53). Then: "I like this import feature from bencho, the search on the projects screen, and maybe the maginfying dock and this create menu one" (00:48). On themes, the owner wanted Light/Dark choices and "a version with more colors -- not like a wheel where all the blues can be turned to pinks but something where more of the buttons have standard software colors", and added: "We definitely want to avoid unnecessary secondary labels and descriptions. Let the layout do the explaining." (01:07). The plan states the aim as a "deliberate, top-tier Mac writing app" (`agent-work/2026-10-25-ui-polish/PLAN.md`, Request).

**What changed** (`5be13b9` body; [changelog.md](changelog.md) 2026-10-26):
- A type scale (12, 13, 15, 19, 28 px) and a spacing scale (4 to 32 px) as tokens, with a 12 px floor, enforced by `src/designTokens.test.ts`.
- Hover, focus, pressed, disabled and selected states on every control, and a square 2 px focus ring.
- Appearance (System, Light, Dark; Cmd+Shift+L) and Palette (Plain, Color). Color uses Apple system colours darkened until each reached 4.5:1 contrast. Section tints: Manuscript blue, Fragments green, Research orange.
- Projects screen: an expanding search, a Start new project button that grows into a panel, and drag-and-drop import.
- Helper captions removed. [design-system.md](design-system.md) was created.
- A native screenshot tool, `scripts/native-screens.py`, so reviews could see the Mac engine and not only Chromium.

**Owner follow-up.** "This looks weird and theres a cursor hanging out. Doesnt need to be darker though" (chat 2026-10-26 06:22, 153c8c53). Commit `cb1c3a8` then hung the create panel below its button on the panel surface and gave open and close one clip-path animation.

**Review.** A written critique (`agent-work/2026-10-25-ui-polish/CRITIQUE.md`) and 24 screenshots: 20 in the browser at 1440 x 900, 4 in native WebKit at 1x. Sixteen native screenshots were viewed one by one in Plain and Color, light and dark (`VALIDATION.md`). Status CLAIMED. The Plain-dark primary button's 2.45:1 contrast was recorded and left alone; the owner said it did not need to be darker.

### 1.3 Wave 2 (folder 2026-10-26; plan commit `85b1a96` 10-26; shipped `b3a151a` 10-27)

**What the owner asked** (chat 2026-10-26 19:45, 153c8c53): "We need uniformity among all dropdowns. The project create dropdown looks strange left alligned ... I feel like ours lacks the smoothness of the options I provided to you ... one thing I definitely want is for there to be text telling you whats what on that bar if the app is big enough on the screen. I know we have a very minimalist design that lacks the trademarks of vibecoded slop, which is good. Also, I thi nk smoother animations in general would go a long way."

Ten minutes later came five more requests: make the bottom-left options switchable in Settings, let the section colours be chosen, "remove personal word from the writting screen - put the project title in its places", "the reveal sidebar checkbox is ugly, and I feel like the spacing at the bottom left is off", and a true split view for fragments (19:55). Then: "Lets make a way to indicate which section is being looked at that isnt the blue (Maybe bold is enough?)" (20:06) and "Make sure the motion engine is high quality" (20:12).

**What changed** (`b3a151a` body; `agent-work/2026-10-26-ui-wave-2/PLAN.md`):
- A hand-built motion engine, `src/motion.ts`. It animates only transform, opacity and clip-path, can be interrupted mid-animation, and does nothing under Reduce Motion.
- One `Popover` behind every menu, and a create menu that morphs out of its button.
- Toolbar "label mode": icons with text at 1100 px wide and above.
- A sliding selection highlight in the sidebar and in segmented controls, and no blue in Plain.
- The brand line was removed and the project title took its place, editable in place.
- Section colour pickers (eight swatches, Color palette only), split view, the Bibliography page, and source PDFs beside the draft.

**Review.** Independent per-task reviews, then a final Opus review. Twenty native screenshots were viewed. Status CLAIMED (`agent-work/2026-10-26-ui-wave-2/VALIDATION.md`). Nine owner decisions were left open.

### 1.4 Wave 3 (folder 2026-10-28; commit `9d7cd40` 10-28)

**What the owner asked** after hand-checking wave 2 (chat 2026-10-28 04:01, b8882d49; also in `agent-work/2026-10-28-ui-wave-3/PLAN.md`, Request):
- "I think we should go back to icon only for the top bar. I don't want things under more if possible"
- "clicking away should save"
- "I want to take away the grey box highlight across the board, and just have icons go bold when hovered/selected ... the trash can and other icons still get the grey box which looks worse ... Section headers go bold and colored and the selction within the section does the same. That doubling up doesnt look good."
- The split panes were misaligned in page view; the project name appeared "three times in the top left"; Settings should open from the Projects page; Bibliography should show only on the Chicago template or once a source is used; "page view scrolls horizontially, not vertically. It should scroll vertically."
- On the Projects screen: "lets get rid of the projects header".
- On alignment, the owner sent six screenshots from someone arguing that you should align the text, not the box, and asked for input on optical versus geometric alignment. The message also linked about a dozen component references: the bencho.dev magnifying dock, the cuedesign scrollspy line, Mantine, and shadcn's breadcrumb, separator, toggle group and menubar. Then: "/ideate and ask me any and all questions".

The owner's taste from this round was saved to memory on 10-28. The memory file is `personal-word-ui-taste.md` in the memory folder (outside the repo): icons only, no grey box highlights, optical alignment, blur saves rename, no redundancy.

**What changed** (`9d7cd40` body; `agent-work/2026-10-28-ui-wave-3/FABLE-REVIEW.md`):
- An icons-only toolbar at every width.
- No grey hover or press fills anywhere, enforced by a unit test that forbids a `background` on `:hover` or `:active`. The root cause was one global `button:hover` rule that beat every per-component "transparent" rule (`RESEARCH.md` §2C).
- The project name shown once, with a breadcrumb.
- A sidebar rename that saves on blur.
- A gear on the Projects screen and no "Projects" heading.
- Settings > Shortcuts.
- A right-click table menu.
- Drag to reorder, with a 2 px accent drop line and no shadow.
- Scoped drop targets.
- Tabular figures requested on counters. Futura ignores them, which is recorded as a limitation.
- 24 x 24 hit areas and the `--optical-x/--optical-y` nudge hook.
- [ui-review-checklist.md](ui-review-checklist.md).
- A vertical page view built from spacers inside one editor (`src/editor/pagination.ts`).
- Every sliding highlight box from wave 2 removed (`slideHighlight` remains unused; design-system.md, Motion).

**Page rule reversal inside the wave.** The pagination spike first moved whole paragraphs to the next page. The owner then answered board question Q018 with "idk just do what word would" (chat 2026-10-28 19:31, 16f61a17; `agent-work/2026-11-11-team-board-archive/team/QUESTIONS.md` Q018). The same day, task T168 replaced the whole-paragraph rule with Word-style splits: at least two lines stay on each page, and a heading stays with the paragraph after it. The folder's first validation text and the commit disagree on this point; the commit is the later truth.

**Review.** Two Fable reviews ("Ship as CLAIMED, with fixes", then "SHIP"). The first native run found the Mac screen locked; it was redone later that day. Status CLAIMED.

### 1.5 Wave 4 (folder 2026-10-28; commit `22eba9a` 10-29)

**What the owner asked** after testing wave 3 (chat 2026-10-28 22:16, 16f61a17; tidied in `agent-work/2026-10-28-ui-wave-4/REQUEST.md` with seven screenshots):
- "When zoomed out page view doesnt keep the break"
- "In notes, the delete note doesnt bold/magnify when hovering over or clicking. This is the case in many places, including the top bar and snapshot."
- "The page view doesnt seem to actually be two seperate pages, just a visualization."
- "split view line is every so slightly misaligned"
- A new sidebar selection rule: "the section header and be bold and colored. the clicked sub section should just be bold."
- On the footer: "The location/spacing relative to the bottom of the word count/page number looks bad/unfinished ... Really, it looks undecisive sloppy."
- "We still have yet to integrate these. The code is literally in the site." (the dock and the scrollspy line)
- Whether focus mode could hide the top bar until hover.

Minutes later: "the lines on snapshot don't look good" and "Try to make sure that the bold/grow bigger thing is consistent throughout the project, it is not right now" (22:18 and 22:19).

**What changed** (`22eba9a` body; [changelog.md](changelog.md) 2026-10-29):
- **Real page sheets.** One `div.page-sheet` per page, drawn behind the text, so the grey gaps follow zoom in both engines (section 2.2).
- **One hover rule for every text control.** A faux bold drawn with `-webkit-text-stroke` that does not change the text's width, plus a 4 % grow; danger stays red; Reduce Motion drops the grow. The owner chose this "no-shift bold" after a real weight change moved neighbouring text by 10 to 13 px (`team/DECISIONS.md` 2026-10-29T01:35; design-system.md, States). It was enforced by `src/hoverEmphasis.test.ts` and by a crawler test, `tests/hover-emphasis.spec.ts`. Before this wave, an inventory found 60 of 76 kinds of text control did nothing on hover (`agent-work/2026-10-28-ui-wave-4/HOVER-INVENTORY.md`).
- **The magnifying toolbar dock** (`src/components/dock.ts`): peak 1.5x with a cosine falloff, a keyboard equivalent, and nothing under Reduce Motion.
- **Focus mode** hides the toolbar until the pointer nears the top.
- **Split view:** no restore strip in split panes, an aligned divider, and one footer per pane (page status left, word count right).
- **Sidebar selection:** the header of what is on screen is bold and coloured; the open entry is bold in the text colour.
- **Scrollspy lines** beside Manuscript rows.

**Review.** Fable review: "SHIP WITH FIXES". One blocker: the hover rule had leaked into links inside the user's own document; it was fixed with an exclusion list. A major issue: focus mode in split view moved the text 40 px. The native gate confirmed page gaps at 50 to 150 % zoom. The look of the stroke under Futura, the dock feel and the focus-mode timing stayed Chromium-only (`agent-work/2026-10-28-ui-wave-4/FABLE-REVIEW.md`). Status CLAIMED.

On 10-29 the owner added: "The word count bar and settings are not spaced right" (chat 07:49, 16f61a17). The README was rewritten in the owner's voice, with new screenshots (`b840851`).

### 1.6 Wave 5 (folder 2026-11-01; commit `08e9f85` 11-02)

**What the owner asked** (chat 2026-11-01 23:41, 16f61a17; `agent-work/2026-11-01-ui-wave-5/REQUEST.md` with screenshots 8 and 10 to 16):
- Research panel spacing problems.
- Scrollspy lines that "isnt in fragments and research" and "Doesnt magnify and seem like an actual scroll".
- "I want to get rid of the up and down arrows for moving around the subsections. Should be able to drag them."
- A new floating option: "the sidebar ... without the actual bar. So it is just text that is there, not on a transparency but over the page", with Research as "a single citation entrance popping up so it is not a whole bar but just one at a time, more consolidated".

**What changed** (`08e9f85` body; [changelog.md](changelog.md) 2026-11-01):
- One indent for every sidebar row, with an icon on every Research row.
- Drag to reorder everywhere, with Option+Up/Down from the keyboard.
- Scrollspy lines on every group that swell toward the pointer.
- The Research panel snapped to the spacing tokens.
- Menus inside a scrolling panel now open inside it and wrap long labels.
- **Floating mode** (off by default): the sidebar is bare text in the left margin, with no background, border or shadow, and the citation card is a small raised card in the right margin. Either side shows only where the margin is wide enough; otherwise the normal panels show.
- Four additions the owner picked from the BoardUI catalogue: a clear button in sidebar search, a scroll fade, a command palette, and right-click menus. The owner's words: "Add the first four, not type to filter or the arrow key" (chat 2026-11-02 06:31, 08d3c26f).
- In floating mode only, the hairlines above the bottom rows were removed (owner: "Up to you, I lean strip", `team/DECISIONS.md` 2026-11-02T07:56).

**Review.** The Fable review said "SHIP AFTER REPAIRS". A native run on an unlocked screen found that WebKit reports element sizes in zoomed space, so floating mode measured the margins wrongly at any zoom other than 100 %. It was fixed before commit (section 2.4). Status CLAIMED. The owner later closed the wave 4 and wave 5 hand-check sheets without running them (`agent-work/2026-11-11-team-board-archive/team/QUESTIONS.md` Q022).

### 1.7 Wave 6 (folder 2026-11-02; commit `0d8683f` 11-03; releases v0.2.0 `a11e20a` and v0.2.1 `373decf`)

**What the owner asked** (chat 2026-11-03 01:05, 08d3c26f; copied in `agent-work/2026-11-02-ui-wave-6/REQUEST.md`):
1. "the command the pallette works great, but the spacing on the right side isn't great"
2. "The settings page isn't centered, and the sidebar settings aren't all in the sidebar section"
3. "The little scissor on the top right corner doesnt magnify and is not clickable"
4. "the projects screen is having some weird overlap with the trash can"
5. "lets just entirely remove the 'give these words a home' bottom panel"
6. "lets get rid of the 'ideas and reminders...' text - they know what a note is"
7. "The spacing on the right side bar notes section is all weird with the lines and dividers"
8. "the magnifying top bar blurs the hovered thing, not just magnifys"
9. "the cards and plus still have a little grey box in some modes", plus reference pictures of short scroll lines in another app.

**What changed** ([changelog.md](changelog.md) 2026-11-03):
- Rows with text on the right (palette rows, project rows) grow only their label on hover, through the same single rule.
- The Projects trash got its own slot.
- Settings is centred, with a Sidebar section.
- The "Give these words a home" strip and the Notes hint are gone, with one divider between notes.
- The scissor and Comment buttons act on the paragraph under the cursor.
- **Sharper dock icons:** the artwork is drawn at 24 px and scaled down at rest, so full magnification draws at actual size instead of stretching a small image.
- No grey box behind sidebar group icons.
- **The line rail:** short lines in the sidebar gutter (6, 12 or 16 px long), clickable and reachable by Tab. The owner picked "Variant B" (chat 2026-11-03 05:16, 78d689e0).
- Floating fit that judges all end states together, so resizing cannot flip it back and forth (section 2.4).

**Reversal inside the wave.** The rail shipped with a hover preview card. The owner asked: "Can you take away the box that pops up with the name and the word count from the sidebar" (chat 2026-11-04 02:12, 78d689e0), and it was removed (`agent-work/2026-11-02-ui-wave-6/VALIDATION.md`, "Owner change after hand check"). [design-system.md](design-system.md) now says: "Do not add a pop-up to the rail."

**Review.** Opus lane reviews and a Fable review with no blocker. Native WebKit captures at a fixed 1240 px window, light and dark, Plain and Color. Hover, window resizing and continuous view at 125 or 150 % stayed Chromium-only. Whether the icons now look sharp in the Mac app was "for the owner to judge" (design-system.md, Toolbar dock). Status CLAIMED.

### 1.8 Wave 7 (folder 2026-11-04; commit `cac83b5` 11-05; follow-up `f556a80`; v0.3.0 `6a8580b` 11-06)

**What the owner asked** (chat 2026-11-04 04:21, 78d689e0; verbatim in `agent-work/2026-11-04-ui-wave-7/REQUEST.md`):
- "The scroll bars we added get bigger and smaller when you hover of them well, but they should do the same when you hover over the corresponding subsection."
- "remove the word count from the sidebar entirely"
- "add the ruler (toggable)"
- "Remove the commandK next to find in project."
- "The hierarchy of selected section being colored in and the sub section being bolded (bigger) seems off."
- "remove the boxes from the zoom%, text type, and font on top bar."
- "text spacing on the snapshot page isn't right."
- "The floating sidebar doesnt seem left aligned properly like the non floating one".

Two items to investigate only:
- "when I hover over the edges of the sidebar to widen them they go blue"
- "The floating sidebar seems more like a sidebar with the same color as the back round instead of floating text ... not on a fake glass or transparency but literally floating text".

The owner's reference shots included Google Docs' unboxed toolbar and its ruler (`shots/5.png`, `shots/8.png`).

After a research note, the owner chose the hierarchy: "heading bold not colored (icon colored if color is on) and the list can go dimmer until one of them is hovered over than they should go white" (quoted in design-system.md, Sidebar selection, dated 2026-11-04).

Next day came "three more sidebar fixes": the bottom rows' spacing, the split icon too close to the rail, and "for section headers, the downward arrow should be right most". The Research bar should drop two helper sentences and surface "Upload PDF". On whether PDFs get their own section: "To me it make sense to pop up as a sub section under research only if someone uses the add pdf button" (chat 2026-11-05 04:19 to 04:47, 78d689e0).

**What changed** ([changelog.md](changelog.md) 2026-11-04; design-system.md, Wave 7):
- No word count or Cmd-K hint in the sidebar.
- Hovering a row grows its rail line.
- **The new hierarchy:** the section heading is bold in the normal text colour (its icon keeps the section tint in Color); rows are dim until hovered, focused or open; headings and rows are both 13 px.
- **Resize edges paint nothing** on hover or drag; only the cursor changes.
- Toolbar zoom, style and font dropdowns lost their boxes; Page setup's dropdowns kept theirs.
- The Snapshots page shares one left edge.
- The floating sidebar starts at the same edge as the docked one, and its list hugs its content.
- A ruler that sets the real document margin, and an adjustable top gap in continuous view.
- Equal bottom rows, the chevron rightmost, dividers only where something divides, and Upload PDF.

**Review.** Haiku workers, Opus reviews (several first-round rejections; section 2.7), and two native harness runs driven by commands, not real keys or a mouse. The owner skipped the real-app task T253 ("Skip it this time. Commit and push everything", chat 2026-11-05 19:08). After trying the build, the owner said "All good, release 0.3.0" (chat 2026-11-06 07:00, 78d689e0). Status CLAIMED, with that unitemised owner report.

### 1.9 Wave 8 (folder 2026-11-05; no commit)

The owner said: "just keep it as a wave 8 idea. Not planning or implementing right now." (chat 2026-11-05 09:23, adb44185). `agent-work/2026-11-05-ui-wave-8/IDEAS.md` is headed "PARKED". Wave 9's plan folded in four of its ideas by name: "Used in" with Go to, the Settings section strip, the Export menu, and the Projects page layout and empty state (`agent-work/2026-11-10-ui-wave-9/PLAN.md`, Request 18). The shelved batch later took its Projects word and section counts.

### 1.10 Wave 9 (folder 2026-11-10; committed inside `1361f1e`, 11-12)

**What the owner asked** (chat 2026-11-10 20:58, 07141945):
- "almost all text gets fuzzy when hovered over and magnified"
- "The research panel, even when taken very wide, is super full and very cluttered without clear organization and lots of extra text"
- "the split pane icon in card view isn't space right and doesnt magnify"
- An appearance option to change the program's font, "everything besides the logo. I like futura but I realize it is considered stylized"
- Uploading any font.

Later that day (21:42):
- The prose check and margin icons were the same.
- "The card view is cut off on the left side of the bar".
- A scroll bar "covers our UI and makes it look worse".
- Fonts showing "with quotes on the top bar".
- "the top bar compresses the name of the font".
- "three icons and the trash can on the project page don't magnify".
- A Google Docs-style side ruler.

The owner's answer on replacing the hard-coded font stacks was "all 12" (chat 23:27; board Q027).

**What changed** ([changelog.md](changelog.md), "UI wave 9"; design-system.md, Wave 9):
- **Hover no longer grows text** (`--emph-scale` 1); the faux bold stayed.
- **Standalone icons grow 25 %** (icon only, never the button) through `src/components/icon-magnify.css`.
- **`--ui-font`** was introduced; it had been referenced but never defined. Twelve interface font stacks now read it. Settings has an Interface font menu and Add font. The logo stays Futura.
- The font menu shows one entry per family with no quote marks.
- The sidebar has no scrollbar and no sideways scroll, and card view fits narrow widths.
- The Research panel is split into Source, Citation and Used in zones, with less-used fields under More details.
- An Export menu replaced the download icon.
- A Settings section strip.
- The Projects page remembers its sort.
- A side ruler.
- The Research panel slides in on a pointer click.

**Review.** Opus review (`REVIEW.md`, "CHANGES REQUIRED", then fixed). A scripted native run fixed a WebKit-only blank-click bug at 150 % zoom (`NATIVE.md`). The changelog says nothing else in wave 9 was checked in the Mac app, and no light or dark screenshots were taken (`notes/B2.md`, `notes/C5.md`). Status CLAIMED.

### 1.11 Owner fixes (folder 2026-11-11; committed inside `1361f1e`, 11-12)

**What the owner asked** (chat 2026-11-11 19:50, session 2571f6f9, run from the parent folder): "I am looking at all of it and it seems to work great. There are like three more tiny things." Nine points with 15 screenshots:
- Move text-only footnotes to the Notes side.
- The floating sidebar title "gets moved a bit".
- "The ruler is bit obstructing. I would like if in page view it was on the edges of the page, like not on the actual paper. The space outside of the margain should be greyed out ... The rulers should be separately toggleable".
- "the sort/last edited stuff on the projects page got moved to the leftside on a different level than it was before".
- "the add font and choose files on the settings in the project page isn't right"; Add font "has a whole line for it".
- "Within the font selector, there should be a grey line with the recently used fonts".
- "within project settings, there are two grey lines instead of one before general".
- "text still is blurry. we fixed this already with the magnifying top bar."

A follow-up asked: "Does bold inherently cause blur? if not, just bold should be fine and we can leave magnify to the top bar. If yes, we have a magnify that doesnt blur." (20:05). Later: "re-record, and pin the top ruler in page view" (21:45).

**What changed** ([changelog.md](changelog.md), 0.3.0 owner fixes; `agent-work/2026-11-11-owner-fixes/notes/`):
- **The blur fix.** The faux bold became a 0.3 px `text-shadow` copy of the text (`--emph-bold`), and `-webkit-text-stroke` was banned by a unit test. The owner chose "row 4" of the comparison image (`HANDOFF-history-to-2026-11-11.md`, close-out; section 2.1).
- Two ruler switches. Grey bands outside the margins. The top ruler moved off the paper into a pinned, full-width grey strip above the pages.
- Sort and view returned to the Projects toolbar row.
- The stray "Choose Files" box is gone, Add font shares the Interface font row, and there is one rule before General.
- A red Remove button.
- A "Recent" section in the font menu, modelled on Google Docs (owner screenshot 8.png).
- A desk-grey background behind a fragment's strip in floating mode.
- Two WebKit-only zoom bugs fixed.
- The owner also asked for a portable style guide; it became [portable-style-guide.md](portable-style-guide.md).

**Review.** Two Opus review rounds (the ruler and Settings fixes were rejected once each). Chromium suite. A scripted native run that passed the 1x blur probe; at 2x there is no pass limit, so the owner's eye decides (`NATIVE.md`). Status CLAIMED. No owner verdict on the fixed hover is recorded.

### 1.12 Home stretch (folder 2026-11-11; committed inside `1361f1e`, 11-12)

**What the owner asked** (chat 2026-11-12 03:40, dfe6c492): "Everything looks great. Home stretch":
- "Export dropdown is behind the bar"
- The custom spacing box is misaligned ("just delete the 'pt'")
- "the floating sidebar misbehaves in manuscript"
- After a page break, text "defaults back to futura"
- "in the non floating sidebar we need to allign the title of the project"
- A way to add top-level sections
- No header or footer or page numbers
- "Everywhere there are check boxes they are round".

**What changed** (`agent-work/2026-11-11-home-stretch/notes/HS1.md` to `HS12.md`):
- The Export menu draws above the format bar.
- The spacing boxes are 64 px wide and share a right edge.
- **Square checkboxes everywhere**, one global rule guarded by `src/checkboxSquare.test.ts`.
- **The docked sidebar's title is centred on the top bar's line, and search on the format bar's line.**
- The floating sidebar starts at the top of Read.
- "Sans" now means the interface font.
- Page number position (nothing drawn on screen yet).
- Top-level sections beside Manuscript, with an always-visible "+" (owner approved, HS9).
- Focus fixes so the first typed letter after a toolbar pick lands in the document.

**Review.** Six Opus review files and 33 light and dark Chromium screenshots in `notes/`. No native run. Status CLAIMED.

### 1.13 Layout primitives (folder 2026-11-12; commit `12d9804` 11-13; README `9ee2f8d` 11-15)

**What the owner asked** (chat 2026-11-12 21:52, dfe6c492): spacing screenshots and "a tweet with a rule that I am wondering wether or not would be helpful because I feel like many of the issues we have been encountering is spacing related", with prompts to think abstractly ("What higher-level abstraction would make this entire problem disappear?"). The owner chose: "I am keen on option 3", the full migration; "I want the title a bit bigger than the rest"; "I've included more screens of porrly spaced popovers"; "'new top level section' ... needs a new name and when you add a new section there is no way to change the color of the icon which we need" (22:02). The new name was settled with "Header?" and then "Header is good" (22:05).

**What changed** (`12d9804` body; design-system.md, Layout primitives):
- Five shared spacing pieces in `src/components/layout.css`: bar, stack, cluster, row and slot, plus menu, panel and flush classes. Every surface was moved onto them (section 3.9).
- A spacing budget in `src/layoutBudget.json` that may only go down. It fell from 465 hand-written spacing declarations to 298 (section 3.10).
- The sidebar has one left edge: title 15 px, rows 13 px, 24 px icon slots, 32 px rows.
- The view toggle takes no room until its heading is hovered or focused.
- The top bar and format bar share a right edge, with Saved, Snapshot and Export evenly spaced.
- Toolbar dividers narrowed so the bar fits one row at 1440 px.
- "Add header" replaces "+ New top-level section".

**Owner hand test.** "much better. almost perfect." Then: "you should be able to change the color of every header icon with a right click ... the right click color change occupies the whole screen and doesn't even display the color", and "the trashcan icon on the projects page is misaligned now" (chat 2026-11-14 02:08, dfe6c492). Follow-up tasks gave every header a row of eight swatches at the end of its right-click menu, with colours stored per project, and aligned the trash. The README was refreshed with split view first, a pronoun-free feature list and more emphasis on customising (`12d9804`, `9ee2f8d`).

**Review.** Nine Opus review rounds with several rejections (section 2.7). Light and dark screenshots of every surface. A 50-picture before-and-after gallery. Alignment tests that check relationships instead of recorded pixels. All Chromium; the plan names "the owner's hand test" as the proof (`agent-work/2026-11-12-layout-primitives/PLAN.md`, Risks). Status CLAIMED.

### 1.14 Shelved batch (folder 2026-11-16; commit `3ac28af` 11-18)

**What the owner asked** (chat 2026-11-17 05:57, e5cde556): long card titles running under the trash icon, the table menu not flipping in a short window, clipped focus rings in the Prose issue list, page header and footer text with on-screen page numbers, "three motion transitions", Projects counts, and no more whole-suite reruns after every small repair. Page header request: "basically what I am looking for is the 'Siegel 11' that would appear in the top right or bottom right of an essay" (`agent-work/2026-11-16-shelved-batch/page-header/PLAN.md`).

**What changed** (`3ac28af`; `notes/`):
- Card titles stop before the trash.
- The table menu flips.
- Focus rings are no longer clipped.
- Page header text in four corners, with a "Different first page" option and on-screen page labels.
- Two pointer-only motions: opening a project brings the page forward, and Keep as fragment snips and slides the new row in. Neither runs under Reduce Motion.
- "12,400 words -- 6 sections" on Projects rows.
- The browser suite runs three tests at a time (AGENTS.md, owner 2026-11-16).

**Review.** One Opus review (`REVIEW.md`) with one rejection on counts and a predicted unevenness in Page setup rows. No screenshots in the folder. Status CLAIMED.

### 1.15 Folders batch (folder 2026-11-18; commit `7ad7b5f` 11-22)

**What the owner asked** (chat 2026-11-19 02:52, 3d714d0e): "Everything looks amazing. Couple things." Points:
- "The added text on the projects page needs alignment in list view and I don't like how in card view things get pushed around based on length. I like how it looks on the blank example card, where the dates on above and below eachother".
- Page view as the default for Bibliography and Manuscript.
- Draggable tabs.
- No "Siegel" placeholder.
- Folders on the Projects page ("a folder or folder with a plus on it icon to the left of card view/list view icon").
- "The sort drop down seems misaligned ... doesnt need the blue checkmark and the dropdown has no reason to be that wide".
- Collapse arrows on notes, "the same tiny gray as the note titles".

On custom order: "when you drag it should automatically initiate custom view" (03:44).

**What changed** (`7ad7b5f`; `agent-work/2026-11-18-folders-batch/`):
- Fixed columns for Projects metadata, and a 2 x 2 grid on cards.
- The sort control became one button that shows the current sort, with a menu that covers it so the current row's text sits on the trigger's text.
- Inline collapsible folders with colours and subfolders.
- A real page view in Read and Bibliography, and new projects opening in page view.
- Draggable tabs and research sources.
- Collapse chevrons in the Research panel.

**Review.** Opus reviews with screenshots. Chromium only ("Everything here is CLAIMED at best", `reviews/REVIEW-5.md`). The coordinator's own approvals without screenshots let four visible defects through (section 2.7).

### 1.16 Projects outline (folder 2026-11-22; plan `ebe40f2` 11-22; commits `2814f80` 11-23 and `90a0955` 11-25)

**What the owner asked** (chat 2026-11-22 23:11, 4eba8789): "So the folders work. Needs more work though." The owner wanted:
- A drag under another sort to change the saved order.
- Arc and Drive as models for nesting and indents.
- Drive's multi-setting sort menu.
- A fix for items shown below a subfolder.

Then: "/abstract I think we need a somewhat new approach to the project page ... the issues we are having are coming from tha fact that we tacked on new changes instead of a ground up approach". Answers that followed: "honestly I am open to scrapping cards on the project page all together", "indent only" (23:22), and on pins: "I don't want them to always be there if they are not pinned ... and I don't want it to be that they are duplicates or showing up twice" (23:27). On the document icon: "I am not sure what the document icon is actually supposed to indicate? folders have the folder icon so its not like they could be confused" (23:39). After testing: "the pin icon should be on the left side of the doc icon and the space and extra gray bar does not look good" (chat 2026-11-24 03:42), then "I actually want to remove the document icon all together. We should keep the folder icon but I don't imagine anyone will actually get them confused" (04:10).

**What changed** (`2814f80`, `90a0955`; design-system.md, Projects page):
- One outline list in which folders and projects are rows of the same kind, indented one step per level.
- A header row (Name, Edited, Words, Sections, Added) that sorts on click, with columns that can be ticked on and off.
- One sort menu with Sort by, Direction and Folders groups.
- Up to three pins in a top band.
- **No card view and no view toggle on this page.**
- On 11-23 project rows had a muted document icon. On 11-25 it was removed and the pin moved into the icon slot; on a pinned folder the pin replaces the folder icon and takes its colour.

**Review.** An Opus eyes-on review at 1280, 900 and 600 px, light and dark (`reviews/REVIEW-1.md`), with three blockers, repaired. A second review found a pin-loss bug at launch, also fixed. Not checked in WebKit: subgrid, `:has()`, and the faux bold in the menus (`VALIDATION.md`). Status CLAIMED.

### 1.17 Make it yours (ideas folder 2026-11-30; plan folder 2026-12-01; commits `cc94462` 12-01, `61b1c1f` 12-02, `d73ceb9` 12-02, `f34b75b` 12-03, `750bc12` 12-03, `cf8ff0d` 12-03; hand test `c821269` 12-05; release v0.4.0 `979e992` 12-05)

**What the owner asked** (chat 2026-12-01 02:10, 9ac7888c): "I want to further maximize customizability and polish in the UX and UI. I want to give users to be able to make the expierence their own in as many ways as possible". After picking from a long list of ideas (`agent-work/2026-11-30-ux-ideation/IDEAS.md`), the owner said: "I think we should be conscious of look of the settings page that accompanies it" (07:49) and "While we are emphasizing customizability, I still want the app to work for people who don't want to dig in deep to the settings. The settings panel should probably be switched from a scroll to a tab system to keep it organized and stop it from being daunting. Make sure to take a full accounting of the UI fixes we have implemented in response to spacing and such being wrong and the bespoke rules vs formatting rules we set to minimize the amount of small fixes we have to make to that stuff after." (08:32). "Reorder the bottom ones with drag" reversed the older rule that the bottom rows never move.

**What changed** ([changelog.md](changelog.md) 0.4.0; `agent-work/2026-12-01-make-it-yours/PLAN.md`):
- **Wave 0:** every setting declared once in `src/settings/defs/` and every action in `src/actions/defs/`. **Settings became tabs** (General, Appearance, Writing, Page, Sidebar, Shortcuts, Goals, Storage). A hidden bold copy keeps the strip from jumping when a tab turns bold (`notes/MY09.md`). Toolbar groups got a registry.
- **Wave 1:**
  - A notice with Undo replaces confirm boxes.
  - Trash.
  - Shortcut keys you can change.
  - A Mac menu bar.
  - Toolbar groups that can be reordered or hidden.
  - **Looks:** Default, Paper, Sepia, Night and High contrast. The owner on the built looks: "Those look great" (`team/DECISIONS.md` "owner answers 2026-12-01 (3), looks").
  - Accent colour, text size and row density.
  - Text colour, highlight, alignment, tables, image captions and any installed font.
- **Wave 2:** a History slider, built custom because the native range input drew a rounded, filled track (owner answer 27: "square, flat, no fill, the same in every engine"). Find and replace, several sidebar rows selected at once (marked by colour only), and a page footer.
- **Wave 3:**
  - A footer you choose and reorder.
  - A health popover on "Saved".
  - **Writing surface options:** caret, selection, current line, line length and paragraph look.
  - Projects multi-select.
  - Long menus that scroll and keep the highlight in view.
- **Wave 4:** a third pane, refused unless every pane gets 420 px; zoom keys; and the README gallery the owner asked for: "Can we take extensive screen shots on the UX/customizability for the readme" (chat 2026-12-03 09:16, 5b8d1e62).
- [design-system.md](design-system.md) gained "Before you touch the interface", a 12-line checklist. Each line carries a past mistake (section 3.13).

**Review.** Every task was reviewed by Opus with light and dark screenshots (owner: "Alright run every review with opus", chat 2026-12-02 04:16, d50d4fb3; after one rejection an Opus worker repairs, chat 2026-12-03 06:58, 5b8d1e62). Chromium suites. Then the first real-WebKit look at the new interface found in the records (inferred): a 127-line hand test run by computer use on 12-03 and 12-04 (23 PASS, 4 FAIL, 40 PARTIAL, 47 SKIP, 13 for the owner; `HANDTEST-RESULTS.md`). The owner had v0.4.0 released before doing their own hand test, with four known defects open ([changelog.md](changelog.md) 0.4.0). Status CLAIMED.

### 1.18 Final polish (folder 2026-12-05; research only, nothing committed)

**What the owner logged** (chat 2026-12-05 10:09, f0daea63; `agent-work/2026-12-05-final-polish/UI-BUGS.md`): 29 notes. Among them:
- Two "Default" looks.
- Setup save and load spacing.
- "too much text after the settings reset".
- Draggable checkbox rows that don't match other checkboxes.
- Right-click menus that always scroll.
- "choose file doesn't match the aestethic choices we've made throughout the rest of the app".
- The caret and selection block "does not need to be that big".
- An export panel with "too much text" that should become a popover.
- An unclear "every project" mark.
- Theme folded into Look.
- An X close in the top-right corner.
- "trash" renamed "recently deleted".
- "we can get rid of card view in the sidebar".
- "a ton of gray scroll bars".
- The redundant Page tab.
- Settings as a popover everywhere.
- Title versus "Research" alignment and their different dark-mode colours.
- Floating mode keeping the bottom rows in place.
- A crowded fragments bar.
- A What's new popup that should not be "a laundry list".
- "29 - change the programs default font to system font."

**Owner decisions, 12-06** (`agent-work/2026-12-05-final-polish/OWNER-DECISIONS.md`; chat 2026-12-06 21:05 to 21:21, a1523328):
- Remove the selection bar.
- Delete the second Default look.
- In floating mode the bottom rows stay at the bottom, which reverses "the list hugs its content".
- Every checkbox list in Settings is laid out "[dots] [checkbox] [setting name]" and more compactly. Lists that cannot be reordered keep the same columns without dots.
- Dragging happens only in Settings, not in the footer itself.

No plan yet.

---

## 2. Problems encountered, and what fixed them

### 2.1 The hover blur (10-29 to 11-11)

The longest-running visual bug (inferred from its dates, 11-03 to 11-11), raised by the owner three times:

1. **Wave 6, toolbar.** "the magnifying top bar blurs the hovered thing, not just magnifys" (chat 2026-11-03). Cause, inferred in the wave-6 plan: WebKit rasterises a small icon and then stretches it. Fix: draw the artwork at 24 px and scale it down at rest, so peak magnification is scale 1 (`agent-work/2026-11-02-ui-wave-6/PLAN.md` T3; `0d8683f`).
2. **Wave 9, text.** "almost all text gets fuzzy when hovered over and magnified" (chat 2026-11-10). The team assumed the 4 % grow was to blame and removed it (`agent-work/2026-11-10-ui-wave-9/notes/A1.md`). The plan itself warned this might change nothing: "Which of stroke or scale blurs in WebKit: unknown" (`PLAN.md`, Risks).
3. **Owner fixes.** "text still is blurry. we fixed this already with the magnifying top bar." (chat 2026-11-11). A diagnosis measured in the real WebKit app at 1x (`agent-work/2026-11-11-owner-fixes/BLUR-DIAGNOSIS.md`) proved the grow was never the cause: an identity transform and no transform gave identical pixels. The cause was `-webkit-text-stroke`, which macOS WebKit paints as an outline without font smoothing, leaving a grey halo. The diagnosis tried thinner strokes (still soft), real bold (crisp, but text 12 to 13 % wider, moving its neighbours) and several other tricks. The fix is a second copy of the text 0.3 px to the right, in the text colour (`text-shadow`). It keeps the width, stays red on danger buttons, and passed the native 1x probe. The owner picked "row 4" from the comparison image ([blur/cmp-sidebar.png](agent-work/2026-11-11-owner-fixes/blur/cmp-sidebar.png)). At 2x (Retina) "no pass/fail limit exists"; whether it reads bold enough there is the owner's call (`NATIVE.md`). The diagnosis notes the owner's monitors are 1x (inferred from the screenshots' pixel density).

The rule now bans `-webkit-text-stroke` in a unit test (`src/hoverEmphasis.test.ts`; AGENTS.md).

### 2.2 Page view at zoom (WebKit drawing bug, wave 4)

The owner saw page breaks vanish when zoomed out and the caret sitting in the grey gap (owner screenshots `agent-work/2026-10-28-ui-wave-4/1.png`, `3.png`). The first plan blamed measurement. A native diagnosis showed the page starts were right within 1 px. The real problem: WebKit does not apply CSS `zoom` to the pixel stops of a `repeating-linear-gradient`, so the grey gaps were painted every 1056 screen pixels at any zoom (`agent-work/2026-10-28-ui-wave-4/PAGES-DIAGNOSIS.md`). The fix in the original plan would have broken WebKit, whose line height changes with zoom. The fix that shipped draws real page-sheet boxes that scale with the paper. Chromium had a separate, smaller drift (up to 4 px by page 13 at odd zooms), fixed in `pagination.ts` (design-system.md, "How pages are drawn"). The same lesson shaped the ruler: its ticks are real elements, not a gradient (`agent-work/2026-11-04-ui-wave-7/RESEARCH.md`).

### 2.3 Other differences between WebKit (the Mac app) and Chromium (the test browser)

| Problem | Where seen | Fix | Source |
|---|---|---|---|
| Native `<select>` drawn as a rounded capsule | Mac app | Shared square `Dropdown` | `7fa96ea` |
| Floating mode mis-measured margins at any zoom other than 100 %; WebKit reports element sizes in zoomed space | Native run, wave 5 | Multiply by the total zoom after a one-time probe (`floating.ts`) | `agent-work/2026-11-01-ui-wave-5/VALIDATION.md` "V3" |
| Caret line hidden behind the ruler under zoom | Native run, wave 7 | `src/caretScroll.ts`; a sliver of the line above stays visible (owner: keep) | `agent-work/2026-11-04-ui-wave-7/REVIEW-r3.md`; `team/DECISIONS.md` 2026-11-05 |
| Click on blank paper at 150 % put the caret at the document's end | Native, wave 9 | `caretRangeFromPoint` under zoom | `agent-work/2026-11-10-ui-wave-9/NATIVE.md` |
| Table right-click menu dead at 125 and 150 %; click under the last line went to the next page | Native, owner fixes | Fixed and passed the native probe | `agent-work/2026-11-11-owner-fixes/notes/OF7.md` |
| Text-stroke halo on 1x screens | Mac app | text-shadow (2.1) | `BLUR-DIAGNOSIS.md` |
| Futura on the Mac has only Medium and Bold, so "600" renders as Bold, and it has no tabular figures | Mac fonts | Recorded as limitations | `agent-work/2026-11-04-ui-wave-7/RESEARCH.md`; design-system.md, Type scale |
| A clipped 1 px border leaked at fractional positions | Headless Chromium only | Chromium artefact; WebKit clean | `agent-work/2026-11-11-team-board-archive/team/DISCOVERIES.md` 2026-10-26 |
| Native screenshots time out while the Mac screen is locked | Environment | Native runs need an unlocked, visible screen | design-system.md, How to check |
| Smart quotes still curled with the setting off (likely the Mac's own substitution, inferred in the hand test) | Hand test | Owner scrapped the issue (12-06) | `HANDTEST-RESULTS.md`; `OWNER-DECISIONS.md` |

The project's own rule since wave 2 is that browser checks never prove the Mac look (AGENTS.md; design-system.md checklist line 12).

### 2.4 Floating mode (waves 5 to 7, and again at final polish)

- **Wave 5, before shipping.** The unpinned floating sidebar hid before the pointer reached it, because the reveal strip was narrower than the inset. The floating layer painted at the wrong height because of stylesheet load order. The list was clipped mid-row (`agent-work/2026-11-01-ui-wave-5/FABLE-REVIEW.md`).
- **Wave 6.** The layout flipped back and forth while resizing, because each side was judged alone and continuous view at 125 or 150 % used unzoomed widths. Fix: `jointFit` lays out every end state (both floating, one, neither) from inputs that do not change with the current state, and picks the most floating one that fits (`agent-work/2026-11-02-ui-wave-6/notes/T5.md`).
- **Wave 7.** The owner felt it looked like "a sidebar with the same color as the back round" rather than floating text. Research found the area behind it was the docked colour. The owner chose small fixes only: no painted edge, a list that hugs its content, and the same left edge as the docked sidebar ("Floating 'fine for now'", `agent-work/2026-11-04-ui-wave-7/VALIDATION.md`).
- **Final polish.** The owner asked for the bottom rows to stay at the bottom in floating mode, reversing the wave-7 "hugs its content" choice (`OWNER-DECISIONS.md` 10).

### 2.5 Grey boxes and fills

The no-fill taste predates the rules (`bdd4775`, 10-16). Wave 2 still added a selected-row fill and sliding highlights. The owner rejected them in wave 3 ("take away the grey box highlight across the board"). One global `button:hover` background was found to beat every component's "transparent" rule, and a test now forbids hover and active backgrounds (`agent-work/2026-10-28-ui-wave-3/RESEARCH.md` §2C). Grey boxes came back in two places and were fixed again: behind the card toggle and the plus in Color mode (wave 6 item 9.1), and behind group icons at narrow widths, where an overlay was drawn with the sidebar fill (wave 6 `notes/T6.md`). Exactly four fills remain allowed, listed in design-system.md, States: primary button, destructive primary, active project tab, and selected card.

### 2.6 Spacing defects, and why the primitives were built

Spacing was the most frequent complaint (inferred from a count of the owner requests above):
- The wave 2 "spacing at the bottom left is off".
- The wave 4 footer that "looks undecisive sloppy".
- The wave 5 Research panel wrapping into a narrow column (owner screenshot `agent-work/2026-11-01-ui-wave-5/12.png`).
- The wave 6 palette shortcut against the right edge, and the Notes dividers.
- The wave 7 snapshot page.
- The home-stretch sidebar title alignment.

On 11-12 the owner said "many of the issues we have been encountering is spacing related" and chose a full migration onto shared spacing pieces (section 3.9). Lines 1 and 2 of the 12-line checklist record what that fixed. The sidebar title, search icon and headings had sat on different left edges. There were 37 bare z-index numbers. `.group-heading` and `.topbar` each had two to four competing copies in `styles.css`. A rename field's own 8 px padding pushed a name 8 px out of line (design-system.md, "Before you touch the interface", lines 1 and 2). Spacing problems still came after (the Settings rows in Make it yours; the final-polish checkbox lists), but they were measured against one system.

### 2.7 Defects that reviews caught before the owner saw them

- **Wave 4:** the hover rule leaked into the user's document links (Fable blocker).
- **Wave 7:** Comments and Snapshots lists ran off the sidebar. Two rules enclosed an empty 46 px band. A selection change broke table editing (`REVIEW-small-fixes.md`, `REVIEW-T238.md`, both REJECT, then reworked).
- **Layout primitives:** nine rounds. At the 190 px sidebar the headings were cut off, three times over. A focus ring cut through the heading text. Prose check rows overflowed, and one rework crushed a message into a 9 px column. A colour swatch reopened its own list. Dialogs lost their button gaps (`agent-work/2026-11-12-layout-primitives/REVIEW-2.md` to `REVIEW-8.md`).
- **Folders batch:**
  - Dates wrapped mid-date and columns moved per row.
  - The sort menu's text sat 5 px right and 9.5 px lower than its trigger, with two rows bold at once.
  - Research collapse toggles were centred across the panel by a global `justify-content: center`.

  These came after six coordinator approvals made from the diff alone. A memory note records the lesson: "For anything the owner judges by eye, the review must capture and look at screenshots at several window widths" (`worker-models-and-native-runs.md` in the memory folder, 2026-11-19; `agent-work/2026-11-18-folders-batch/reviews/REVIEW-5.md`).
- **Projects outline:** a deleted pinned project kept its pin slot. A long pinned name lost its pin. Pinning during the first moments after launch erased every pin (`agent-work/2026-11-22-projects-outline/reviews/REVIEW-1.md`, `REVIEW-2.md`).
- **Make it yours:**
  - Settings labels floated away from tall controls.
  - "Undo" wrapped to "Un / do".
  - A slider drew a round, filled track.
  - A tab drop line was a 2 x 2 px dot.
  - Date and choice fields used the browser's own boxes, which the owner did "NOT" accept, so square app-styled fields replaced them.

  Sources: `notes/MY69.md`, `MY11.md`, `MY45b.md`, `MY60f-b2.md`, `MY14b.md`.

### 2.8 Reversals

| What | First | Then | Source |
|---|---|---|---|
| Toolbar labels | Owner asked for text labels when the window is big enough (10-26) | Owner: "go back to icon only" (10-28); after that, the dock | chat 10-26 19:45 and 10-28 04:01; `9d7cd40`, `22eba9a` |
| Sidebar selection | Blue semibold, then tint in Color (10-26, Q007) | Semibold plus a fill, no blue (wave 2), then no fill with the header quiet (wave 3), then header bold and coloured (wave 4), then heading bold in text colour with dim rows (wave 7) | `agent-work/2026-10-28-ui-wave-3/FABLE-REVIEW.md`; design-system.md, Sidebar selection |
| Hover | Bold rows (10-16), then grey fills | No fills (wave 3); stroke plus 4 % grow (wave 4); no grow (wave 9); text-shadow, never stroke (11-11) | `7fa96ea`, `9d7cd40`, `22eba9a`, `1361f1e` |
| Page splitting | Whole paragraphs move (wave 3 spike) | Word-style splits, same day | `agent-work/2026-11-11-team-board-archive/team/QUESTIONS.md` Q018 |
| Page view | Side by side, horizontal scroll | Vertical (wave 3); real zoomable sheets (wave 4) | `9d7cd40`, `22eba9a` |
| Rail preview card | Shipped with wave 6 | Removed at owner's request | wave-6 `VALIDATION.md` |
| Sidebar word count | Kept visible at 190 px (wave 6) | Removed entirely (wave 7) | changelog 11-03 and 11-04 |
| Resize edges | Blue line on hover (wave 4) | Nothing, cursor only (wave 7) | design-system.md, Resize edges |
| Top ruler | On the paper; then scrolls away above sheet 1 | Pinned grey strip (owner: "pin the top ruler in page view") | `agent-work/2026-11-11-owner-fixes/notes/OF3.md`; chat 2026-11-11 21:45 |
| Projects sort controls | Moved to a caption row (wave 9) | Back on the toolbar row (owner fixes) | `notes/OF4.md` |
| Header colours | App-wide dropdowns and a dialog | Swatch row in each header's right-click menu, per project | `agent-work/2026-11-12-layout-primitives/PLAN.md` T12 |
| Projects cards | Card view with a 2 x 2 meta grid (folders batch, 11-19) | Card view removed for one outline list (11-22) | `2814f80` |
| Document icon on project rows | Added 11-23 | Removed 11-25; pin takes the slot | `90a0955`; chat 2026-11-24 04:10 |
| Bottom sidebar rows | "never reorder" | Reorder by drag, per project (owner, 12-01) | design-system.md, "Changed by the owner on 2026-12-01" |
| Settings layout | One long scroll; section strip (wave 9) | Tabs (12-01); next, a popover everywhere (owner, 12-05) | `cc94462`; `UI-BUGS.md` 24 |
| Interface font | Futura everywhere | User-selectable, Futura default (11-10); system font as default (owner, 12-05, not built) | `1361f1e`; `UI-BUGS.md` 29 |
| Floating sidebar bottom rows | List hugs its content (wave 7) | Bottom rows stay at the bottom (owner, 12-06, not built) | `OWNER-DECISIONS.md` 10 |
| Sidebar card view | Built in wave 2, polished in wave 9 | Owner: remove it (12-05, not built) | `UI-BUGS.md` 21 |

### 2.9 Open at v0.4.0

Four hand-test failures (start where you stopped, footer drag, smart quotes, backup on quit) are listed in [changelog.md](changelog.md) 0.4.0. Three were settled by the owner on 12-06 without code: one removed, one closed, one scrapped (`OWNER-DECISIONS.md`). Also open: the 29 final-polish notes, and native WebKit confirmation of most work since wave 9.

---

## 3. Changes and approaches

### 3.1 Tokens
- **Type:** five sizes, 12 to 28 px, with a 12 px floor.
- **Spacing:** six steps, 4 to 32 px.
- **Elevation:** page, surface and raised.
- **Control height:** 32 px.
- **Icons:** 16 px with a 2 px Lucide stroke; chevrons 14 px.
- **Colour:** tokens for light and dark, checked for matching values by a test.

Sources: `5be13b9`, `b3a151a`; design-system.md, Type scale, Spacing scale, Elevation; `src/designTokens.test.ts`. Wave 5 widened the test to more files.

### 3.2 Appearance and palettes
- System, Light and Dark, with the Mac title bar following the choice.
- Plain: nearly monochrome, one blue accent.
- Color: semantic tints at 4.5:1 contrast.

Sources: `5be13b9`; design-system.md, Theme and palette. Make it yours added five looks, accent, page and desk colours, text size and density (`61b1c1f`). A custom colour is painted lighter or darker until it reaches 4.5:1 against the paper (design-system.md).

### 3.3 Motion rules
- A hand-built engine (`src/motion.ts`) animates only transform, opacity, clip-path and visibility.
- Duration tokens run from 80 to 220 ms; nothing is longer than 220 ms.
- No `@keyframes`.
- Animations reverse from their current frame.
- **A key press never animates,** except a menu's own opening.
- Reduce Motion creates no animations at all.

Enforced by `src/motion.test.ts` and `tests/motion.spec.ts` (`b3a151a`; design-system.md, Motion).

### 3.4 Popover
One component (`src/components/Popover.tsx`) behind every menu and panel:
- A raised surface with a 1 px line and square corners.
- It grows from its anchor and flips to stay on screen.
- Inside a scrolling container it stays within that container (wave 5).
- Rows are opaque from the first frame (an earlier fade-in made the create panel look near-invisible in a screenshot, `CRITIQUE.md` T086).
- No highlight box: the keyboard row is shown by weight.

Sources: `b3a151a`; design-system.md, Popover.

### 3.5 The one hover rule
Every text control gets the same hover and focus cue from one block in `src/styles.css`. Its history:
- **Wave 4:** a stroke-drawn faux bold plus a 4 % grow.
- **Wave 6:** rows with right-hand text grow only their label.
- **Wave 9:** no grow.
- **11-11:** a 0.3 px `text-shadow` instead of the stroke.

`src/hoverEmphasis.test.ts` fails if any other hover weight, scale or stroke appears, and `tests/hover-emphasis.spec.ts` crawls about twenty screens. Pressing scales any button to 0.99 (design-system.md, States).

### 3.6 Icon magnification
- **Toolbar icons:** a dock (peak 1.5, cosine falloff, 24 px artwork, keyboard equivalent, none under Reduce Motion; `src/components/dock.ts`, wave 4 and 6).
- **Standalone icons outside the toolbar:** grow 25 %, icon only (`src/components/icon-magnify.css`, wave 9).
- **Other icon-only buttons:** change colour only.

Source: design-system.md, Toolbar dock table.

### 3.7 Optical alignment
"Measure by ink, not by box." An icon whose drawn pixels are off-centre by 1 px or more is nudged with `--optical-x/--optical-y` on its `svg`, never with padding. The measurement found no toolbar icon off by 1 px, so the hook is set up but unused (wave 3; design-system.md, Optical alignment). The same idea returns as `.flush-start/.flush-end`, which put an icon's ink, not its box, on the edge (layout primitives).

### 3.8 Sidebar systems
- One row model with shared label x at every width (wave 5).
- Drag to reorder, with the Option+Up/Down keyboard path and screen-reader announcements (wave 5).
- The line rail (wave 6).
- The hierarchy (wave 7).
- No scrollbar; the scroll fade is the cue (wave 9).
- Per-project header colours (layout primitives).

Source: design-system.md, Sidebar.

### 3.9 Layout primitives (2026-11-12)
In plain English: instead of each screen picking its own padding and heights, a handful of shared building blocks decide spacing, and components may not nudge themselves.
- A **bar** is a 40 px row with a 16 px inset (24 px in the main pane).
- A **row** is 32 px, with a label on the left and actions on the right.
- A **slot** is a 24 x 24 box for an icon, so icon columns line up.
- A **stack** and a **cluster** space their children with a gap.
- **Menu** and **panel** are the list and form versions of a popover body.
- Layers have named tokens instead of bare z-index numbers.

The CSS load order matters. Almost every component sheet loads before `layout.css`, so the rule is "Delete an old declaration; never override it with a later one" (design-system.md, Layout primitives; `agent-work/2026-11-12-layout-primitives/REVIEW-1.md`).

### 3.10 The layout budget
A ceiling that can only go down. For every CSS file, `src/layoutPrimitives.test.ts` counts the hand-written spacing declarations: any non-zero margin, padding, gap, height or min-height. The count must equal the number in `src/layoutBudget.json`. More fails, because someone added hand-made spacing. Fewer also fails, with "lower the budget", so the ceiling ratchets down as soon as spacing is removed. The total went from 465 to 298 in `12d9804`. In Make it yours it started counting block-size too. It was raised only twice, as accounting corrections approved by the owner (owner answers 40 and 44; `agent-work/2026-12-01-make-it-yours/VALIDATION.md`).

### 3.11 Floating layout
Bare-text sidebar, a raised citation card, and the one rule: never overlap document text. Margins are measured in drawn pixels, `jointFit` prevents oscillation, and the normal panels are the fallback. Sources: `08e9f85`, `0d8683f`; design-system.md, Floating layout; AGENTS.md.

### 3.12 Registries and customisation (Make it yours)
- Settings and actions are each declared once, so menus, the palette, shortcuts and the menu bar cannot disagree.
- Settings tabs, with search and reset.
- A toolbar registry with fold order.
- Looks as token sets.
- A notice with Undo instead of confirm boxes.
- "Defaults equal today": every new option's default reproduces the old look (PLAN.md Decision 1).

Sources: `cc94462`, `61b1c1f`; design-system.md.

### 3.13 Written rules for the next change
- [design-system.md](design-system.md), the contract, grown every wave.
- [ui-review-checklist.md](ui-review-checklist.md), wave 3: review from real renders in light and dark.
- [portable-style-guide.md](portable-style-guide.md), 11-11, at the owner's request, to reuse the look in other projects.
- **"Before you touch the interface"**: 12 lines, each tied to a past mistake. Spacing from primitives. Delete, never override. One hover rule. Selection is weight and colour. Token colours, light and dark both. Type tokens with a 12 px floor. 16 px icons with 24 px hit areas. Menus stay in the window. A keyboard path for every hover control. Motion limits. No helper captions and `--` dashes. Chromium is not proof.

Sources: MY01, 12-01; `cc94462`.

### 3.14 How visual work was reviewed
- **Native screenshots.** `scripts/native-screens.py` (UI polish) took WebKit pictures in Plain and Color, light and dark, which reviewers opened one by one. Later, a `native-gate.py` script kept in `node_modules/.cache/` (outside version control) measured pixels for pagination and blur. These runs need an unlocked, visible screen, and the owner asked to be warned first because the test window jumps to the front (memory note `worker-models-and-native-runs.md`).
- **Light and dark screenshots by the author and the reviewer.** Required from the layout primitives on: "LOOK at what you built: take a light and a dark screenshot ... and open them" (`agent-work/2026-11-12-layout-primitives/BRIEF.md` rule 7). The final checklist's reviewer step says the same.
- **Galleries.** A before-and-after gallery of 25 surfaces ([layout-primitives gallery](agent-work/2026-11-12-layout-primitives/gallery/index.html)). The README contact sheet ([gallery INDEX](evidence/readme/gallery/INDEX.md)).
- **Independent reviewers.** Fable reviews closed waves 3 to 6. Opus reviews every task from wave 7 on, and "run every review with opus" from 12-02.
- **Fail-first.** A new visual test is shown failing on a doctored copy before the fix.
- **The owner's report outranks tests.** The wave REQUEST files open with "Owner report = ground truth".

---

## 4. The owner's aesthetic preferences and rules

Each row gives where and when a preference was set and what happened to it later. "AGENTS.md" means the project's `AGENTS.md`, where most preferences became rules.

| Preference or rule | Set (where, when) | Later changes |
|---|---|---|
| Minimal, deliberate, not "vibecoded slop" | Chat 2026-10-26 19:45 ("a very minimalist design that lacks the trademarks of vibecoded slop, which is good"); again on a competitor's site, "reads as super vibecoded to me" (chat 2026-11-26 03:07, d6c51c15) | Standing |
| No helper text; "Let the layout do the explaining" | Chat 2026-10-26 01:07; design-system.md Rules | Repeated: "they know what a note is" (11-03), remove two Research hints (11-05), "too much text after the settings reset" (12-05). One quiet muted line allowed only where a fact would surprise (checklist line 11) |
| Flat surfaces, square corners, no decorative quills, slogans or heavy footer strips | AGENTS.md from the beta; `bdd4775` (no blue fills) | Square checkboxes added 11-12 ("Everywhere there are check boxes they are round"); custom square sliders (owner answer 27, 12-02) |
| No grey box fills; hover and selection are bold and colour | Chat 2026-10-28 04:01; memory `personal-word-ui-taste.md` | Enforced by test since wave 3; four named fills allowed (design-system.md, States) |
| Do not double up emphasis | Chat 2026-10-28 04:01 ("That doubling up doesnt look good") | Drove the sidebar selection changes of waves 3, 4 and 7; several selected rows use colour only, never bold (owner answer 30, 12-02) |
| Sidebar hierarchy: heading bold in the text colour, icon tinted in Color, rows dim until hovered, focused or open, never bold | Owner, 2026-11-04 (design-system.md, Sidebar selection); AGENTS.md | Replaced the wave-4 rule; standing |
| One consistent hover cue everywhere | Chat 2026-10-28 22:19 ("make sure that the bold/grow bigger thing is consistent throughout the project") | Wave 4 rule. Grow dropped 11-10 after "fuzzy". Stroke replaced by text-shadow 11-11. "Text controls no longer grow" in AGENTS.md |
| Nothing may move its neighbours on hover | Wave 4 owner choice of "no-shift bold" (`team/DECISIONS.md` 2026-10-29T01:35) | Standing (AGENTS.md) |
| Things that magnify must stay sharp | Chat 2026-11-03 (item 8), 11-10, 11-11 | 24 px dock artwork; 25 % icon grow; text never scales |
| Icons-only toolbar, nothing under More if it fits | Chat 2026-10-28 04:01 | Reversed the owner's own 10-26 wish for labels at wide widths. Since Make it yours the user can reorder and hide groups, with a set fold order (owner answers 5, 9, 26) |
| Toolbar icons magnify like a dock | Chat 2026-10-26 00:48 and 10-28 04:01 (bencho.dev) | Wave 4; scissor joined in wave 6 |
| Standalone icons magnify too | Chat 2026-11-10 21:42 ("three icons and the trash can on the project page don't magnify") | Wave 9 |
| Optical alignment: align the text, not the box | Chat 2026-10-28 04:01; memory note | Wave 3 hook; `.flush-*` in layout primitives |
| Clicking away from a rename saves | Chat 2026-10-28 04:01 | Standing |
| No redundancy (project name once) | Chat 2026-10-28 04:01 | Wave 3 |
| Show things only when they mean something | Bibliography only on Chicago or once used (10-28); PDFs appear only once one exists (chat 2026-11-05 04:47); empty card boxes hidden (wave 9) | Standing |
| Smooth, high-quality motion, but restrained | Chat 2026-10-26 19:45 and 20:12 | Motion tokens and engine; two pointer-only motions (11-16); keyboard never animates |
| Futura for the interface | AGENTS.md from the start | 11-10: "I like futura but I realize it is considered stylized", so a setting was added (logo stays Futura). 12-05: "change the programs default font to system font" (not built) |
| Floating sidebar is literally floating text, not glass | Chat 2026-11-01 23:41 and 11-04 04:21 | Wave 5; small fixes in wave 7; bottom rows anchored (12-06) |
| Resize edges show no colour | Chat 2026-11-04 04:21; design-system.md | Wave 7 |
| Toolbar dropdowns without boxes (Google Docs as model) | Chat 2026-11-04 04:21 | Wave 7; Page setup dropdowns keep boxes |
| Word count only in the footer | Chat 2026-11-04 04:21 | Wave 7; sidebar word counts skipped again at Make it yours (12-01) |
| Spacing must be systematic | Chat 2026-11-12 21:52 | Layout primitives and budget, AGENTS.md |
| Naming: "header" for top-level sidebar groups, "Page header" for the page feature | Chat 2026-11-12 22:05 ("Header is good"); AGENTS.md | Standing |
| Every header's colour set from its right-click menu, per project | Chat 2026-11-14 02:08; AGENTS.md | Swatch row, Color palette only |
| Columns that do not move with content length | Chat 2026-11-19 02:52 | Fixed columns, then the outline header row |
| Projects page designed from the ground up, not patched | Chat 2026-11-22 23:11 | One outline list, no cards; "indent only" |
| Pins never duplicate a row | Chat 2026-11-22 23:27 | Pinned rows show only in the top band |
| Only folders get icons on the Projects page | Folder icons approved 11-18; chat 2026-11-24 04:10 ("remove the document icon all together"); AGENTS.md ("owner, 2026-11-23", local date) | Pin sits in the icon slot |
| Customisable, but fine for people who never open Settings; Settings as tabs | Chat 2026-12-01 08:32 | Tabs built; "Defaults equal today" |
| Native-looking controls rejected | Date and choice fields "NOT accepted" (decision 15, 12-01); round slider replaced (12-02); "choose file doesn't match" (12-05) | Standing |
| Every checkbox list laid out the same: [dots] [checkbox] [name], compact | Chat 2026-12-06 21:17 | Not built yet |
| Word-like behaviour where in doubt | "idk just do what word would" (chat 2026-10-28 19:31) | Page splits, blank-page click "behaves like Word" (wave 9) |
| The owner's report is the truth | REQUEST files from wave 4 on; workspace AGENTS.md | Standing |
| Sentence case, `--` dashes in UI text | AGENTS.md; wave 3 kept "Start new project" in sentence case after the owner asked whether to use title case | Standing |

**References the owner pointed to:** bencho.dev (dock, create menu, import, search), kit.cuedesign.space (scrollspy line), Mantine and shadcn components, Google Docs (toolbar, ruler, font menu), Arc and Google Drive (nested folders, sort menus), and Word's behaviour. Chats 2026-10-26, 10-28, 11-04, 11-10, 11-11, 11-22.

---

## 5. Screenshot index

Links are relative to this `docs/` folder. Dates: "git" is the date the file was first committed; "file" is its modification time, for files that were never committed. **Many owner screenshots are not committed** (git shows them as untracked), so a `git clean` would delete them. "(seen)" means the image was opened while researching this file; other descriptions come from the request or notes file named.

### 5.1 Earliest and README

| Image | Date | What it shows |
|---|---|---|
| [evidence/writing-view.png](evidence/writing-view.png) | git 2026-10-14 | The first Folio writing screen (from `5048e98`) |
| [evidence/current-workspace.png](evidence/current-workspace.png) | git 2026-10-18 | Workspace at the alpha |
| [evidence/readme/writing-light.png](evidence/readme/writing-light.png), [writing-dark.png](evidence/readme/writing-dark.png), [research-light.png](evidence/readme/research-light.png), [projects-light.png](evidence/readme/projects-light.png) | git 2026-10-18; re-shot 10-26 (`5be13b9`), 10-29 (`b840851`), later | README pictures: writing in light and dark page view, research panel, Projects screen |
| [evidence/readme/split-light.png](evidence/readme/split-light.png), [customise-light.png](evidence/readme/customise-light.png) | git 2026-11-13 | README: two sections side by side; Settings with appearance, palette, interface font, sidebar |
| [evidence/readme/gallery/](evidence/readme/gallery/INDEX.md) (134 PNGs plus INDEX.md) | git 2026-12-03 | Contact sheet, every picture in light and dark, from a demo project: all Settings tabs (01), appearance options (02), header colours (03), sidebar states (04), toolbar customise and dock (05), writing surface (06), footer (07), health popover (08), focus mode (09), shortcuts (10), palette (11), find (12), Projects outline, pins, sort and trash (13), two and three panes (14), history slider (15), research (16), Read (17), Export menu (18) |

### 5.2 UI polish, 2026-10-26: `agent-work/2026-10-25-ui-polish/screens/` (24 PNGs, git 2026-10-26)

- [browser-writing-light-color.png](agent-work/2026-10-25-ui-polish/screens/browser-writing-light-color.png) (seen): Color palette writing screen before wave 2. "Personal Word" brand line, blue Manuscript with the selected row on a grey fill, a bordered Snapshot button, and a one-row toolbar of 26 controls.
- [browser-projects-create-light-plain.png](agent-work/2026-10-25-ui-polish/screens/browser-projects-create-light-plain.png) (seen): Projects screen with a "Projects" heading and the create panel open (Blank, Essay, Chicago student paper, Screenplay, Story, Import, Recover).
- [native-writing-light-color.png](agent-work/2026-10-25-ui-polish/screens/native-writing-light-color.png) (seen): the same in native WebKit at 1x, with the toolbar overflowing into More.
- [browser-settings-dark-color.png](agent-work/2026-10-25-ui-polish/screens/browser-settings-dark-color.png) (seen): Settings in dark Color, with a helper caption still visible and platform selects under Goals (critique finding T095).
- Others: writing in four palette and theme combinations, a focused row and a 190 px sidebar, Projects and create panel in light and dark, Plain and Color, search, research, settings, a save dialog, and three more native shots (`CRITIQUE.md` Method).

### 5.3 Owner screenshots, wave 4: `agent-work/2026-10-28-ui-wave-4/` (git 2026-10-29; file 2026-10-28; all seen)

| Image | What it shows |
|---|---|
| [1.png](agent-work/2026-10-28-ui-wave-4/1.png) | Page view zoomed out: text of page 2 drawn at the foot of page 1 with no grey gap |
| [2.png](agent-work/2026-10-28-ui-wave-4/2.png) | Notes panel: red "Delete note" with no hover state |
| [3.png](agent-work/2026-10-28-ui-wave-4/3.png) | Caret sitting in the grey gap between pages |
| [4.png](agent-work/2026-10-28-ui-wave-4/4.png) | Split view: divider and pane-header rule not meeting cleanly |
| [5.png](agent-work/2026-10-28-ui-wave-4/5.png) | The "Give these words a home" fragment strip |
| [6.webp](agent-work/2026-10-28-ui-wave-4/6.webp) | Split view foot: one shared footer, "Section page 1 of 1" and "2 words" |
| [7.png](agent-work/2026-10-28-ui-wave-4/7.png) | Top bar with the bordered Snapshot button the owner disliked |

### 5.4 Owner screenshots, wave 5: `agent-work/2026-11-01-ui-wave-5/` (git 2026-11-02; file 2026-11-01; all seen; there is no 9.png)

| Image | What it shows |
|---|---|
| [8.png](agent-work/2026-11-01-ui-wave-5/8.png) | Dark sidebar: Research rows on a different indent from Manuscript; up/down arrow buttons |
| [10.png](agent-work/2026-11-01-ui-wave-5/10.png) | A row with its blue scrollspy line |
| [11.png](agent-work/2026-11-01-ui-wave-5/11.png) | Research rows and an indented PDF row at mismatched x |
| [12.png](agent-work/2026-11-01-ui-wave-5/12.png) | Research source form: "Review required details" wrapped in a narrow column |
| [13.png](agent-work/2026-11-01-ui-wave-5/13.png), [14.png](agent-work/2026-11-01-ui-wave-5/14.png), [15.png](agent-work/2026-11-01-ui-wave-5/15.png) | Notes tab: hint text, "Add note" butting into an unlabelled text area |
| [16.png](agent-work/2026-11-01-ui-wave-5/16.png) | "Full citation again" menu clipped off the panel's left edge |

### 5.5 Owner screenshots, wave 6: `agent-work/2026-11-02-ui-wave-6/shots/` (untracked; file 2026-11-02; descriptions from `REQUEST.md` unless seen)

| Image | What it shows |
|---|---|
| [1.png](agent-work/2026-11-02-ui-wave-6/shots/1.png) (seen), [2.png](agent-work/2026-11-02-ui-wave-6/shots/2.png) | Another app's compact line rail with a hover card: the owner's reference |
| [3.png](agent-work/2026-11-02-ui-wave-6/shots/3.png) | Command palette shortcut pushed against the right edge |
| [4.webp](agent-work/2026-11-02-ui-wave-6/shots/4.webp) | Settings hugging the left; sidebar options inside General |
| [5.png](agent-work/2026-11-02-ui-wave-6/shots/5.png) | Comment and scissor buttons greyed at the end of the toolbar |
| [6.webp](agent-work/2026-11-02-ui-wave-6/shots/6.webp) | Sidebar at 150 % with long per-row lines |
| [7.png](agent-work/2026-11-02-ui-wave-6/shots/7.png) | "Give these words a home" footer |
| [8.png](agent-work/2026-11-02-ui-wave-6/shots/8.png) | Grey box behind the card toggle and plus (Color) |
| [9.webp](agent-work/2026-11-02-ui-wave-6/shots/9.webp), [10.png](agent-work/2026-11-02-ui-wave-6/shots/10.png) (seen) | Projects row at rest; hovered, with the trash icon drawn over "2026" |
| [11.png](agent-work/2026-11-02-ui-wave-6/shots/11.png) | Notes tab with the "Ideas and reminders" hint and stacked dividers |
| [12.webp](agent-work/2026-11-02-ui-wave-6/shots/12.webp) | Split view with the sidebar over the toolbar's left end |

### 5.6 Owner screenshots, wave 7: `agent-work/2026-11-04-ui-wave-7/shots/` (untracked; file 2026-11-03 for 3 to 11, 2026-11-04 for 16 to 19; descriptions from `REQUEST.md` unless seen)

| Image | What it shows |
|---|---|
| [3.png](agent-work/2026-11-04-ui-wave-7/shots/3.png), [4.png](agent-work/2026-11-04-ui-wave-7/shots/4.png) | Rail lines growing when the rail is hovered, but not when a row is |
| [5.png](agent-work/2026-11-04-ui-wave-7/shots/5.png) | Google Docs ruler (reference) |
| [6.png](agent-work/2026-11-04-ui-wave-7/shots/6.png) | Sidebar in Color: the hierarchy the owner found off |
| [7.png](agent-work/2026-11-04-ui-wave-7/shots/7.png) | Find in project with the Cmd-K hint |
| [8.png](agent-work/2026-11-04-ui-wave-7/shots/8.png) (seen) | Google Docs toolbar: "Normal text", "Arial", "11" without boxes (reference) |
| [9.png](agent-work/2026-11-04-ui-wave-7/shots/9.png) | Snapshot page with the title indented from the text |
| [10.png](agent-work/2026-11-04-ui-wave-7/shots/10.png), [11.png](agent-work/2026-11-04-ui-wave-7/shots/11.png) (seen) | Docked versus floating sidebar left edges; 11 shows boxed toolbar dropdowns, a bold coloured heading and "N words" rows |
| [16.png](agent-work/2026-11-04-ui-wave-7/shots/16.png) | Split icon crowding the rail |
| [17.png](agent-work/2026-11-04-ui-wave-7/shots/17.png) | Section header chevron position |
| [18.png](agent-work/2026-11-04-ui-wave-7/shots/18.png) (seen) | Bottom rows with hairlines between them |
| [19.png](agent-work/2026-11-04-ui-wave-7/shots/19.png) | Research panel dividers and helper texts |

Waves 2, 3, 8 and 9 have no images in the repo. Their native captures were kept in `node_modules/.cache/`, outside version control (wave VALIDATION files).

### 5.7 Owner fixes, 2026-11-11: `agent-work/2026-11-11-owner-fixes/` (untracked; file 2026-11-11; all seen)

| Image | What it shows |
|---|---|
| [1.png](agent-work/2026-11-11-owner-fixes/1.png) | Sources tab with the "Text-only notes" block and no delete control |
| [2.webp](agent-work/2026-11-11-owner-fixes/2.webp), [3.webp](agent-work/2026-11-11-owner-fixes/3.webp) | Floating sidebar; in a fragment the area behind the title is white instead of desk grey |
| [4.png](agent-work/2026-11-11-owner-fixes/4.png) | Top ruler on the paper; side ruler with grey bands |
| [5.png](agent-work/2026-11-11-owner-fixes/5.png) | Sidebar row soft when hovered (blur report) |
| [6.png](agent-work/2026-11-11-owner-fixes/6.png), [7.png](agent-work/2026-11-11-owner-fixes/7.png) | Settings: stray "Choose Files" and a tall "Add font..." on its own row |
| [8.png](agent-work/2026-11-11-owner-fixes/8.png) | Google Docs font menu with a "RECENT" section (reference) |
| [9.png](agent-work/2026-11-11-owner-fixes/9.png) | Two grey rules before "General" |
| [10.png](agent-work/2026-11-11-owner-fixes/10.png) to [14.png](agent-work/2026-11-11-owner-fixes/14.png) | Text at rest versus hovered: crisp versus soft (Projects row, project title, tabs) |
| [15.png](agent-work/2026-11-11-owner-fixes/15.png) | Hovered toolbar icon, crisp: the "fixed top bar" the owner sent as the model (chat 2026-11-11 19:50) |
| [blur/cmp-sidebar.png](agent-work/2026-11-11-owner-fixes/blur/cmp-sidebar.png) (seen), [blur/cmp-projects.png](agent-work/2026-11-11-owner-fixes/blur/cmp-projects.png) | Enlarged comparison stacks: rest, old stroke, thin stroke, 0.3 px shadow (row 4, chosen), 0.5 px, 1 px, real Futura Bold |

### 5.8 Home stretch, 2026-11-12: `agent-work/2026-11-11-home-stretch/notes/` (33 PNGs, git 2026-11-12)

Named `HS<n>-<light|dark>.png`, `HS6-after-*.png` and `review<N>-hs<n>-<subject>-<light|dark>.png`. They show square checkboxes (HS3; [HS3-light.png](agent-work/2026-11-11-home-stretch/notes/HS3-light.png) and its dark twin were re-saved on 2026-12-03, so they are later pictures, not the 11-12 originals), the docked sidebar title aligned to the top bar ([review1-hs4-full-light.png](agent-work/2026-11-11-home-stretch/notes/review1-hs4-full-light.png)), top-level sections (`review2-hs9-*`, `review4-hs9-*`), the floating sidebar in Read (`HS6-*`, `review3-hs6-*`), and the spacing popover (`review1-hs2-spacing.png`).

### 5.9 Layout primitives, 2026-11-12 and 11-13: `agent-work/2026-11-12-layout-primitives/` (untracked)

- [gallery/index.html](agent-work/2026-11-12-layout-primitives/gallery/index.html): 25 surfaces, before (the `1361f1e` build, file 2026-11-12 17:30) and after (22:36), light and dark, 1440 x 900, 100 PNGs in `gallery/before/` and `gallery/after/`. Example pair: [before](agent-work/2026-11-12-layout-primitives/gallery/before/editor-sidebar-light.png) and [after](agent-work/2026-11-12-layout-primitives/gallery/after/editor-sidebar-light.png) of the sidebar ("Add header", 15 px title, even rhythm).
- `notes/` (351 PNGs, untracked, file 2026-11-12 and 11-13): per-task proofs `T<n>-<surface>-<light|dark>.png` and reviewer shots `review<A-H>-*`, for example the 190 px sidebar checks ([reviewE-190-rest-light.png](agent-work/2026-11-12-layout-primitives/notes/reviewE-190-rest-light.png)). The `T12-*` and `T7-*` files were re-saved on 2026-12-03 and show a later state (inferred from their dates and a ninth swatch).

### 5.10 Projects outline, 2026-11-22 to 11-23: `agent-work/2026-11-22-projects-outline/` (176 images, untracked)

- `reviews/shots/` (96): `<case>-<width>-<light|dark>.png` at 1280, 900 and 600 px. [tree-1280-light.png](agent-work/2026-11-22-projects-outline/reviews/shots/tree-1280-light.png) (seen) shows the three-level outline, with the document icon still on project rows. [sortmenu-open-light.png](agent-work/2026-11-22-projects-outline/reviews/shots/sortmenu-open-light.png) (seen) shows the Sort by, Direction and Folders menu.
- `reviews/shots2/` (51): repair checks.
- `notes/ob*-shots/`: per-task shots, for example [band-dark.png](agent-work/2026-11-22-projects-outline/notes/ob6-shots/band-dark.png) (seen), the pinned band with pins after the name, before they moved into the icon slot.

The folders batch (11-18) kept its screenshots in `test-results/`, which is not in the repo.

### 5.11 Make it yours, 2026-12-01 to 12-03: `agent-work/2026-12-01-make-it-yours/notes/` (100 images: 64 PNGs plus subfolders; all committed, git 2026-12-01 to 12-05)

- [looks-for-owner/](agent-work/2026-12-01-make-it-yours/notes/looks-for-owner/): the five looks as built, shown to the owner (Paper, Sepia, Night, High contrast in light and dark), and the dimmed Theme row.
- `my09c-general-*`: the first Settings tabs. `my69-*-{1440,800}`, `my69-narrow-*`, `my69-wide-*`: Settings rows after the alignment repair at several widths.
- `my14-projects-*`: custom columns. `my48-peek*`: Space to peek, including a v1 caught mid-animation. `my48-trash-*`.
- `MY17-shots/`: density. `my12-shots/`: toolbar customise. `my14b-shots/`: the app-styled date and choice fields.
- The hand-test screenshots were kept in `node_modules/.cache/`, outside the repo.

### 5.12 Final polish, 2026-12-06: `agent-work/2026-12-05-final-polish/owner-shots/` (23, untracked; file 2026-12-06; descriptions from `OWNER-DECISIONS.md` and file names)

| Image | What it shows |
|---|---|
| [01-item27-fragment-library.png](agent-work/2026-12-05-final-polish/owner-shots/01-item27-fragment-library.png) | Fragment library with every fragment fully expanded: crowded |
| [02-item25-title-vs-research.png](agent-work/2026-12-05-final-polish/owner-shots/02-item25-title-vs-research.png) | Sidebar title versus the "Research" heading; different backgrounds in dark |
| [03-item19-trash.png](agent-work/2026-12-05-final-polish/owner-shots/03-item19-trash.png) | Narrow Trash dialog, rows inset, buttons not in a column |
| [04-new-selection-bar.png](agent-work/2026-12-05-final-polish/owner-shots/04-new-selection-bar.png) | The selection bar (owner: remove it) |
| [05-item11-projects-column.png](agent-work/2026-12-05-final-polish/owner-shots/05-item11-projects-column.png) | A custom column drawing an extra short grey line per cell |
| [06-item10-prose-issues.png](agent-work/2026-12-05-final-polish/owner-shots/06-item10-prose-issues.png) | Prose check in cards not using its space |
| [07-item9-history-preview.png](agent-work/2026-12-05-final-polish/owner-shots/07-item9-history-preview.png), [08-item9-history-sidebar.png](agent-work/2026-12-05-final-polish/owner-shots/08-item9-history-sidebar.png) | Version preview as a narrow raw text dump; sidebar filled with "Automatic recovery" rows |
| [09-item8-shortcut-rows.png](agent-work/2026-12-05-final-polish/owner-shots/09-item8-shortcut-rows.png) | Shortcut rows the owner wants removed |
| [10-item7-words-field.png](agent-work/2026-12-05-final-polish/owner-shots/10-item7-words-field.png) | Prose check "Words, comma separated" field cut off |
| [11-item6-look-file.png](agent-work/2026-12-05-final-polish/owner-shots/11-item6-look-file.png), [12-item6-template-file.png](agent-work/2026-12-05-final-polish/owner-shots/12-item6-template-file.png) | Native "Choose File -- no file selected" controls |
| [13-items4-14-rules-footer.png](agent-work/2026-12-05-final-polish/owner-shots/13-items4-14-rules-footer.png), [17-item4-footer-rows.png](agent-work/2026-12-05-final-polish/owner-shots/17-item4-footer-rows.png) | Checkbox rows with uneven spacing; the "Every project" marks |
| [14-item5-context-menu.png](agent-work/2026-12-05-final-polish/owner-shots/14-item5-context-menu.png) | Sidebar right-click menu cut at the top, needing a scroll |
| [15-item13-export-panel.png](agent-work/2026-12-05-final-polish/owner-shots/15-item13-export-panel.png) | Export settings with too much text |
| [16-item12-caret.png](agent-work/2026-12-05-final-polish/owner-shots/16-item12-caret.png) | The oversized caret and selection colour block |
| [18-item3-reset-text.png](agent-work/2026-12-05-final-polish/owner-shots/18-item3-reset-text.png) | Wordy text after "reset settings" |
| [19-item2-setup-block.png](agent-work/2026-12-05-final-polish/owner-shots/19-item2-setup-block.png) | Setup save and load block; a button wrapping to two centred lines |
| [20-item1-two-defaults.png](agent-work/2026-12-05-final-polish/owner-shots/20-item1-two-defaults.png) | The Look list ending in a second "Default" |
| [21-checkbox-lists-footer.png](agent-work/2026-12-05-final-polish/owner-shots/21-checkbox-lists-footer.png), [22-checkbox-lists-toolbar.png](agent-work/2026-12-05-final-polish/owner-shots/22-checkbox-lists-toolbar.png), [23-checkbox-lists-prose-rules.png](agent-work/2026-12-05-final-polish/owner-shots/23-checkbox-lists-prose-rules.png) | Three checkbox lists laid out three different ways (grip-checkbox-name; grip-name-checkbox; checkbox-name) |

---

## Gaps and contradictions

- **Missing chats.** Owner chats before 10-16 are not in the transcripts. The owner-fixes, home-stretch and layout chats were held one folder up and were found only by searching other session folders. Some batches (the shelved batch, the outline repairs) have no recorded owner verdict.
- **Unchecked hover fix.** The owner's own judgement of the text-shadow hover in the real app is not recorded. Neither is a native run for the layout-primitives batch.
- **Motion test failure, wave 5.** The Fable review called it a wave-5 regression. A coordinator decision (`team/DECISIONS.md` 2026-11-02T10:40) calls it a test race that also happens on the earlier build. This file does not resolve that.
- **Wave 3 page splits.** The wave-3 `VALIDATION.md` first records whole-paragraph moves; the commit records Word-style splits. The commit is later.
- **Old hashes.** `docs/app-history.md` cites pre-rewrite hashes (see "How to read this").
- **Rewritten screenshots.** Some screenshots in older folders were rewritten on 2026-12-03 by later test runs (sections 5.8 and 5.9). Treat those as later pictures.
- **Unnamed wave 1.** The "UI polish" pass is called wave 1 here only by inference: wave 2 is the first numbered wave.

## 2026-12-07 addendum -- the final-polish round

Written after the fact from the task notes in `docs/agent-work/2026-12-05-final-polish/notes/`. Look and layout changes in this round: the product is Writing Software, with a two-letter logo and a navy icon; the interface font is the system font by default; Settings is one wide popover with six tabs and Export a 320 px popover; every dialog has one X and one of three widths; the sidebar is a list only, its bottom rows sit at the bottom in floating mode too, and Research has a line rail; panels hide the scroll bar and fade the cut edge; headings of Research, Fragment library and Versions share one style; fragments start closed; Prose check issues are flat rows; a version opens as pages; a footnote number shows a note peek in the margin. Not yet seen by the owner in the real Mac app.
