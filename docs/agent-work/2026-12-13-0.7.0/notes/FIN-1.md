# FIN-1a (T1063) -- the documents, everything except the scrolling view

Agent w3-sonnet-a (Sonnet). Status: CLAIMED (documents only; nothing run in the Mac app). Documents edited: docs/design-system.md, docs/user-guide.md, docs/limitations.md, docs/architecture.md, docs/validation.md, README.md. Not touched: AGENTS.md, docs/changelog.md, any version number, src, tests.

## Ledger rows (each named; status)
- WR-a: done. design-system "Command palette": it lists every action that can run now, editor actions included (source: src/app/paletteCommands.ts, no scope filter).
- WR-b: done. design-system "Reordering" (bottom rows reorder) and "Sidebar right-click menu" (Duplicate, Copy link, bottom-row Move up/Move down); user guide "Copy Link" -> "Copy link" (src/actions/defs/links.ts menuLabel).
- WR-c: done. design-system "Floating layout": Settings removed from the destination pages.
- WR-d: done. design-system "Focus mode": sidebar and footer hide only when ticked (src/settings/defs/focus.ts defaults), split view hides the bar too (WS-m, WS-11 line).
- WR-e: done. Five tabs with no project (SettingsPage.tsx `NEEDS_PROJECT`), four sort groups, Export popover rows (Section headings, PDF engine; src/export/ExportMenu.tsx). design-system, user guide.
- WR-f: done in design-system "Sidebar selection" (Research lit while its panel is open; SB-1). AGENTS.md line below.
- WR-g: done. design-system "Floating layout": the docked list fades its cut edge too (FP37 stands).
- WR-h: left for T1028 (it names the Scroll through sections switch). Reason: SC card, hidden view.
- WR-i: done (the approved defaults as rules): design-system "Written rules added in 0.7.0" (group label look, chosen-row tick, date form, British spelling, project-tab ring, child rows, folder names bold) plus the DEFAULTS rows listed below.
- WR-j: done. design-system "Quiet scrolling": Settings popover content and Prose check list fade (with ST-n).
- WR-k: done. limitations hyphenation bullet: Typst PDFs hyphenate when Hyphenate words is on; Classic never (src-tauri/src/typst_export/tests_blocks.rs `hyphenation`); user guide line corrected.
- WR-l: done. limitations: "Section headings in exports" (Read's contents uses section titles, exports' heading levels 1 and 2), "Recently deleted cleanup runs once per launch" (src/app/overlays/TrashSweep.tsx `swept` ref); "Body starts at" roman numerals not in Page view was already in the MY51 bullet.
- FX-w: done. limitations "The PDF engines and Word differ" (PLAN-FX.md line 439).
- WS-q: done. design-system "Sidebar selection" child rows under the Comments row (PLAN-SB.md line 12); user guide Comments.
- ST-n: done (with WR-j). ST-o: done (five tabs, no Goals; design-system, user guide).
- PJ-d: done (four groups, no 320 px cap; design-system, user guide already named them). PJ-l: done (folder names bold; design-system Projects page, written rules).

