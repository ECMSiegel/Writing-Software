# RD-4 -- APA in the editor: page number look and first-line indent (investigate)

Worker: w1d-opus-j (Opus). Board task T909. Ledger row FX-t (L102). Status: CLAIMED (Chromium only).

## The two causes (step 4)
1. **First-line indent: not reproduced -- the L102 finding is a misreading of the picture, not a fault.** In Chromium a new "APA 7 student paper" project indents every typed body paragraph by 48 px (0.5 in), with or without a Cite here citation at the end of each paragraph. The L102 picture itself shows the indent when measured: in `editor--main--apa-in-text--light.png` (1440 wide, zoom 100%) the sheet runs x 447 to 1263 (816 px, Letter), the page number's right edge sits at x 1164 (1 in from the right edge, the margin), and both paragraphs start at x 591 = 447 + 96 (1 in margin) + 48 (0.5 in indent). Each SIT2 paragraph was one line long, so there was no second line at the margin to show the indent against, and the indent read as a wider margin. No product code changed for the indent.
2. **Page number look: confirmed.** `.is-paged .page-label` in `src/editor/editor.css` sets `font-size: var(--type-small)` and `color: var(--page-muted, var(--muted))` and inherits the interface font, for every template. On an APA paper the label measured `-apple-system, "system-ui", sans-serif`, 12px, rgb(108, 108, 116) against the paragraph's `"Times New Roman", serif`, 16px, rgb(36, 36, 40) (fail-first output below).

## Suspects (a) to (d), what each showed (step 2)
- (a) `src/editor/indent.ts`: the `patch = { firstLineIndent: "0" }` path runs only from `indentParagraphStart` with a negative step, i.e. Shift+Tab, or Backspace at the very start of a paragraph that already has its own first-line or left indent (`indentKeys`). Typing, Enter and Cite here never reach it; a paragraph split by Enter carries no `firstLineIndent` attribute (the Introduction starts as an attribute-less empty paragraph from `section()` in `src/templates.ts`). Not the cause.
- (b) `src/App.tsx` `create`: `p.documentSettings = { ...template.settings }`, and the APA template's settings are `{ ...defaultDocumentSettings, pageNumberPosition: "top-right" }` with `firstLineIndent: true` (`src/research/types.ts`). `applyNewProjectDefaults` (`src/settings/defs/defaults.ts`) returns the project unchanged for a picked template other than Blank or the saved one. `editorSettings` (`src/research/documentSettingsDefaults.ts`) lays the stored settings over the fallback, so `firstLineIndent: true` reaches `WriterShell`'s `pageVars` (`"--document-indent": editorLook.firstLineIndent ? "0.5in" : "0"`). `changedSettings` has no caller outside its own file and tests. Not the cause.
- (c) `paragraphLook` is unset on the APA template, so the two `paragraphLook` overrides in `pageVars` add nothing. The citation-style switch does not write `documentSettings`: `citationStyleSetting`'s `project.set` (`src/settings/defs/citationStyle.ts`) writes only `research.citationStyle`, and its `switchTo` moves citations in the text; the only `documentSettings =` assignment in `src/App.tsx` is the template copy in `create`. Not the cause.
- (d) `src/layoutTraits.ts`: `APA_TEMPLATE` and the APA overlay in `projectLayout` set only `titlePage`, `titlePageUnnumbered`, `listAlwaysShown`, `headingLook` and `blockQuote`; nothing about indents. Not the cause.

