# FIN-4 pictures -- Part 1 (T1031, w3-pics-a, Opus)

State: CLAIMED. Judged from pictures and manifests only; no browser run, not seen in the Mac app.

Sources:
- before: `PF/baseline/shots` (W0-B, 72) and `PF/baseline/scenes` (W0-C, 50); taken on the Intel Mac at a89e9f3.
- after: `node_modules/.cache/personal-word-beta/v7/GATE-2b-w07/w07-baseline-*` (72) and `.../w07-scenes-*` (50); taken at d500a12b on the Apple-silicon Mac.
- For each pair I looked at a 4-up montage: before light | after light over before dark | after dark. Where labels were too small to read, I also looked at a crop at full resolution. "seen" means I opened the picture. "measured" means the call rests on the manifest observations.
- Light and dark were judged together. In every pair, the light and dark geometry differences are the same.

Totals for Part 1: **61 pairs: 56 pass, 0 fail, 5 unknown.** B4 variants that have no after picture: 13 unknown (Part 2). Decision 30 at 577 and 720: unknown (numbers only, no picture).

## Contradictions and setup mismatches

| What | Evidence | Status |
|---|---|---|
| GATE-2b.md says "all 122 byte-identical to INT-1-pics-b" | A byte comparison gives 120 identical. `cs7-shortcut-refusal-850x600-light` and `-dark` differ. Looked at side by side, the difference is in the half-hidden rows of the Shortcuts list (SC-18 added rows; scrollTop 881 -> 811) | contradiction recorded, not resolved |
| `setup.appearance.dataset.look` appears in all 122 after manifests (`lookNight: ""` on night and high-contrast dark) | A new data attribute on html from LK-2. It describes the setup; it does not change it | explained, LK-2 |
| `setup.researchPanelWidth` 260 -> null in the four cs2-research-260 entries | INT-1-pics-b (09cd5ae1) also has null. The panel is still measured at 260 wide. Inferred cause: at 850 the tucked layout (WS-1, decision 30) already holds the panel at 260, so keying the handle saves nothing. Not confirmed in code | unknown, inferred WS-1 |
| The picture specs changed in wave 1 (612f06e4) to call `showTuckedSidebar` | Below 1240 the after pictures show the sidebar as a revealed overlay, held open by the picture maker. The before pictures show it docked. Every 850/900 editor pair depends on this | recorded; this is the cause of 4 of the 5 unknowns |
| cs2-research-260 header at 850: Futura reads "Yu -- Interior Chinato...", System reads "Research" | Both after pictures have the open source's form scrolled under the tabs (System: research-body scrollTop 692). RS-12 (`useSourceIdentity`) should name the source whenever its row has scrolled out above the body. INTEGRATION.md says the header names the source, but the System picture is byte-identical to INT-1's own | contradiction; Part 2 probe |

## Plain pairs (W0-B, 36 pairs, light and dark)

