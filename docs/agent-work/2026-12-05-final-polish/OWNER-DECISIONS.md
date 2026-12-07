# Final polish round -- owner decisions (2026-12-06)

The owner's answers to RESEARCH.md, in the owner's words where possible. No plan written yet (owner: "Don't yet write a plan").

## Decided

1. **Opus review comes first.** The Opus review of the hand-test report (HANDTEST-RESULTS.md) runs before the next wave is designed, in case it changes anything.
2. **Line 9 / T503 (start where you stopped): not fixed.** Remove the option from Settings. It is the "Resume where I stopped" choice of `general.launch` (src/settings/defs/launch.ts). The other two choices stay. Plan detail still open: what a stored `"resume"` value turns into (suggest: treat as "Show the Projects page"; the parse must not break; key `personal-word.restoreTabs` stays).
3. **Lines 85/87 / T504 (backup on quit): closed.** The writing saves either way, so the issue is closed. The one-hour rule stays. HANDTEST.md lines 85/87 expect a fresh folder on every quit; the sheet is wrong, not the app. Line 47 (backup-failed notice replacing the Trash Undo notice) is NOT closed; it is in group B.
4. **Line 77 / T505 (smart quotes off still curls): scrapped.** Not fixed.
5. **Line 18 / T506 (footer drag) -- REVISED by the owner the same day (supersedes the first answer):** the toolbar list already drags well in Settings (owner). The footer list in Settings must drag the same way. Dragging happens only in Settings, never in the footer of an open project. The real problem is looks: draggable checkbox lists look different from other checkbox lists. Every checkbox list in Settings must be laid out the same way in every section: `[dots] [checkbox] [setting name]`, and more compact (less vertical space). Today: footer list = grip, checkbox, name, roomy rows (owner-shots/21); toolbar list = grip, name, then "Show" checkbox far right (owner-shots/22) -- must change to grip, checkbox, name; Prose check Rules = checkbox, name, no grip, different alignment and spacing (owner-shots/23). Confirmed by the owner 2026-12-06: lists that cannot be reordered (Prose check Rules) show no dots but put the checkbox and name in the same columns and spacing as the draggable lists. Code: the extra height and inset come from `.row` (min-height --row-height, padding-inline --edge, src/components/layout.css:78-84) on FooterItemsList.tsx and CustomiseToolbar.tsx rows (RESEARCH.md item 4). Also: find out why the footer list failed to drag in the hand test when the toolbar list (same hook) works for the owner.
6. **Group B: fix all that can be fixed:** 47 (backup-failed notice hides Undo), 30 and 76 (undo after a sidebar change), 82 (Cmd+End; first check whether Cmd+Down works), 127 (export typeface box cuts its text), 45c ("Loaded n shortcuts" note), 60 (Escape clears picked rows).
7. **Group C: fix all 29 notes.** Items 13 (export panel) and 23 (Page tab) still need design work with the owner before planning.

8. **Selection bar: remove it** (owner-shots/04 shows it). It is the "Selection bar" choice of the toolbar mode setting (`toolbar.mode` = "selection", src/settings/defs/toolbar.ts:36-49). Plan detail: a stored "selection" value must fall back to the full bar; keep the setting id.
9. **Item 1: delete the second "Default" look -- yes.** There is no control in the app that deletes a custom look (only `deleteCustomLook` in code, used by setup-load Undo), so the owner cannot remove it today. The plan adds a way (e.g. "Delete this look" for custom looks) and stops a loaded look from taking a name already in use; the owner then deletes the stray one, or the plan removes it once in the app with the owner's go. Never edit app data files directly.
10. **Item 26 confirmed (2026-12-06):** in floating mode the bottom rows (Read manuscript, Comments, History/Snapshots, Settings) stay at the bottom of the window, as in the docked sidebar, instead of riding up under the last section. Reverses design-system.md:396 ("the list hugs its content", "bottom rows follow Research"); code src/components/floating.css:54-59, src/organization/organization.css:166; test tests/floating.spec.ts:112-150.

## Screenshots received (saved in owner-shots/)

20 screenshots, named by the item they show: 1, 2, 3, 4, 5, 6 (look file and template file), 7, 8, 9 (sidebar and preview), 10, 11, 12, 13, 19, 25, 27. Not received: 26 (floating sidebar row placement).

