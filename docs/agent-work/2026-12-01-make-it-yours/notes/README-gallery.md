# README gallery (T495)

Spec: tests/readme-gallery.spec.ts (gated by README_SHOTS=1; 21 tests, skipped otherwise: gate run printed "21 skipped").
Output: docs/evidence/readme/gallery/ (67 pictures x light/dark = 134 PNGs) and INDEX.md (contact sheet, captions, Problems seen).

How it works: test G00 builds the Erie Canal demo through the UI (6 other projects too) and saves the preview localStorage to
node_modules/.cache/personal-word-beta/T495-state.json. Tests G01..G18 (G04b floating, G05b dock) each restore that file, so one failing group loses nothing and
`--grep "G07"` re-runs one group. Every shot is taken light then dark with emulateMedia, without closing open menus. The preview's
"stored in this browser only" line is hidden in the DOM before each shot.

Command (full run, about 3 minutes):
scripts/test-slot.sh "T495" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 README_SHOTS=1 npm run test:e2e -- tests/readme-gallery.spec.ts --trace off --workers 1 --output node_modules/.cache/personal-word-beta/T495-out'
One group: add --grep "G07" (G00 must have run once so the state file exists).

Shot: all 18 groups. Final run: 20/21 passed, G05 re-run alone after a fix, G05b re-run alone after a fix (both passed).
Not shot / limits: nothing skipped. Settings pages are scrollable, so each tab picture shows only its top screen (Writing and Appearance scrolled for specific rows).
The dock shot needs motion, so it runs in its own describe with reducedMotion off. Browser preview only, so no native menu bar, Dock, or Finder items.
Plan differences: "customise-toolbar dialog" is the Customise toolbar region on Settings > Writing (no dialog exists).
Unchanged: README.md, the six images in docs/evidence/readme/, app source.

## Opus review, 2026-12-03

Verdict: APPROVED after an Opus repair of the spec (small re-shoot fixes, no app code touched).

Repair done by the reviewer in tests/readme-gallery.spec.ts: G02 puts the first (default) interface font back after the font
picture and switches to the Plain palette before the colours pictures; G03 uses Red / Purple / Teal headers; G04 blurs before the
multi-select picture and hides the unpinned sidebar by moving focus and pointer away (the top-bar button reveals it, it never hid
it); G05 scrolls the Toolbar heading clear of the top fade; G06 turns the current-line tint off after its picture. INDEX.md captions
updated (02 colours, 03 header colours, 04 pinned) and two wrong Problems-seen lines fixed (no Pink swatch; goal text is only in
01-settings-goals).
Runs (slot 2, one build): without README_SHOTS 21 skipped; with README_SHOTS and --grep "G02|G03|G04 sidebar|G05 toolbar|G06"
5 passed. 64 PNGs rewritten (all newer than the run stamp), still 134 in total; 04-sidebar-floating and 05-toolbar-dock untouched.
Every re-shot picture looked at again, light and dark: verdicts 1-7 below are fixed. Verdict 8 is handled by the caption.
Left as is: 02 Settings pictures that start mid-page keep the Dock icon row cut at the top (worker already lists it); 15-history
earlier/latest differ only in slider and time; 05-toolbar-customise after the drop shows no Reset link while the mid-drag picture
does (unknown whether Reset shows only during a drag or on hover; not checked).

### Image verdicts (all 134 looked at, light and dark)

Good as they are: all of 01; 02-palette-plain/color, 02-font-menu, 02-font-changed; 03-header-colour-menu; 04-list, 04-cards,
04-bottom-rows-drag, 04-bottom-rows-reordered, 04-unpinned-revealed, 04-floating; 05-customise-drag, 05-dock, 05-more-narrow;
06-continuous, 06-current-line-caret, 06-line-50, 06-line-110, 06-page-view, 06-selection-colour; 07 all; 08; 09; 10; 11; 12;
13 all; 14 all; 15 (see note); 16; 17 all; 18.

Bad (repair by re-shoot, spec only):
1. 02-appearance-colours-settings and 02-appearance-colours-page: the accent change cannot be seen. The shot runs under the Color
   palette, where the Accent colour row has no effect (documented, docs/limitations.md:74; src/settings/defs/appearance-extra.ts:55-61
   sets --accent-plain, src/styles.css:118-119 sets --accent directly for Color). Caption does not match.
2. 02-appearance-density-compact, 02-appearance-density-roomy, 02-appearance-text-largest, 02-appearance-colours-*: the Helvetica Neue
   interface font from 02-appearance-font-changed is still on, so these are not clean comparisons.