| Pair | Before | After | Result | What I saw | Card |
|---|---|---|---|---|---|
| editor-sidebar 850x600 | baseline/shots | GATE-2b-w07 | pass (seen) | Sidebar is tucked; all toolbar controls are present. The only way back is the edge strip, which cannot be seen | WS-1 |
| editor-sidebar 900x700 | " | " | pass (seen) | Same as 850 | WS-1 |
| editor-sidebar 1240x840 | " | " | pass (seen) | Docked; nothing is lost | -- |
| editor-sidebar 1280x800 | " | " | pass (seen) | Nothing is lost | -- |
| editor-sidebar 1600x1000 | " | " | pass (seen) | Nothing is lost | -- |
| editor-sidebar 2560x1415 | " | " | pass (seen) | Working column centred; every control present | WS-2 |
| find-replace 850x600 | " | " | pass (seen) | Find rows whole; sidebar tucked | WS-1 |
| find-replace 1240x840 | " | " | pass (seen) | Nothing is lost | -- |
| find-replace 2560x1415 | " | " | pass (seen) | Find rows sit inside the working column | WS-2 |
| pdf-beside 850x600 | " | " | **unknown** (seen) | The revealed sidebar overlay covers the writing pane: undo, zoom, Normal text, the "Opening" pane title and the page. Focus is in the PDF find box. It is open because the picture maker revealed it and the pointer rests on it | WS-1 (overlay), Part 2 |
| pdf-beside 1240x840 | " | " | pass (seen) | Sidebar tucked; pane title bold; Fit 72%; PDF zoom shown as icons | WS-1, WS-6, WS-3, PD-1 |
| pdf-beside 2560x1415 | " | " | pass (seen) | Research kept beside; PDF toolbar as icons; page indicator shows 2 | WS-1 (W17), PD-1 |
| projects 850x600 | " | " | pass (seen) | Nothing is lost | -- |
| projects 900x700 | " | " | pass (seen) | Nothing is lost | -- |
| projects 1240x840 | " | " | pass (seen) | Nothing is lost | -- |
| projects 1280x800 | " | " | pass (seen) | Nothing is lost | -- |
| projects 1600x1000 | " | " | pass (seen) | Nothing is lost | -- |
| projects 2560x1415 | " | " | pass (seen) | List is 1100 px wide; the footer line sits a little lower (no card named; no control lost) | PJ-1 |
| read-manuscript 850x600 | " | " | **unknown, suspected fault** (seen) | The overlay sidebar stays over Read's controls: "Font" cut to "terface font", "MANUSCRIPT -- READ ONLY" and "Export plain text" hidden, the title cut, "Section headings" not visible. activeElement is the "Read manuscript" row inside the aside, so the mouse-leave guard keeps it open. A writer who opens Read from the overlay may be left with it covering Read | WS-1, RD-1; Part 2 probe |
| read-manuscript 900x700 | " | " | **unknown, suspected fault** (seen) | Same as 850 | WS-1, RD-1 |
| read-manuscript 1240x840 | " | " | pass (seen) | One controls row with Page view and Section headings. Headings have no arrows and no "waiting for words" line | RD-1, RD-11, RD-3 |
| read-manuscript 1280x800 | " | " | pass (seen) | Same as 1240 | RD-1, RD-3 |
| read-manuscript 1600x1000 | " | " | pass (seen) | Same as 1240 | RD-1, RD-3 |
| read-manuscript 2560x1415 | " | " | pass (seen) | Same as 1240 | RD-1, RD-3 |
| research-source 850x600 | " | " | pass (seen) | Panel 260 (was 390). Fixed header names "Yu -- Interior Chinatown ..." with Close. Top bar as icons. Export now shows where it was cut before | WS-1/decision 30, RS-1, RS-12, WS-7 |
| research-source 1240x840 | " | " | pass (seen) | Fixed panel header | RS-1 |
| research-source 2560x1415 | " | " | pass (seen) | Fixed panel header | RS-1 |
| settings-writing 850x600 | " | " | pass (seen) | Focus mode sits under the scroll padding (scrollTop 89, was 364; page 2892 -> 3182 from the new Page group). "Hide the footer" is below the fold but can be scrolled to. 0.35 shown as 35% | ST-14, SC-18 |
| settings-writing 1240x840 | " | " | pass (seen) | Same reasons | ST-14, SC-18 |
| settings-writing 2560x1415 | " | " | pass (seen) | Same reasons | ST-14, SC-18 |
| split-view 850x600 | " | " | pass (seen) | Font picker folds before B/I/U; Fit 32%; active pane title bold; sidebar docked with two writers | TB-4, WS-3, WS-6 |
| split-view 900x700 | " | " | pass (seen) | Nothing is lost | -- |
| split-view 1240x840 | " | " | pass (seen) | Nothing is lost | -- |
| split-view 1280x800 | " | " | pass (seen) | Nothing is lost | -- |
| split-view 1600x1000 | " | " | pass (seen) | Nothing is lost | -- |
| split-view 2560x1415 | " | " | pass (seen) | Nothing is lost | -- |