What they settle:
- 11 (05-item11-projects-column): the custom column "Hello" ("Yes" values) draws a short grey line under each cell, separate from and inset from the full-width row line -- the "extra grey line".
- 25 (02-item25-title-vs-research): sidebar title "Hello Angela" vs the "Research" aside heading; the aside background differs from the sidebar.
- 27 (01-item27-fragment-library): the "fragments bar" is the Fragment library aside: each fragment shows title, meta line, serif preview, Show all, Insert at cursor, section dropdown + Append, Open in editor, delete, Tags -- every fragment fully expanded.
- 9 (07/08): the sidebar under "Snapshots & history" fills with dozens of "Automatic recovery" rows; the version preview in the right panel is a narrow raw text dump.
- 6 (11/12): native "Choose File -- no file selected" shows under Look file and under Template file.
- 2 (19): the "Use this project's page and export settings for new projects" button wraps to two centred lines, with a stray "Clear" below.
- 19 (03): Trash rows are inset from the dialog's top rule, Restore/Delete now are not in a column, dialog narrow.
- 1 (20): the second "Default" is the last entry of the Look list.
- 5 (14): the sidebar context menu is cut at the top ("Open" half hidden) with only ~11 rows.
- 04-new-selection-bar: the selection bar. Owner: remove the feature (decision 8).

## Still open (from RESEARCH.md, not answered this time) -- SUPERSEDED: all answered 2026-12-06, see "Remaining design questions" below

The 15 owner decisions at the end of RESEARCH.md minus those settled above (1 backup-on-quit, 2 tab-mode section, 3 smart quotes are now moot). Remaining: export popover contents (13), Settings layout and Page tab rows (15/23/24), "Every project" mark (14), system font migration (29), "Recently deleted" wording (20), X close scope (18), shortcut rows hidden where (8), scroll bars (22), sidebar version list (9), What's new highlights and link (28), shortcut groups open/closed (16), duplicate look names (1). Item 26 and the non-draggable list layout are now settled.

## Answers to the hand-test review questions (owner, 2026-12-06, by buttons)

Questions from REVIEW-handtest.md.
1. Footer drag by hand in Settings ("Page count", from the name and from the empty part of the row): **both reorder.** Line 18's failure was the computer-use drag, not the app. T506 stays as rescoped (same [dots][checkbox][name] layout); the new shared row must keep both ways of starting a drag working.
2. Fast quit (Cmd+Q right after the last key, lines 1 and 122): **not tried yet.** Still a retest for the round.
3. Cmd+Z in the find bar right after Replace all: **yes, it should undo the replace.** Joins group B with 30/76 (hand-test lines 58 and 125).
4. "Smart quotes and dashes" checkbox: **remove it**, and say in limitations.md that the Mac curls quotes itself. Trap: saved setup files reject unknown setting ids (src/settings/setupFile.test.ts:77 uses "typing.smart"), so old .pwsetup files that contain the retired id must still load.
5. File > Print opening the PDF in Preview: **not tried yet.** Reproduce first (hand-test line 31).

## Remaining design questions (owner, 2026-12-06, by buttons)

Item numbers are the UI-BUGS.md notes; options were framed from RESEARCH.md R3-R5.
- **13 Export.** Owner's own words: "make the export popover a full screen popover that shows up in the middle of the screen over the project. include these controls and the whole page popover will give it room to breath." So: Export opens as a large centred popover over the project (like Settings), holding font size, line spacing and first-line indent (they have no other control). Margins and page numbers come out (toolbar Page setup edits them). Grey help text cut.
- **15/23/24 Settings layout.** Theme folds into Look, the Sidebar tab into Appearance, Settings is one popover in both places. The Page tab goes: its per-project rows (typeface, paragraph look, hyphenate, footer text, number style, body starts at, notes, table of contents, line length) move to a "This document" section at the bottom of the Writing tab.
- **14 Scope mark.** Show "This project" only on the rows that really are per project (about 17); app-wide rows get no mark.
- **29 System font.** Default interface font becomes System, and a saved Futura is moved to System once (one-time migration; keep the key `folio.workspace.interfaceFont`; anyone may pick Futura again; the logo stays Futura).
- **20 Wording.** Trash becomes "Recently deleted"; action "Move to Recently deleted", notice "Moved to Recently deleted" with Undo; the permanent button stays "Delete now". The Mac's own Trash wording, ids and keys stay.
- **18 X close.** Every dialog (the shared ModalFrame) gets the same X at the top right; plain Close buttons at the bottom go. Cancel/Save-type buttons stay where they mean something.
- **8 Shortcuts list.** Hide colour, highlight and align actions from Settings > Shortcuts only; they stay in the palette and Format menu, and saved keys on them keep working.
- **22 Scroll bars.** Certain: hide them in menus, popovers and panels. Owner leans to hiding them everywhere. Owner's preferred cue, if possible: the line rail's small horizontal marks (as in the sidebar) for the Research panel, and maybe for moving around Settings ("not sure"), but definitely not for popovers. Owner: "Its an open question to be further discussed in the planning phase."
- **9 History.** No versions in the sidebar; the History panel and time slider stay; clicking a version shows it read-only as normal pages in the main area.
- **28 What's new.** A short "Highlights" list per version (agent drafts, owner approves) and a link to the GitHub Releases page.
- **16 Shortcut groups.** Start closed, remember which are open, and typing in search opens groups with matches.
- **1 Look names.** Loading a look whose name is taken loads it as "<name> 2" (next free number). The stray "Default" is still to be deleted by the owner from the app once a delete-look control exists.