3. 03-header-colours-sidebar: INDEX says Fragments was set to Pink; the swatch row has no Pink, so Red was used, and Teal/Red sit
   close to the Color-palette defaults. The picture does not read as "several coloured headers".
4. 04-sidebar-multiselect: focus ring and row buttons left on the last clicked row.
5. 04-sidebar-unpinned-hidden: byte-identical to 04-sidebar-unpinned-revealed (same md5). The sidebar is on screen, so the caption
   "tucked away" is false.
6. 05-toolbar-customise: the "Caret and selection" heading is cut in half at the top of the scroller.
7. 06-surface-paragraphs-indent/space and 06-surface-typeface-mono/serif: the current-line tint from the caret shot is still on and
   draws a grey box over paragraph 1.
8. 04-sidebar-pinned: captioned "(the default)" but shows the reordered bottom rows (Read, Comments, History) from the drag shot.

Minor, kept: 15-history-earlier and -latest show the same preview text (saves 4 s apart); only slider and time differ. 12-find-results
snippets start mid-word (app bug, below). 13 projects other than the demo hold 5 words each.

### Coverage

All 18 groups and every listed sub-shot are present. The "customise-toolbar dialog" is the Customise toolbar region in Settings >
Writing (no dialog exists), which is fine.

### Spec hygiene

- Gate: test.skip(!process.env.README_SHOTS) at tests/readme-gallery.spec.ts:305.
- Writes only to docs/evidence/readme/gallery/ (snap, :127) and node_modules/.cache/personal-word-beta/ (state and problems log).
- `git diff f34b75b --stat`: README.md and src/ changes belong to T413/T412, not T495. The six existing images are untouched.
- The preview "stored in this browser only" line is hidden by a DOM tweak inside snap() (:118-122). Test-only, no app change. Fine.
- Orphan `existsSync` import kept alive by `void existsSync;` near the end of the spec (minor).

### Triage of "Problems seen"

1. "Action" drop-down with Mono: expected. src/toolbar/groups/paragraph.tsx:43 shows the "Screenplay paragraph style" picker only
   when the on-screen face is mono (src/editor/documentFont.ts:30 "Screenplay tools follow this"); Screenplay is a template.
2. "853 of 400 today": expected. The daily baseline is captured when the project is opened on a day (src/App.tsx:509-519); the demo
   was opened empty and all 853 words were typed that day, so 853 is true. src/goals.ts:37 does not cap, and the footer prints
   done/target as plain numbers (src/App.tsx:2192); there is no special over-goal look, by design as written. The INDEX wrongly
   names 07-footer-several-items: the goal text shows only in 01-settings-goals (G07 restores the G00 state, which has no goal).
   Test artefact only in the sense that a smaller word count would read better in a README.
3. Floating sidebar's last row fading: expected. It is the shared scroll fade on a scrolling list (src/components/scroll-fade.css:1-17),
   telling you more rows are below; the toolbar running full width is the floating layout.
4. Sidebar-toggle icon in the breadcrumb while the health popover or Export menu is open: expected. src/styles.css:1935-1941 hides it
   at rest and shows it on .topbar:hover or :focus-within (keyboard access rule); the opened button holds focus inside the top bar.
5. Browser-preview line hidden: test-only, fine. 6. Identical "Automatic recovery" rows in 15: app behaviour (autosaves made seconds
   apart by the test). 7. Settings scroll position in 02: covered by verdict 2/repair. 8. Header colours: see verdict 3.

Other things seen (not in the worker's list):
- "Tint the current line" tints the whole paragraph, not the line: by design (src/editor/currentLine.ts:5 "marks the paragraph"),
  only the label (src/settings/defs/surface.ts:53) overstates it. Wording, not a bug.
- 16-research-source "Imported from Zotero -- review the details": accurate, G00 adds the sources through the Zotero CSL JSON import.

### Real app bugs and follow-up tasks

1. Find in project snippets start mid-word. Title: "Find in project: snippets start on a word boundary". Files:
   src/organization/replaceAll.ts:124-125 (and its test). The snippet takes 30 characters before the match with no word
   boundary and no leading "...", so rows read "ignal announced that the Erie Canal ..." and "817. The state had no trained canal e..."
   (12-find-results). Done means: the snippet starts at the start of a word (or the text) and shows a leading ellipsis when cut,
   with a unit test for a cut in the middle of a word and for a match near the start.