## Combined scenes (W0-C, 25 pairs) and the CS-1 to CS-8 questions

| Scene / pair | Before | After | Result | What I saw | Card |
|---|---|---|---|---|---|
| CS-1 cs1-ordinary-research-find 2560 | baseline/scenes | GATE-2b-w07 | pass (seen) | Find, the format bar and Research sit side by side; nothing covered | WS-2 |
| CS-1 cs1-floating-research-find 2560 | " | " | pass (seen) | The card sits in the right margin; Find and the format bars are centred; no text is covered | WS-10 |
| CS-2 cs2-research-260-system 850 | " | " | **unknown** (seen) | The overlay sidebar covers the editor's left half (undo and zoom hidden, page text cut). Header reads "Research", not the source name, although its form is scrolled under the tabs | WS-1, RS-12; Part 2 |
| CS-2 cs2-research-260-futura 850 | " | " | **unknown** (seen) | The overlay covers the editor the same way. Header names "Yu -- Interior Chinato..." with Close | WS-1, RS-12; Part 2 |
| CS-2 cs2-research-260-system 1240 | " | " | pass (seen) | Docked sidebar. The panel shows the list and the open source; the Sources, Notes and From this folder tabs and Close are whole. The toolbar keeps every control | RS-1 |
| CS-2.d Futura 1240 | unavailable | none | unknown | No picture at all | Part 2 |
| CS-3 cs3-two-writers-unequal 1240 | " | " | pass (seen) | Two panes with titles and closes; the active "Two" is bold; Fit 32%; footers whole | WS-3, WS-6 |
| CS-3 cs3-three-writers 1240 | " | " | pass (seen) | Three panes, Fit 36%, "Three" bold, every close and footer present | WS-3, WS-6 |
| CS-3 cs3-three-writers 2560 | " | " | pass (seen, full resolution) | Full toolbar in one row, Fit 90%, every pane title present | WS-3 |
| CS-3.g restored split | none | none | unknown | No before or after picture | Part 2 |
| CS-4 cs4-image-description 850 | " | " | pass (seen) | Inside More: Insert image -> figure.png, Alt text "Two colours", Cancel and Insert all whole. More now holds only what the bar has folded | TB-4 |
| CS-4 cs4-table-notice-more 850 | " | " | pass (seen) | The undo notice ("Deleted 'Temporary section' ... Undo, x") is whole. It sits over the foot of the More menu ("Page setup" row) in both before and after, so nothing is newly lost. The footer now runs full width (0 -> 850) | WS-8 |
| CS-4 cs4-wrapped-footer 850 | " | " | pass (seen) | Footer went from two rows to one; all six counts present ("1,250 selected" on the same row) | WS-8 |
| CS-4.d Undo with More open at 1240 | unavailable | none | unknown | No picture; MAC-1 closed the INT-1 fault by other means | Part 2 |
| CS-5 cs5-search-title 1240 | " | " | pass (seen) | "Harbor Lights" row whole; the empty "In the text / No results found" block is gone | PJ-4 |
| CS-5 cs5-search-body 1240 | " | " | pass (seen) | "No matching projects" gone; IN THE TEXT result first, with "lantern" marked. Note: the IN THE TEXT label sits directly under the button row with no gap (it touches; it is not cut) | PJ-4, PJ-6 |
| CS-5 cs5-search-both 1240 | " | " | pass (seen) | PROJECT NAMES then IN THE TEXT, "orchard" marked. Same tight label under the button row | PJ-4, PJ-6 |
| CS-5 cs5-search-none 1240 | " | " | pass (seen) | One line: "No matches in project names or text." | PJ-4 |
| CS-5 cs5-selected 1240 | " | " | pass (seen) | "3 selected" now shown; the three rows are marked; the delete icon is on the hovered row | PJ-12 |
| CS-6 cs6-read-title-page 1240 | " | " | pass (seen) | No generated project heading and no "Title page" heading; the authored title leads | RD-12, RD-3 |
| CS-6 cs6-read-empties 1240 | " | " | pass (seen) | Empty sections show headings only. A footnote marker at the start of "Closing" comes from the picture maker's race (INT-1 fault 2), not the app | RD-3 |
| CS-6.c image-only and note-only entries | none | none | unknown | No picture | Part 2 |
| CS-6.d Read at 850 | unavailable | none | unknown | The read-manuscript 850 pair above shows the overlay problem | Part 2 |
| CS-7 cs7-settings-search 850 | " | " | pass (seen) | "typeface" finds Interface font (now with an "All projects" scope label), On-screen and Document typeface. "Typeface source" moved just below the fold (results 263 -> 277 px in a 253 px pane), so it can still be scrolled to | ST-10/ST-15 |
| CS-7 cs7-shortcut-refusal 850 | " | " | pass (seen) | "Focus mode: That shortcut is reserved by macOS." in red under the row; Press keys, Cancel and Reset present; "Show formatting bar" now reads "Go to formatting bar" | SC-18 |
| CS-7.c reorder | none | none | unknown | No picture | Part 2 |
| CS-7.d explanations | none | none | unknown | No picture | Part 2 |
| CS-8 cs8-color 1240 | " | " | pass (seen) | Tints and every control match | LK-2 (dataset) |
| CS-8 cs8-high-contrast 1240 | " | " | pass (seen) | Same | LK-2 |
| CS-8 cs8-night-new-project 1240 | " | " | pass (seen) | The template menu is whole (Blank ... Recover from a project.json file) | LK-2 |
| CS-8 cs8-paper 1240 | " | " | pass (seen) | Same | LK-2 |
| CS-8 cs8-sepia-find 1240 | " | " | pass (seen) | Find bar "1 of 1", the hit is marked, every control present | LK-2 |
| CS-9.a, b, d | none | none | unknown | HANDTEST says "from specs, no picture yet" | Part 2 |
| CS-9.c | none | none | unknown | Not taken | Part 2 |