## Answers to the plan review (owner, 2026-12-06 evening, by buttons)

Asked after a review of the first draft plan (kept as PLAN-draft1-superseded.md).
- **Plan shape.** Owner's words: "Re cut into waves - maximized for parallelism". Same scope and decisions as the first draft, rewritten as wave-ordered task cards.
- **22 Scroll bars: SETTLED.** Research gets the line rail. The Projects page and the manuscript (and other main reading views) keep the Mac scroll bar. Settings, menus, popovers and side panels hide the grey bar and show the same edge fade the sidebar already uses (src/components/scroll-fade.css) so it is clear there is more. Popovers and Settings get no rail.
- **Private screenshots.** Owner said yes to taking them out of the unpushed commit. Done 2026-12-06: old local commit e875d03 was replaced by 3648d34, which holds no images; owner-shots/ is in .gitignore; the 23 files stay on disk. `git log origin/main..main --stat -- docs/agent-work/2026-12-05-final-polish/owner-shots` now prints nothing.
- **Not asked, treated as decided unless the owner says otherwise:** no numerical settings budget; a new setting goes through the existing design review (the first draft stated this as an owner choice, but no answer was on record).

## Added by the owner while the plan was being rewritten (2026-12-06, late)

In the owner's words:
1. "could we add a hover peek [on] a citation or footnote marker in the manuscript. A writer rereading a sentence often has a small question: Which source was that? Opening Research costs them their place in the paragraph. A peek could answer with the note as written, including its source and page number when present. Clicking the marker would still open the full note or source." -> plan task FP3D.
2. "this could be a big thing. I want to change the name of the software to 'Writing Software' - this means a new dock icon and icon on the top left corner. That Icon should stay futura. The repo has been renamed 'Writing-Software'" -> plan tasks FP04 (pictures to pick from), FP40 (the rename), FP41, FP42.

Architect's reading, not yet confirmed by the owner: the peek also shows in the Read view and has a keyboard action; "icon on the top left corner" is the Futura logo on the Projects page (today the words "Personal Word"); only text a person reads changes, and every saved-data name stays (identifier com.folio.writing, folio.* and personal-word.* keys, file-format markers, .pw* extensions, the personalword:// link scheme, the program name folio). The project folder "Project 13 - Word Processor" keeps its name.

## Answers on the second draft (owner, 2026-12-06 late, by buttons)