## What changed
- `src/editor/PageLabels.tsx`: the page-number label (the one that also carries any header text) gets `data-look="apa"` when the layout's `headingLook` is `"apa"` (`projectLayout`: the project's citation style is APA). The footer-text label is left as it is (the card names the page number).
- `src/editor/editor.css`: one new rule after `.is-paged .page-label`: `.is-paged .page-label[data-look="apa"]` sets `font-family: var(--document-font, var(--ui-font, Futura, system-ui, sans-serif))` (the same stack as `.editor-paper .writing-surface`), `font-size: var(--document-size, var(--type-small))` and `color: var(--page-text, var(--text))`. No spacing declaration. Chicago and every other look keep the old rule untouched (pinned by a new test).
- `tests/ap-editor-page-labels.spec.ts`: five new cases and two SHOTS cases (below). Imports `editorCaughtUp` (`tests/editor-sync.ts`) and `showTuckedSidebar`, `openSettings`, `closeSettings` (`tests/helpers/settings.ts`, read only).
- Not changed: `src/App.tsx`, `src/editor/WriterShell.tsx` (registered on the task, no cause there).

## Reach beyond the editor (card: "Read and Bibliography get it too")
`PagedSheet` draws `PageLabels` with the project's `traits`, so on an APA project:
- Read: `ReadView` sets `--document-font` and `--document-size` from Read's own font and size, so the Read paper's page number takes Read's chosen font and size and the page text colour (the same face as the Read text beside it).
- References page: sets neither variable, so its page number keeps the interface font and `--type-small` but takes the page text colour instead of the muted grey (the References entries there are in the interface font too: L137, part RD's other cards).

## Fail-first (E2E(tests/ap-editor-page-labels.spec.ts) on the untouched product tree)
Log: `node_modules/.cache/personal-word-beta/v7/RD-4-logs/failfirst.log`
```
  ✓  3 ... › APA paper: a typed second paragraph in Introduction indents its first line half an inch (2.7s)
  ✘  4 ... › APA paper: the sheet's page number is set in the paper's typeface, size and text colour (2.7s)
  ✓  5 ... › Chicago project: the page number keeps the interface look (1.5s)
    Error: expect(received).toEqual(expected) // deep equality
    -   "colour": "rgb(36, 36, 40)",
    -   "font": "\"Times New Roman\", serif",
    -   "size": "16px",
    +   "colour": "rgb(108, 108, 116)",
    +   "font": "-apple-system, \"system-ui\", sans-serif",
    +   "size": "12px",
  1 failed
  7 passed (29.8s)
```
- Indent test: passed on the untouched tree -> **not reproduced in Chromium** (recorded, as step 1 says). The citation variant (added after, product indent code still untouched) passed too.
- Chicago guard, shown failing on a doctored copy: `editor.css` with the new selector's `[data-look="apa"]` removed (so the rule reached every label), built, then restored at once and checked with `cmp` (log `RD-4-logs/doctored.log`, `RESTORED-CMP-OK` printed straight after the build and `FINAL-CMP-OK` after the run):
```
  ✘  6 ... › Chicago project: the page number keeps the interface look (2.8s)
    Error: expect(received).not.toBe(expected) // Object.is equality
    Expected: not "\"Times New Roman\", serif"
  1 failed
  8 passed (48.2s)
```

## New cases in `tests/ap-editor-page-labels.spec.ts` (BASELINE.md: 3 passed, 0 skipped; now 3 + 6 = 9)
1. `APA paper: a typed second paragraph in Introduction indents its first line half an inch`
2. `APA paper: two paragraphs that each end in a citation both indent their first line half an inch`
3. `APA paper: the sheet's page number is set in the paper's typeface, size and text colour`
4. `Chicago project: the page number keeps the interface look`
5. `SHOTS: APA Introduction in Page view, Plain palette`
6. `SHOTS: APA Introduction in Page view, Color palette`

## Check output
- TSC (`npx tsc -b`): exit 0, no errors.
- TSC on the spec (`npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/ap-editor-page-labels.spec.ts`): exit 0, no errors.
- BUDGET (`npm test -- src/layoutPrimitives.test.ts`): `Tests  3 passed (3)`; no number raised (the new rule has no spacing declaration).
- RATCHET (`npm test -- src/fileSize.test.ts`): `Tests  2 passed (2)`.
- Also `npm test -- src/designTokens.test.ts`: `Tests  12 passed (12)` (`.page-label` counts as document typography in `editor.css`).
- E2E (`scripts/test-slot.sh "RD-4" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/ap-editor-page-labels.spec.ts tests/my-page-footer.spec.ts tests/pages.spec.ts tests/fb-paged-read.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/RD-4'`), log `RD-4-logs/accept2.log` (final run, after the SHOTS fix below; `accept.log` is the same 18 passed before it):
  - `tests/ap-editor-page-labels.spec.ts`: 9 passed, 0 skipped (BASELINE 3 + 6 new; titles above, all in the output).
  - `tests/my-page-footer.spec.ts`: 1 passed, 0 skipped (BASELINE 1).
  - `tests/pages.spec.ts`: 6 passed, 0 skipped (BASELINE 6).
  - `tests/fb-paged-read.spec.ts`: 2 passed, 0 skipped (BASELINE 2).
  ```
  18 passed (53.9s)
  test-slot: 11:28:23 slot 1 released (RD-4) status=0
  ```

## Pictures (SHOTS)
Saved by the two new SHOTS cases through `testInfo.outputPath` (folders `ap-editor-page-labels-SHOT-*--in-Page-view-{Plain,Color}-palette/` under `node_modules/.cache/personal-word-beta/v7/RD-4/`); the before set (untouched tree) is copied to `node_modules/.cache/personal-word-beta/v7/RD-4-before/`.
- Files: `apa-intro-<Plain|Color>-<light|dark>-<W>x<H>.png` for 2560 x 1415 (first), 1240 x 840, 862 x 682 and 850 x 600: 16 after, 16 before.
- Starting state: a new "APA 7 student paper" project, Introduction open in Page view, two typed paragraphs (each two lines long, so the indent can be seen against the margin), palette chosen in Settings > Appearance, view scrolled to the top, pointer parked in the bottom-left corner.
- The before set was taken by the first version of the SHOTS case, which chose the palette after typing; at 862 x 682 and 850 x 600 the sidebar was still shown over the page there (focus was left in it when the window narrowed), so only the 2560 and 1240 before pictures can be set beside the after ones. The final case chooses the palette first and types last, so focus is in the editor and the sidebar tucks away.
- Seen, not this card's: at 2560 x 1415 the grey desk ends about 200 px above the footer and the strip below it is white, in the before and after pictures alike.
- Question: is each paragraph's first line set in half an inch from the lines under it, and is the "1" at the top right in the paper's typeface (Times New Roman), size and text colour rather than small grey sans?

## Mac-only check
- An APA project's paragraphs are indented half an inch in the editor: in a new "APA 7 student paper" project type a paragraph long enough to wrap into Introduction; its first line starts half an inch to the right of its second line. (Chromium: 48 px measured. The 0.6.0 Mac picture L102 measures the same 48 px; the SIT2 paragraphs were one line each.)
- An APA project's page number is in the paper's typeface: in Page view the "1" at the top right of Introduction's sheet is in Times New Roman at the text's size and colour, not small grey sans. A Chicago project's page numbers stay small, grey and in the interface font.

## Document lines
- Limitations / user guide (APA): "In an APA paper the page number on the screen's pages is set in the paper's own typeface, size and text colour; other layouts keep the small grey number."
- Hand-test sheet: the two Mac-only lines above.

## For the coordinator / reviewer
- Card says the indent fault is real ("L102 shows none"); code and the L102 picture itself say it is indented (measured above). Ledger FX-t's indent half is "not reproduced"; nothing in the editor's indent path changed.
- The `data-look` marker follows `projectLayout`'s APA look (citation style APA), so a Chicago-template project switched to APA 7 also gets the paper-typeface number, and switching back restores the grey one; this matches the existing "switching to APA numbers it 1" behaviour in the same spec.