Answers to the scene questions, taken from the pictures above together with the INTEGRATION.md rows:
- CS-1: pass.
- CS-2: unknown below 1240 (the overlay; the header name differs between the two fonts), pass at 1240.
- CS-3: pass for the pictures taken; .g and d30 are unknown.
- CS-4: pass for the pictures taken; .d is unknown.
- CS-5: pass, with a note on spacing.
- CS-6: pass for the pictures taken; .c and .d are unknown.
- CS-7: pass for the pictures taken; .c and .d are unknown.
- CS-8: pass.

## Decision 30 at 577 and 720 (B3)

| Row | Evidence that exists | Result |
|---|---|---|
| 577 | Numbers only, from INT-1 at 09cd5ae1, recorded in `v7/INT-1-logs/cs-results.json` under `cs3-return-panel577`. At 2560 the aside is 577 wide and the panes are 855 each; the stored `asidePanelWidth` is "577" before and after the narrow window (`stored2560`, `storedBack`, `storedThreeBack`). No picture was kept | unknown (no picture). The numbers agree with INTEGRATION.md |
| 720 | Same file and same kind of record, as INTEGRATION.md states (panel 720, panes 784). No picture was kept | unknown (no picture) |

Between 09cd5ae1 and d500a12b, the code that places the panels changed only in the scrolling view: `src/app/*` (useSectionScroll, useSectionJumps, EditorArea, sidebarHandlers, useSidebarSpy) and a 2-line SC-11 range-anchor change in `src/components/ProjectSidebar.tsx`. I found no change to the panel width or the tucked layout. Inferred: the INT-1 numbers still hold, but that is not shown.

## Part 2 plan (waits for the coordinator)