## Lines changed, with source
limitations.md (Part 1 and 2): Classic refusal wording (FX-D9); hyphenation (WR-k); contents sentence (RD-1, code check src/export/docx/index.ts); Typst failure text and Print (FX-2, FX-D1, FX-D2, FX-D15); Hebrew search (FX-13); rail Tab stop (KB-15); Focus mode in split view (WS-11); fade exceptions (ST-n); peek notice (FX-12); new bullets: not run in the Mac app, pictures blob: (FX-1), page breaks and zoom (FX-11), PDF engines and Word (FX-w), Word page X of Y (FX-9), section headings (RD-1, RD-11), Read title page (RD-12), APA (RD-2, RD-4, PJ-8), damaged tables (OW-2, OW-5, OW-6), Cmd+Z after Cite here (FX-5), narrow windows (WS-1, WS-16/19, Decision 30), Recently deleted once per launch (WR-l); Part 2 entry.
user-guide.md: Export popover rows, Copy link, Go to formatting bar (MN-10), Align centre (MN-5), hyphenation, Dimmed text opacity (ST-8), Snapshots & history, PDF find colours (PD-8), Settings tabs and scope marks (ST-15), Used in and Delete source (RS-4, RS-5, RS-13), Keep as fragment undo (FX-6), peek notice (FX-12), several-rows menu (MN-23), and a new "New in 0.7.0" part covering the workspace (WS-1..WS-20), keyboard (KB-6..KB-21, OW-3), writing and exports (FX-10, FX-16, FX-19, FX-21, MN-10, MN-11, RD-1..RD-12), research and PDF (RS-1..RS-14, PD-1..PD-8), settings (ST-2, ST-4, ST-5, ST-14, ST-15), comments/history/fragments (HS-2..HS-10), Projects page (PJ-1..PJ-12), menus and words (MN-2, MN-3, MN-5, MN-10, MN-11, MN-13, MN-22, LK-1..LK-4).
design-system.md: header paragraph; popover/States/Disabled/Selected (MN-1, LK-3, LK-4, TB-1, TB-9, TB-10); toolbar fold order and measured table (TB-4, TB-5, code overflowRank); line rail, rows, sidebar selection, search (KB-15, KB-17, KB-18, KB-6, KB-7, SB-1, SB-2, SB-5..SB-7, WS-q); reordering and right-click menu (WR-b); floating (WR-c, WR-g); focus mode and shortcuts (WS-11, MN-10); palette (WR-a); settings tabs, Projects page, Export popover, quiet scrolling, Research zones (PJ-5, PJ-2, RD-1, ST-n, RS-5, RS-6); split view (WS-6, KB-13); layout primitives .bar-wrap, .work-column (RS-3, WS-2); zoom (FX-11); checklist items 16 and 17 (Decisions 4, 17); and the new "0.7.0 additions" section.
architecture.md: "0.7.0 additions" (W0-S shell and body, W0-20 MainPane, fit, shared parts, blob:, damaged tables, tests). validation.md: "0.7.0" section from the three commit messages and RD-11. README.md: one bullet (room to write).

## Approved defaults written as rules
Every FX-D, WS W1-W25, SB S1-S7, TB-D1-D7, RS-D1-D23, PD-D1-D8, RD 1-18, ST 1-24, HS H1-H16, PJ1-PJ12, MN M1-M22, KB1-KB15, LK1-LK6 row that a writer or a designer can see is covered in the three documents above, in the lines named; rows that only describe how code is built (W0 W1-W14, FX-D3 internals, FX-D11) are not repeated. Not written: any default whose card was withdrawn (ST 14 and 18, LK5).

## Left for T1028 (place, reason)
- WR-h and AGENTS.md switch line; user guide "Settings > Writing" and View menu entry for Scroll through sections; design-system and architecture: the mode's live editors, stale-write guards, `writing.scrollThroughSections`, `view.scrollThroughSections`, mountRegistry/bodyRegistry/SectionSlots lifetimes; limitations: SC-22 empty last line, SC-23 sidebar jump, SC-9 per-section Undo, SC-5 mode conditions; the paneWriter key's scroll variant; the commit-09cd5ae1 "one shell with a body per section" wording; SC-11 title/footer follow the top third; Decision 28 focus unit in scroll mode.

## For AGENTS.md (not edited)
1. In "Product and UI", sidebar bullet, after "The heading for any section holding what is on screen (main pane or either split pane) is bold": add "A heading is also lit while its own panel is on screen: Research with the Research panel, Fragments with the Fragment library; the floating citation card lights no heading." (WR-f, Decision 17 of the owner decisions)
2. Add: "Nothing is saved by looking: no scroll, resize, tuck, fit, hover or measurement writes to a project or to a saved preference. (Decision 17)"
3. Add: "Only the FIN cards edit docs/*.md outside agent-work, AGENTS.md and README.md; every other card puts its document lines in its notes. (Decision 14)"
4. Add: "A tip is the shared OverflowTip; dates read Dec 12, 2026; interface text uses British spelling; a chosen menu row is a tick; group labels are uppercase 0.04em muted; folder names on the Projects page are bold." (WR-i)
5. Add: "The formatting bar is one Tab stop; each sidebar section, rail, the bottom rows and the Projects rows are one Tab stop with arrow keys." (owner decisions 13, 20)
6. WR-h line (switch location) goes with T1028.

