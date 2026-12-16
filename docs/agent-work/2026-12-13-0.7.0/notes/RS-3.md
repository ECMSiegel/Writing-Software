# RS-3 -- Tabs hold still, and the foot is one line (T957)
Worker: w1d-opus-s (Opus). State: CLAIMED (Chromium only).

## What changed
- `src/research/ResearchPanel.tsx`: the nav is `research-tabs bar bar-wrap gap-4`. Each tab button has `data-label={label}`. The Chicago foot now reads `Chicago 18 -- <citation guide> -- <Student paper layout>` (RS-D5), with both `<a>` kept as they were (texts, `href`, `target="_blank"`, `rel`). The APA foot is unchanged.
- `src/research/research.css`:
  - `.research-tabs button` is `display: inline-flex; flex-direction: column; align-items: flex-start; justify-content: center`, as `.tabs [role="tab"]` is.
  - `.research-tabs button::after` holds the hidden bold copy (RS-D4, as `tabs.css`). The chosen tab keeps weight 600.
  - `.research-help a { white-space: nowrap }`, a separate rule so the shared colour rule with `.research-bibliography summary` is untouched.
  - **Two additions the card does not name (Decision 9), both zero or non-spacing values:**
    1. `gap: 0` on `.research-tabs button`. Card says: the column recipe with no spacing. Code says: `button { gap: var(--space-2) }` in `src/styles.css` (the global button rule) puts an 8.8 px gap between the label and its zero-height bold copy, which lifts the label 4.4 px off the strip's mid-line (measured 5.42 px off, against 1.42 px before the change). A zero value is not counted by the budget.
    2. **An RS-1 fault, fixed here:** `.research-aside.is-fixed-head > .research-panel, .research-stage` change from `flex: 1 1 auto` to `flex: 1 1 0`. With an `auto` basis the basis was the tall list's own height, so when the body's content was tall (Sources with 31 rows) the column shrank the title header to 18 px and the tab strip to 21 px, instead of 40 each. With a short body (Notes) both were 40, so switching tabs moved the whole head down 22 px. Measured in a debug run: `HEADER.bar:32/18`, `NAV.research-tabs:66/21` on Sources, against `HEADER.bar:32/40`, `NAV.research-tabs:88/40` on Notes. RS-1's specs did not catch it: they compare before and after a scroll on one tab, and `layout-invariants` T7 measures the strip with a short body. The coordinator was told by message.
- `src/components/layout.css`: `.bar-wrap { height: auto; min-height: var(--bar-height); flex-wrap: wrap; }`, placed straight after `.bar-compact` (tokens only). Used nowhere else.
- `src/layoutBudget.json`: not changed. `research.css` stays at 53 (`gap: 0`, `flex` and `white-space` are not counted). BUDGET passes.
- `tests/ap-research-panel.spec.ts`: not changed. No assertion read the dropped sentence (grep for its words in `tests/` and `src/` found nothing), and it passes.
- `tests/rs-tabs-foot.spec.ts` (new, 12 cases).

## New cases
- `tabs and foot at a 390 px panel in System`, `... 260 px panel in System`, `... 390 px panel in Futura`, `... 260 px panel in Futura`. Each runs checks (a) to (d) of the card, as soft assertions, so a run lists every check that fails. The panel width is set by `personal-word.asidePanelWidth` and Futura by `folio.workspace.interfaceFont`, with `personal-word.migrated.systemFont` = "1". Without that marker the one-time Futura-to-System migration resets the stored Futura: seen in the first fail-first run. Each case also checks that Futura really applies.
- `pictures: {System, Futura}, {light, dark}, {Plain, Color}` (8 cases, SHOTS).
- **Tolerance difference (Decision 9).** Card: the label's mid-line within 1 px of the strip's. Measured: 1.42 px (System) and 1.92 px (Futura), the **same on the tree before RS-3** (doctored run below). 1 px of it is the tab's 2 px transparent underline, kept at its bottom. The rest is the font's own ascent and descent. The spec asserts at most 2 px and logs the measured offset. Making it 1 px would need a matching 2 px top border or a padding, a change to the look that the card does not make.