1. Probe the overlay at 850 and 900 for read-manuscript, pdf-beside and cs2. Open Read from the overlay, then move the pointer away, click the content and press Escape. Record whether the overlay closes and whether Read's controls (Font, Export plain text, Section headings) can be seen. Retake the pictures with the overlay closed.
2. RS-12 header at 850: give System and Futura the same scroll, then read the header text.
3. Take the missing variants: CS-2.d, CS-3.g, CS-4.d, CS-6.c, CS-6.d, CS-7.c, CS-7.d. Decision 30 at 577 and 720, with pictures at 2560, then at 850, then at 2560 again.
4. CS-9.a, b and d at 2560x1415 and 1240x840, light and dark. CS-9.c if it can be done.
5. Exports: RD-11 fixtures D, G and I with Section headings absent, on and off, in Word and Classic PDF. Look at the real pages with pdftoppm. Typst only if it runs from a browser or cargo test; otherwise left open.

---

# FIN-4 pictures -- Part 2 (browser probes, w3-pics-a)

State: CLAIMED. Browser only: Chromium and Playwright's WebKit (`PW_BROWSER=webkit`), through `scripts/test-slot.sh` (slots 2 to 5), from my own copy `/private/tmp/claude-501/s/206278529272/scratchpad/pics-FIN` (rsync of PROJECT after the final run, node_modules linked). Nothing in PROJECT changed apart from this file. Not seen in the Mac app.

Specs (copy only): `tests/fin4-probe.spec.ts` (overlay, RS-12, CS-9), INT-1's own `int1/cs.spec.ts` run again unchanged with `playwright.int1.config.ts`, and `src/export/fin4Write.test.ts` (RD-11's fixtures written to disk).
Logs: `node_modules/.cache/personal-word-beta/v7/FIN-4-logs/` (probe2 to probe5, cs9, cs). Pictures: `v7/FIN-4-probe3-*`, `v7/FIN-4-probe5-*`, `v7/FIN-4-cs/`, `v7/FIN-4-cs9-{chromium,webkit}/`. Exported files: `/private/tmp/claude-501/s/206278529272/scratchpad/fin4-exports/`.

## 1. The tucked overlay at 850 x 600 and 900 x 700 -- FAIL (sent to the coordinator by board message)

Real mouse moves in each browser: open the overlay from the edge strip, click the row, move the pointer onto the page (12 steps), then sample at 50, 400 and 1200 ms. If it is still open, click the page and sample; if it is still open, press Escape and sample.

| Row clicked | Browser | Focus after the click | Pointer on the page | Click on the page | Escape | Covered while open (850) |
|---|---|---|---|---|---|---|
| Read manuscript | Chromium and WebKit, both sizes | the row (`button.group-title.selected`) | stays open (1.2 s) | stays open; focus moves to body | stays open | Toggle sidebar, Read's Font field, Export plain text |
| Comments | same | the row | stays open | stays open | stays open | Toggle sidebar, a field |
| the section row (Opening) | same | `button.entry-main.row` | stays open | stays open; focus goes to the editor | stays open | Toggle sidebar, Rename section, Delete section, Undo, Redo, Editor zoom, Paragraph style |
| Research | same | the row | stays open | stays open | stays open | the same 7 |
| Open beside (inside Research), then the section row from the overlay | same | Open beside: body, and the overlay closes. Then the section row | the section row: stays open | stays open; focus goes to the PDF pane | stays open | the same 7 |

Why: `onMouseLeave` (ProjectSidebar.tsx, about line 1333) closes only when focus is outside the aside. A click on a row leaves focus on the row in both test browsers. Once the pointer has gone, nothing else closes the overlay: a click elsewhere fires no mouseleave, and Escape is heard only by the aside's own onKeyDown. In probe 2 a click that missed the row (focus on body) let the overlay close at once, which agrees with this reading. The overlay closes only when the pointer goes back into it and leaves again.

Keyboard only: Cmd+\ (toggleSidebar) brings the sidebar back docked (`is-pinned`) at 850 and at 900. Nothing is covered, so the keyboard path passes. Tab from the editor stays in the editor, so the bottom rows were reached with focus() in the probe.