## Changelog highlights (for FIN-2)
Room to write (sidebar tucks, panel narrows, working column, Fit n%); arrow-key lists, one Tab stop each; menus without rings; Read/Bibliography controls row, section headings toggles; Research panel fixed header, per-use labels; PDF pane toolbar and find colours; Settings explanations; Projects page width, search and sort menu; Comments and History tidy; damaged tables repaired on open; dates "Dec 12, 2026"; Typst/Print failures say why; pictures in the built app.

## For the coordinator
- Contradictions: (1) old limitations "Bibliography heading is not listed" vs RD-1/code: Word lists it; followed code and RD-1. (2) KB6 (header row keeps its stops) vs OW-3 (header row one Tab stop, in commit 09cd5ae1): followed OW-3. (3) SC-7 note (damaged table refused on open) is overtaken by OW-2/OW-6. (4) FX-11 page-break limitation is written though the owner's route is undecided (code unchanged). (5) The 112 px pane minimum is a draft number (Decision 30): written as such.
- Intel build text to change later: README.md line 57 ("built for Intel") and docs/distribution.md. Not changed.
- design-system still says in places "Wave" histories; left as history.
- Hand-test lines belong to FIN-3, not written here.

# T1028 -- the scrolling view and the rest of FIN-1 (w3-sonnet-c, Sonnet)

Status: CLAIMED (documents only; nothing run in the Mac app; no browser run). Every sentence below was checked against the code at commit `d500a12b` (`git status` shows `src`, `tests` and `src-tauri` unchanged), not against the notes alone. Documents edited: docs/user-guide.md, docs/design-system.md, docs/architecture.md, docs/limitations.md, docs/validation.md, README.md, docs/distribution.md and this file. Not touched: AGENTS.md (proposed lines below), docs/changelog.md, any version number, src, tests.