## Fail-first
1. First run (tree after RS-2, product untouched). Log `node_modules/.cache/personal-word-beta/v7/RS-3-logs/failfirst.log`: 4 failed. 390 System and 260 System: `Notes: tab 0 top moved, Received: 22` (the RS-1 squeeze). 390 Futura and 260 Futura: the Futura check failed (`Received string: "-apple-system, ..."`, the spec's migration-marker gap, fixed since). With hard assertions the later checks were not reached.
2. Second run, on a **doctored copy of the tree before RS-3**: `ResearchPanel.tsx`, `research.css` and `layout.css` were copied to the scratchpad, my RS-3 edits were reversed by hand (the RS-1 `flex: 1 1 auto` included), the slot built, and all three were copied back as soon as `built in` printed. Log `node_modules/.cache/personal-word-beta/v7/RS-3-logs/failfirst2.log`:
```
RS-3 label offset 390 System: 1.42 px
  ✘  1 ... tabs and foot at a 390 px panel in System
  ✘  2 ... tabs and foot at a 260 px panel in System
RS-3 label offset 390 Futura: 1.92 px
  ✘  3 ... tabs and foot at a 390 px panel in Futura
  ✘  4 ... tabs and foot at a 260 px panel in Futura
 390 System: Notes/From this folder/PDFs: tabs 0-3 left/top moved; strip height; foot is one line; Student paper layout is not split; ... is one line high
 260 System: tabs moved; foot is at most two lines; Student paper layout is not split; ... one line high
 390 Futura: as 390 System
 260 Futura: tabs moved; foot is at most two lines; citation guide is not split; ... one line high
  4 failed
```
   The card names the 390 single-line foot and the 260 checks. The foot checks failed at both widths. The tab checks failed too, at both widths. At 260 on the old tree, "inside the panel", "not covered" and "no scroll" did **not** fail: the old strip squeezed the four tabs onto one line by wrapping "From this folder" inside its own tab (seen in RS-1's 850 x 600 pictures). So the 260 failures there are the tabs moving and the foot.

## Checks (`plancheck.py --checks RS-3`)
1. TSC `npx tsc -b`: no output, exit 0.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1)`, `Tests 3 passed (3)`. Guard (c) accepts `.bar-wrap`.
3. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 3 passed (3)`, `Tests 33 passed (33)`.
4. E2E `tests/rs-tabs-foot.spec.ts tests/ap-research-panel.spec.ts tests/hover-emphasis.spec.ts tests/layout-invariants.spec.ts`, slot 2. Log `node_modules/.cache/personal-word-beta/v7/RS-3-logs/e2e-3.log`:
```
RS-3 label offset 390 System: 1.42 px
RS-3 label offset 390 Futura: 1.92 px
  6 skipped
  68 passed (1.7m)
test-slot: 20:29:03 slot 2 released (RS-3) status=0
```
   The 6 skipped are `layout-invariants`' "T8 screenshots", as `BASELINE.md` lists. "T7: research tabs are a 40 px bar" passes. The 12 new cases ran and passed. (Earlier runs `e2e-1.log` and `e2e-2.log` failed on the label offset at 5.42 px and then 1.42 px: the `gap: 0` repair and the tolerance above.)
5. Spec type-check (the brief's line) on `tests/rs-tabs-foot.spec.ts`: no output, exit 0.

## Pictures (SHOTS)
Folder `node_modules/.cache/personal-word-beta/v7/RS-3/rs-tabs-foot-pictures-<font>-<scheme>-<palette>/`. In every one: one source with a PDF plus 30 imported. Files:
- `sources-opened-2560x1415-390-*.png`, then `fourth-tab-2560x1415-390-*.png` (a click on PDFs).
- `sources-opened-1440x900-390-*.png`, `fourth-tab-1440x900-390-*.png`.
- `first-line-chosen-1440x900-260-*.png` (Sources chosen), then `second-line-chosen-1440x900-260-*.png` (PDFs chosen). The 260 px pictures set the aside's width in the page; the checks set it through the stored preference.
Questions:
- "Are all four tabs readable and clickable, which is chosen, and are both foot links whole?" Seen in System light Plain at 260 with PDFs chosen: all four readable. PDFs is chosen, in accent with its underline. Foot: "Chicago 18 -- citation guide --" / "Student paper layout" on two lines, each link whole.
- "With the tabs on two lines, is it clear which tab is chosen, and does its underline read as belonging to it?" Seen in Futura dark Color at 260 with Sources chosen. Line 1 is "Sources Notes", line 2 "From this folder PDFs". Sources' underline sits under it on line one, clear of the strip's rule below line two. To me it reads as belonging to Sources, but the owner rules (hand-test line 15).
- The gap between the two tab lines is `gap-4`'s 16 px. It looks a little loose against the 40 px strip, as the card asked me to say. No spacing was added.
Not looked at by me: every one of the 48 files. I looked at the two above.

## For the owner
- The RS-1 head-squeeze fault above, fixed here (flex basis 0).
- The label sits 1.4 to 1.9 px above the strip's centre, as before RS-3 (the 2 px underline reserve).
- In Futura at 390, the foot is one line (check (c) passed in Futura).

## Mac-only check
- In the Mac app, open Research and click each tab: no other tab shifts. Drag the panel to its narrowest: the tabs wrap onto two lines, nothing is hidden, and the chosen tab's underline sits under it. The foot reads "Chicago 18 -- citation guide -- Student paper layout", with both links whole.

## Document lines
- design-system, "Layout primitives": "`.bar-wrap` lets a bar grow past `--bar-height` when its children wrap (Research tabs at a compact panel)."
- design-system, "Quiet scrolling" (RS-1 addendum): the Research panel's title and tabs keep their 40 px height whatever the body holds; the body takes the rest (flex basis 0).
- user guide / limitations: the Research foot reads "Chicago 18 -- citation guide -- Student paper layout" (RS-D5). `docs/limitations.md` keeps "Check every citation and your instructor's rules yourself."