Caveat: this is Playwright's WebKit, which did focus the clicked button. Whether the Mac app's WKWebView focuses a clicked button was not tested; FIN-5 or the outside computer-use check should try it.

The pictures from Part 1 explain themselves now: read-manuscript 850/900, pdf-beside 850 and cs2 850 show this overlay. INT-1's re-run (below) shows it again on cs6 Read at 850.

## 2. RS-12 header with System at 260 px -- the setup, not a fault

| Run | Header | Row toggle bottom vs body top | RS-12's rule says |
|---|---|---|---|
| Chromium System | "Research" | 147 vs 144 (3 px of the row still inside) | not away: "Research" is right |
| Chromium Futura | "Yu -- Interior Chinatown (2020)" | 147 vs 161 | away: name |
| WebKit System | "Yu -- Interior Chinatown (2020)" | 91 vs 144 | away: name |
| WebKit Futura | "Research" | 322 vs 161 | not away |

In all four runs the header follows `useSourceIdentity`'s rule. It reads the same 0.8 s later and after a 1 px scroll. The difference is where the picture maker's scroll stopped (scrollTop 692 vs 691, and per browser), not the font. INT-1's re-run (scrolled further) names the source in all seven cs2 variants. Edge case worth a note: with 3 px of the row's toggle showing, the header says "Research" while the name is in practice out of sight.

## 3. Missing variants and decision 30 (INT-1's `int1/cs.spec.ts` run again on today's tree, Chromium: 8 passed)

