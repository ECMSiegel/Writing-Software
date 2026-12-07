# FP03b: three compact Export layouts (1280 wide, light and dark)

| Option | What it is | Files |
|---|---|---|
| 1 | Small popover (320 px) under the top-right "Export" button: the three settings as label/value rows, Include bibliography, a thin divider, then the seven export actions as menu rows | e-1-light.png, e-1-dark.png |
| 2 | The same popover, actions first as menu rows, then a divider, then the settings one line each | e-2-light.png, e-2-dark.png |
| 3 | Small centred dialog in the app's normal dialog frame (420 px, with the "PERSONAL WORD" line above the title): settings in the left column, the seven actions in the right column | e-3-light.png, e-3-dark.png |

- Same contents in all three: Font size, Line spacing, First-line indent, Include bibliography; Export DOCX, Export PDF, Export Markdown, Markdown with images (.zip), Export plain text, Complete project (.json), Preview PDF.
- None is marked as recommended. Sizes: options 1 and 2 are 320 x about 380 px (the same size); option 3 is 420 x 390 px, wider and slightly taller, because it uses the app's real dialog frame (32 px padding, the "PERSONAL WORD" line). In option 3 the longest action, "Markdown with images (.zip)", has 28 px to spare in its column.
- Each picture has a matching .html that loads the app's built stylesheet from `node_modules/.cache/personal-word-beta/fp/FP03-dist/` and uses real classes (`popover`, `menu`, `popover-item`, `menu-rule`, `dropdown`, `settings-check`, `modal-backdrop`, `dialog`, `eyebrow`).
- The page behind is blurred; in the two popover options the top bar stays sharp so the Export button is readable. Sample text only; the layout is static inline styles, not app code.
