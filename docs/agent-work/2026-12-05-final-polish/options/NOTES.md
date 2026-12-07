# FP03: four choices for the owner (each shown light and dark, 1280 wide)

| Choice | Option 1 | Option 2 | Plan recommends | Files |
|---|---|---|---|---|
| (a) Export popover layout | Controls in one column, the export buttons in a row under them | Controls on the left, the export buttons in a column on the right | Option 2 (actions in a right-hand column) | a-1-light.png, a-1-dark.png, a-2-light.png, a-2-dark.png |
| (b) Writing > "This document" | One flat list of all the rows | Same rows under three small headings: Type, Page numbers and notes, Contents | Option 2 (three headings) | b-1-light.png, b-1-dark.png, b-2-light.png, b-2-dark.png |
| (c) Wide popover width | 920 px (Export shown) | The whole window less a 40 px edge (Export shown) | Option 1 (920 px) | c-1-light.png, c-1-dark.png, c-2-light.png, c-2-dark.png |
| (d) Shared heading style (project title, Research, Fragments, History) | 15 px semibold, as the project title is today | 13 px bold, like sidebar headings | Option 1 (15 px semibold) | d-1-light.png, d-1-dark.png, d-2-light.png, d-2-dark.png |

Notes
- Each picture has a matching .html file (same name). They load the app's built stylesheet from `node_modules/.cache/personal-word-beta/fp/FP03-dist/` and use the real classes (`modal-backdrop`, `dialog`, `settings-field`, `settings-check`, `cluster`, `dropdown`, `tabs`, `panel-heading`, `project-title-input`).
- Sample content only: the labels and values in the rows are stand-ins for the real ones the cards will build.
- (d) is drawn on a bare page, not the full app: the Research, Fragments and History headings are shown as three panels, and the project title as its input.
- The mock-ups are static; the heading and layout differences are applied by small inline styles in each file, not by app code.