| Variant | After picture (v7/FIN-4-cs/...) | Result | What I saw |
|---|---|---|---|
| CS-2.d Futura 1244 x 842 (no 1240 run; 1244 is the Mac size) | cs2-futura-1244x842-scrolled-light | pass | Header "Yu -- Interior Chinato..." with Close; scrolled form whole; sidebar tucked (no overlay). INT-1's measures: openRowVisible, headerText named, closeInView |
| CS-3.g restored split | cs3-two-unequal-restored-light/dark | pass | Divider 70 before and after reload; 2 panes, 679/291 both times |
| CS-3.d30-390 | cs3-panel390-* | pass | at 850: panel 353, writers 112 each; back at 2560 panel 390, panes 949; stored 390 throughout |
| CS-3.d30-577 | cs3-panel577-850-two, -2560-two-back | pass | at 850: panel 353, writers 112; back at 2560 panel 577, panes 855; stored 577 after both round trips; three writers 763 each, 193 at 850 |
| CS-3.d30-720 | cs3-panel720-850-two, -2560-two-back | pass | the same with panel 720, panes 784; no flip-flop |
| CS-4.d Undo with More open at 1240 | none (INT-1's spec takes 850 only) | unknown | At 850: Undo stays visible over the foot of More (Page setup row hidden under it, as before) |
| CS-6.c image-only and note-only entries | none (they are in INT-1's cs2.spec, not run) | unknown | -- |
| CS-6.d Read at 850 | cs6-read-empties-850-light/dark | **fail, the same fault as section 1** | The overlay sidebar sits over Read: "terface font", the project title cut ("...oject"). Read's own content is whole (titles Opening, Empty two, Empty three, Closing) |
| CS-7.c reorder | cs7-reorder-after-reload-1240 | pass | Bottom rows read, comments, history, settings -> history, read, comments, settings, kept after reload |
| CS-7.d explanations in a narrow window | cs7-settings-narrow-* (numbers only) | unknown | No tab scrolls sideways at 770 x 520; the explanation tips are in INT-1's cs3.spec, not run |

Decision 30 (B3): every number from INT-1 at 09cd5ae1 was measured again, the same, on today's tree. Contradiction: HANDTEST says "none kept" for 577 and 720, but INT-1's pictures do exist in `v7/INT-1-cs/` (`cs3-panel577-*`, `cs3-panel720-*`, six each), and now also in `v7/FIN-4-cs/`. At 850 the two 112 px writers fold the toolbar to "...", cut the pane titles ("Ope...") and wrap the footer over three lines. This is decision 30's draft minimum, by design.

## 4. CS-9, the scrolling view (5 seeded sections, view on; both browsers)

| Variant | Pictures (v7/FIN-4-cs9-*) | Result | What I saw |
|---|---|---|---|
| CS-9.a Page layout, 2560 x 1415 and 1240 x 840, light and dark | cs9a-pages-* | pass (seen in WebKit, measured in both) | 5 section slots; a page foot then the next section's sheet; toolbar, title and footer whole; no sideways scroll |
| CS-9.b continuous, both sizes, light and dark | cs9b-continuous-* | pass (seen in WebKit, measured in both) | Sections run on with a gap; every control present |
| CS-9.c Focus, a PDF beside, keyboard only, near-identical names | not taken | unknown | -- |
| CS-9.d offscreen caret during Settings, then typing | cs9d-* | WebKit pass; Chromium: the letter is lost | Caret at the end of Section 1, view on Section 5, Settings opened and closed with its X. WebKit: "Q" lands at the end of Section 1, the view returns to it, the title becomes "Section 1", and Undo removes it. Chromium: focus is not back in the editor after the X (activeElement has no label), so the typed "Q" goes nowhere. Not judged a fail (WebKit is the Mac engine); FIN-5 should check closing Settings with the mouse and then typing |

## 5. Exports, RD-11 fixtures D, G and I (setting absent, on, off) -- pass, Typst page rendering open

Files written by the real exporters (`exportDocx`, `exportPdf`, `typstData`) in vitest, with Date fixed. Classic PDF pages were looked at with pdftoppm (`fin4-exports/all.png`) and read with pdftotext. Word was checked from its document.xml: neither Word nor LibreOffice is installed, so no rendered Word page was seen. Typst: only its input JSON, because no `typst` binary is installed; the rendered Typst page is left open for FIN-5.

| Fixture | Absent vs on | Off, Classic PDF (pages seen) | Off, Word (XML) | Off, Typst input |
|---|---|---|---|---|
| D (title page, one authored H1) | identical: PDF text, Word parts after renumbering bookmarks, Typst JSON byte-equal | 3 pages: title; Contents with only "An authored heading ... 2"; body with the authored heading, no "Opening" title. Page numbers 1 and 2; title page has none | the same: TOC1 entry and Heading1 only | contents + H1 only |
| G (title page, no heading, footnotes) | identical | 2 pages: title, then body "Body only." numbered 1. The contents page is gone because it would be empty | no Contents heading, no TOC field | no blocks: contents dropped |
| I (A with per-section endnotes) | identical | 4 pages: Contents keeps the project title, Synthetic export QA, Field notes (authored), Notes > Opening/Field notes, Bibliography; generated titles (Opening, Field notes x2, Empty section, Appendix A) gone; Notes still grouped by section with numbering restarting at 1; Bibliography on page 4 | the same; 5 footers kept; note groups Heading2 kept | the same |

One small thing seen: in I with headings off, the empty section and the custom-header section leave a blank paragraph gap in the PDF body. Expected, because their text is empty.

## Part 2 totals
- Fail: 1. The tucked overlay stays over the page after a row click; neither a page click nor Escape closes it. This covers CS-6.d and explains the 5 Part 1 unknowns at 850/900.
- Pass: RS-12 (setup), CS-2.d, CS-3.g, d30-390/577/720, CS-7.c, CS-9.a, CS-9.b, CS-9.d in WebKit, the D/G/I exports (Classic and Word), and the keyboard path for the overlay.
- Unknown: CS-4.d, CS-6.c, CS-7.d, CS-9.c, CS-9.d in Chromium, the rendered Word and Typst pages, and whether the Mac app's WKWebView focuses a clicked row.