- **Note peek: "Margin only, never over text".** The note shows in the right margin beside the line, only when the margin has room; on a narrow window nothing shows. (Plan FP3D. The architect's reading "editor and Read view" stands for where it works; "a small card over the text" was rejected.)
- **Rename: "Visible name only".** Everything a person reads says Writing Software; saved-data names stay (plan Decision 16).
- **Synopsis and status** (lost with card view). Owner's words: "We don't don't need the synopsis or status stuff. Keep the data, no editing that stuff does not need to be visible." So: data and exports untouched, shown and edited nowhere (plan FP37).
- **Version: 0.5.0.**

## The logo is locked before the plan starts (owner, 2026-12-06, after the second draft)

In the owner's words: "You can commit and post the plan but do not join the board yet as coordinator. before we actually start the plan, I want to lock in the logo. ifi locking in the logo now would be a problem for the plan hold off on the plan approval. [...] definitely need true futura bold and we are going to make multiple color options but I want to lock down the actual logo first. [...] I think 01 is the cleanest at the moment but i want to see a few options you come up with 06 and 09 could be something - 09 needs the top of the s to be intertwined with that righ part of the w and come in front, and I think the actual moment of intersection could be better in all of them wiht more subtlety."

- The plan is committed locally (24c72cd) and is NOT approved and NOT started. Nobody joins the board as coordinator until the owner says so.
- Order: lock the mark (shape only, navy and white) -> colour options (plan FP04) -> plan approval -> FP00.
- Locking the logo first is no problem for the plan: FP04 already starts from the locked mark.
- The owner's two reference pictures are in `logo/reference/`. Round 1 (ten options, 10 to 19, with feedback on 01 to 09) is in `logo/round1/`; read `logo/round1/NOTES.md`.
- Not settled: what "post the plan" means (asked by button). Nothing has been pushed.

## Logo round 1 answers (owner, 2026-12-06, by buttons)

- **Direction for round 2: "18 -- no crossing"** (the S dropped beside the W's right leg, nothing overlaps). The owner did not pick 10, 13 or 14.
- **Leaning S: "Tilt is fine".** The upright Futura Bold S tilted to the W's angle counts as true Futura Bold.
- **"Post the plan" means: "Put the tasks on the board"** -- add the plan's tasks to the team board now, with nobody joining as coordinator and nothing starting. Not a push; nothing goes to GitHub.
- Done on 2026-12-06: the tasks are on the board as T511-T559, added as the user (nobody joined). FP00 is T511 and every other FP task waits on it, so nothing can be claimed before the owner approves. Four gate tasks (T516, T528, T537, T552) were added so that each wave waits on the gate of the wave before it (plan Decision 14); they are not cards in the plan.

## The mark (owner, 2026-12-06, by button, logo round 2)

- **"18a -- closer".** The W with a leaning S dropped beside its right leg, the gap at the W's foot a sliver, nothing crossing. Saved as `logo/mark.svg` (plain outlines) and `logo/mark.png`. Colours and the top-left logo are still to choose (plan FP04).

## Icon colour and top-left logo (owner, 2026-12-06, by buttons; pictures in `logo/colours/`)

- **Icon colour: "A -- navy, white letters".** Navy `#0a1a4a` tile, both letters white. Drawing: `logo/colours/icon-A.svg`.
- **Top-left logo: "4 -- letters only".** Just the W and S in the text colour, no tile and no words (the owner did not take the recommended "words alone").
- These are plan FP04's two answers, given before the plan starts. PLAN.md (FP04, FP40 and open question 4) was updated to say so; that edit was committed in the Wave 0 commit (c952999).

## The four looks from FP03 (owner, 2026-12-07, by buttons; pictures in `options/`)
- (a) Export popover: **neither** a-1 nor a-2. Owner: "That can be much more compact. Neither." A new round of compact pictures is made by FP03b (board task) before FP34 builds it; FP34's "size wide" and "wider than 800 px" give way to the owner's pick.
- (b) Writing > "This document": **b-2**, three small headings (Type, Page numbers and notes, Contents). FP31 builds it.
- (c) Wide popover: **c-1**, 920 px. FP22/FP30 build it.
- (d) Shared heading style: **d-1**, 15 px semibold. FP38 builds it.
- (a) Export, second round (owner, 2026-12-07, by button; pictures in `options-export/`): **e-2**, a 320 px popover under the top-bar Export button, export actions first as menu rows, then a thin line, then Font size, Line spacing, First-line indent and Include bibliography one line each. Export stays in the top-right corner (the owner chose this knowing note 13 had asked to move it). FP34 builds it.
- (a) Export, changed (owner, 2026-12-07, minutes later): **e-1** instead of e-2: the same 320 px popover under the Export button, settings first (Font size, Line spacing, First-line indent, Include bibliography), a thin line, then the export actions as menu rows. FP34 builds e-1.

## Overnight run (owner, 2026-12-07 night, by buttons)
- Finish the whole plan overnight except the screen checks (Wave 2 gate early look and FP44 wait for the owner). Nothing is pushed.
- Up to 3 Opus reviewers at once for Waves 2-4.
- FP42 Highlights: the coordinator drafts them; the owner approves or changes them on waking.
- FP43 builds the app (`npm run tauri build`) overnight.
- "Include bibliography" stays in the Export popover (plan Open question 2).