## What was added, and where
- WR-h: done. User guide: new "Scroll through sections" part under "New in 0.7.0" (the switch in Settings > Writing > Page "This project", View menu check mark, palette, a key can be assigned in Settings > Shortcuts, off by default, per project; what it shows and leaves out; when it steps aside, pausing with two writing panes; what the title, lit row and footer follow; arrow keys; Undo per section; Cmd+Z right after a switch; the sidebar, jumps, adding and structure changes; Find (Cmd+F within the section with the cursor; the Find bar closes when the view turns on); Focus mode; a PDF beside; saved versions; opening a project (Decision 28); the empty last line; memory) plus a pointer under "Sections and the sidebar" and one sentence under "Undo". One sentence under "Notices" for MAC-1 (the Undo notice does not move while the button is held).
- design-system.md: "Scroll through sections" under "0.7.0 additions" (ids, `VITE_SC_DISABLED`, what is drawn, live and place-holder boxes with the 24 cap, gaps, who holds the scroll, who is "viewed", Focus mode, no new controls); the header paragraph no longer says the view is "not reachable yet".
- architecture.md: "Scroll through sections (0.7.0, CLAIMED)": `writing.scrollThroughSections`, `view.scrollThroughSections`, `VITE_SC_DISABLED`, `VITE_SC_TRIAL`, `scrollState`, one shell per pane (key `project:scroll:editorEpoch`) and one body per live section, `liveSections` and `LIVE_CAP` 24, place-holders, who holds the scroll, the mount token and the four stale-write checks, `SectionHistoryKeeper`, repairs held out of Undo, jumps, arrow crossing, the modules, the tests. The 0.7.0 line on the Writer key now says it is unchanged outside the view.
- limitations.md: five bullets (Mac-only items; memory, accepted limit 5.5 MB over today's JavaScript memory, page structure about 6 MB on top; slower open and the fill-in; Find, Undo and the switch; what it does not do; and the notes that disagree), the "Nothing in 0.7.0 has been run in the Mac app" bullet and the "Editor history belongs to one section" bullet amended, a Part 2 line.
- validation.md: the Wave 2 second-part gate record (from GATE-2b), how to check the view (sc specs, unit specs, five test slots, `PW_BROWSER=webkit`, `VITE_SC_TRIAL`, `SC_MEASURE`, `VITE_SC_DISABLED`, `SC_ROUNDTRIP`, `SC_FIXTURE_ID`), the SC-20 figures, and what only the Mac app can show. The `tests_fonts.rs:131` line is removed (reviewer item 5).
- README.md: one bullet for the view; the top "Download for Mac" link and the "Download it" paragraph and steps kept (the releases page is public); only the Intel sentence changed: the releases so far were built for Intel, on Apple silicon they need Rosetta (untested), an Apple silicon app can be built from source and no release holds one yet (coordinator's correction).
- distribution.md: the intro says the development Mac is Apple silicon and nothing for 0.7.0 is released; the example `verify-release.py` lines no longer fix `x86_64` and `0.1.1`; the blocker "Intel-only availability..." now says what is built and what is not tested; the arm64 build command is given (with `APPLE_SIGNING_IDENTITY=-`). (Registered on the task with `files add` before it was copied in.)
- Reviewer's list "For T1028" in notes/REVIEW-FIN.md, all seven items applied: Typst typeface sentence (1), `--disabled-opacity: 0.65` (2), 65% in the user guide (3), toolbar fold order (4), validation (5: line removed, record added), Research panel foot for Chicago and APA (6), Read's label MANUSCRIPT -- READ ONLY (7; in the user guide I wrote "Read's has the label" because Bibliography's row was not checked).

## Left for T1028 -- each item
WR-h and the switch lines: done. Settings > Writing and View menu: done. Design system and architecture lifetimes, `writing.scrollThroughSections`, `view.scrollThroughSections`, mountRegistry/bodyRegistry/SectionSlots: done. SC-22 empty last line: user guide and limitations. SC-23 sidebar jump: user guide. SC-9 per-section Undo: user guide, limitations (line "Editor history belongs to one section"), architecture. SC-5 conditions: user guide, design system. paneWriter key: architecture. "one shell with a body per section": architecture. SC-11 top-third: user guide, design system. Decision 28 focus unit and reopening: user guide, design system.

## Where the code differs from the notes (code written)
1. Footer page: SC-23's note says the page number follows the whole scroller; SC-11's says it counts within the viewed section. Code (`src/editor/useViewedSection.ts`: `pageAtMiddle` over the viewed section's own top and sheets): within the viewed section. Written so; also in limitations.
2. SC-23b's note: "Undo and split restart the view at the top" (the shell's key follows the editor epoch). Code: the key is `project:scroll:editorEpoch`, so an epoch change does remount the shell, but SC-10 and SC-10c restore the view's anchor and carry measured heights across; written as "the replacement window restores the view's anchor".
3. SC-10b lists a two-frame jump of text below the view as open; SC-10c fixed it. Not written as a limit except "a never-measured section is one sheet tall for a frame or two".
4. SC-7: a damaged table "refused when it opens" is overtaken by OW-2/OW-6 (already in FIN-1a's list).
5. SC-15 repair says deleting several sections still closes a PDF beside; the code at `d500a12b` (`settleRemoval` in `src/App.tsx`) now handles one and many the same way, so I wrote nothing about it.
6. SC-19's suggested limitation about the open-tabs rewrite: written as what the code does (architecture, limitations), not as a rule; "only if the owner agrees" is unanswered.
7. The five test slots: WORKER-BRIEF says three; `scripts/test-slot.sh` has five. Written five.
8. SC-18's repair says leaving the view opens the ordinary writer at the caret (REVIEW-SC-18 item 2); written so.
9. Contradictions between notes that go to limitations and the coordinator: items 1, 2, 3, 4 above (also in the limitations bullet "notes that disagree").

Not written as rules (owner has not decided): the 112 px pane minimum (the existing line says "unless a pane would be under 112 px wide" as what the code does), FX-11's page breaks at zoom (the existing bullet stands as a limitation). No sentence calls either a rule.

## For AGENTS.md (proposed; not edited; start from the uncommitted lines already there)
1. In "Product and UI", after the Floating mode line: "Scroll through sections (Settings > Writing > Page, per project, off by default; also View > Scroll through sections and the command palette; setting `writing.scrollThroughSections`, action `view.scrollThroughSections`) draws every manuscript section in one scroll: one shell per pane, one body (editor) per live section, at most 24 live besides those on screen. It never shows fragments or sources, pauses while two writing panes are open, and a build with `VITE_SC_DISABLED=1` removes it. Looking, scrolling and measuring never save anything."
2. Carried from the first part (not yet added): the six lines under "For AGENTS.md" above (WR-f, Decisions 14 and 17, WR-i, the Tab stops).
3. In "Verification and delivery", after the third bullet: "Browser runs use `scripts/test-slot.sh` (five slots; slot 1 is kept for cargo and debug builds). The scroll view's specs are `tests/sc-*.spec.ts`; `tests/sc-scale.spec.ts` needs a build made with `VITE_SC_TRIAL=1` and `SC_MEASURE=1`, and `tests/sc-disabled.spec.ts` needs `VITE_SC_DISABLED=1`."
4. In "Verification and delivery": "An Apple silicon app is built on this Mac with `APPLE_SIGNING_IDENTITY=- npm run tauri build -- --target aarch64-apple-darwin --bundles app --config src-tauri/tauri.release.conf.json`; it lands in `src-tauri/target/aarch64-apple-darwin/release/bundle/macos`. Nothing for 0.7.0 is released or downloadable." (T250.md)

## Changelog highlights for FIN-2 (scrolling view and the rest)
- Scroll through sections (optional, off by default, per project): every manuscript section one after another in one scroll, each still edited on its own; Settings > Writing > Page, View menu, command palette; steps aside in Read, Comments, Bibliography and while two writing panes are open; arrow keys between sections, Undo per section, sidebar and jumps land on the section's start, Find stays in the cursor's section, Focus mode dims the other sections once.
- Costs the owner accepted: up to 5.5 MB more JavaScript memory with 24 live sections; opens about 1.2 to 1.3 times as slowly on a 200-section project.
- The Undo notice stays still while its button is held, so one click lands.
- Apple silicon: an arm64 app builds on this Mac; no 0.7.0 download yet.

## For the coordinator
- docs/distribution.md is not among T1028's registered paths; it is registered with `files add` before copy-in.
- Contradictions between notes: item 9 above; none changes behaviour.
- Open points for the owner: the Find bar closing when the view turns on; Cmd+Z right after turning the view on; the open-tabs rewrite; the 112 px minimum and FX-11 (undecided).

## Checks
Run in the scratch copy first (scratchpad/T1028 against T1028-base): no trailing whitespace added; every path, module, setting id, action id and spec name written exists (script over the added lines). The project checks (GUARDS, `git diff --check`, the id script) run after the copy; their results are added below when they have run.

## Checks run in the project (after copy-in; the project's files equalled the base, compared with cmp)
- GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: Test Files 3 passed (3), Tests 33 passed (33).
- `git diff --check -- README.md docs`: clean.
- Id script (every WR id and every "doc" row id of LEDGER.md named in this file): 17 ids, none missing.
- docs/distribution.md was registered with `files add` before the copy-in. Nothing claims the Apple silicon app was launched.

## Notes that disagree (moved here from docs/limitations.md by the coordinator, review round 2)
- **Scroll through sections: notes that disagree.** (1) SC-11's note says the footer counts pages within the viewed section; SC-23's note says the page number follows the whole scroller. The code (`src/editor/useViewedSection.ts`) counts within the viewed section, so that is written here. (2) SC-23b's note says Undo and split restart the view at the top, because the shell's key follows the editor epoch; SC-10 and SC-10c later keep the view's anchor across such a rebuild, so the later notes are followed. (3) SC-7's note says a table with a missing cell is refused when a project opens; OW-2 and OW-6 repair it instead (see "Damaged tables" above) and that is followed. (4) SC-10b's note lists text below the view jumping for two frames after a rebuild in Page view as open; SC-10c fixed it. None of these changes what the view does today.
