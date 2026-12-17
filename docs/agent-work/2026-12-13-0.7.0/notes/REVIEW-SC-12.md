# Review of SC-12 (T1060) in its private copy -- w2c-rev-d, 2026-12-17

Verdict: **rejected** (one product defect, one evidence gap). Results are CLAIMED: Chromium and WebKit test browsers only, nothing ran in the Mac app.

## What I ran
All of it ran in my own clones of `copies/SC-12`: `copies/review-SC-12` (the card's state), `copies/review-SC-12-base` (the three product files put back to the copy's base commit), and two doctored clones, `-docA` and `-docB`. Logs are in `node_modules/.cache/personal-word-beta/v7/review-SC-12-logs/`.
- The patch is identical to `git diff` in the copy. It changes `src/app/useSectionScroll.ts`, `src/editor/WriterShell.tsx` and `src/editor/useSectionEditor.ts`, and adds `tests/sc-arrows.spec.ts`. `reveal.ts`, `useSectionWindow.ts` and `SectionSlots.tsx` are untouched.
- TSC: exit 0. Test-file TSC for `sc-arrows.spec.ts`: exit 0. UNIT (sectionEdgeKeys, pageKeys), RATCHET and GUARDS: 6 files, 75 tests pass.
- Card E2E list plus my probes (`chromium.log`): 61 passed. The one failure is my probe Q1, and its premise was wrong: the editor adds an empty paragraph after a final table, so a section never ends in a table.
  - The worker's card-list log `e2e1.log` (03:08:02) is older than the last product edit (`useSectionScroll.ts`, 03:10:14), so this rerun is the current one.
- WebKit (`webkit.log`): `browser: webkit`; all 9 `sc-arrows` cases and my probes Q2 to Q8 pass.
- Fail-first, final spec on the base clone (`base.log`):
  - 7 of the 9 cases fail ("toBeFocused ... inactive").
  - The two "selection and deletion stop at the section edge" cases pass on base: they guard against something going wrong.
  - docA (Shift no longer stops the crossing) turns those two red (`docA.log`), so they can fail.

## Probes (`tests/zz-review-sc12.spec.ts`, `tests/zz2-review-sc12.spec.ts` in my clone)
- Six fast ArrowDowns from the end of Section 1 land in Section 7, and "Z" is typed there only (Chromium and WebKit).
- A picture opening Section 2 keeps today's presses: picture, then the gap cursor above it, never leaving the section. Page view at zoom 50 and 150 crosses and returns. Shift+ArrowUp and Shift+ArrowLeft at Section 2's start change nothing.
- At the manuscript's first and last section, ArrowUp/Down on the first or last line does what base does.
- The end caret is in view after ArrowUp into a tall Section 1 (80 to 120 lines), in both layouts and both engines:
  - when Section 1's end was on screen;
  - when the reader had scrolled up to Section 1's top or middle first.
- One setup where my own programmatic `scrollTop` was undone before the press left the end caret out of view (Q6). A reader's wheel scroll never did (Q9, Q10). Inferred: not reachable by a writer.

## Findings
1. **Defect: Backspace at a section's start no longer does what the editor does today.** The guard in `src/editor/useSectionEditor.ts` (`handleKeyDown`, comment "Do not let a deletion join or lift content across a section's edge") swallows every Backspace at the section's first position.
   - In the mode, Backspace at the start of a bullet list that opens Section 2 leaves the list: `<ul><li><p>Item</p></li></ul>`.
   - On the base copy in the mode, and off the mode, it lifts the item: `<p>Item</p>`. Probe Q3 shows this in both engines.
   - The same guard blocks lifting a quote and clearing an empty heading at a section's start (inferred from the editor's own Backspace commands).
   - Each section is its own editor, so nothing can join across a section anyway. With the guard removed (docB), the card's deletion case still passes (`docB.log`).
   - COPY-BRIEF's ruling is that what the editor does today inside a section comes first.
   - Done looks like: the guard is removed (Delete's twin too, which is harmless but does nothing), or limited to the presses where the editor would do nothing; plus a test, failing first, that Backspace at the start of a list opening Section 2 lifts the item exactly as off the mode.
2. **Evidence:** the notes' card-list counts come from a run older than the last product edit. Done looks like the notes holding a card-list log newer than the final edit.

## For the merge (against the tree as of 10:40 UTC: repaired SC-9, SC-23b, SC-11 and SC-11b)
- **`useSectionScroll.ts`:** `placeCaret` is unchanged in the tree, so that hunk applies. Add `onEdge` after `revealSection` as is.
  - In `scrollProps`, put `onEdge` beside SC-11's `viewId` and `onViewSection` (the tree replaced `viewId: caretId` and the empty `onViewSection`). Keep SC-9's `saved` keeper and `outsideChange`.
- **`WriterShell.tsx`:** the hunks (import of `SectionEdgeContext`, the widened `ScrollProps`, the Provider around `SectionSlots`) do not touch SC-11's `useViewedSection` lines.
  - `useViewedSection.ts` types `scroll` with `SectionSlots`' `ScrollProps`. `EditorArea`, `MainPane` and `paneWriter` import it from WriterShell, so they get the widened type.
- **`useSectionEditor.ts`:** the SC-12 line in `useKeptSectionEditor` (`latest.current = { ...ports, onEdge }`) sits a few lines below SC-9's repaired `Keeping` (no `reported`). Merge by hand and keep SC-9's version.
  - The extension is chosen once, when the editor is made (`get().onEdge`). A kept editor is always made in the mode, so it has it.
- **SC-23b's hold (`useSectionWindow.ts`):** the end-caret scroll is ProseMirror's `scrollIntoView` in `placeCaret`, not the window's own scroll.
  - If ArrowUp comes within 200 ms of a moving scroll, `scrollToTop` sets `hold`. The next non-own scroll is then put back by `correct()`, and the end caret of a tall section would be left out of view (inferred from the code, not run).
  - The merge should make that scroll the window's own (set `ownScrollTop` and the anchor, or release `hold` when the reveal places the caret). Rerun `sc-steady`, `sc-reveal` and `sc-arrows`, adding ArrowUp into a tall section straight after a wheel scroll.
- **SC-11b's pin (`sectionView.ts`):**
  - The arrow's keydown is an input before `scrollToTop` pins the target, so `unpinView` (input after the pin) leaves the pin in place. The revealed neighbour is the viewed section as intended.
  - `returnToCaret` ignores arrow keys, so nothing there fights the crossing.
- `sectionEdgeKeys.ts` and its test are already in the tree, byte-identical.

## For the owner (a visible choice the card made, not a defect)
Crossing by arrow uses `revealSection`, so the view jumps:
- ArrowDown puts the next section's top at the top of the view.
- ArrowUp first goes to the previous section's top, then to its end. This happens even when the edge being crossed is already on screen: Page view, an 8-line Section 1, `scrollTop` 720 to 16.

Whether arrows should instead scroll only as far as the caret needs is the owner's call.

## Not checked
The Mac app; real right-to-left paragraphs (FX-16's direction is not wired in this copy, and the spec draws RTL with test CSS); input-method composition; undo across a crossing.
