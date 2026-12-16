# RS-6 -- Quieter acquisition links beside an open source; Delete note clear of its menu (T960)
Worker: w1d-opus-t (Opus). State: CLAIMED (Chromium only).

## What changed
- `src/research/ResearchPanel.tsx`: the acquisition grid (`research-actions research-actions-grid`) and `zotero-refresh-section` gain the class `is-quiet` while `openId` is set (RS-D11). Nothing else changed: same buttons in the same order, so the keyboard order is unchanged.
- `src/research/research.css`
  - New `.research-panel .is-quiet button:not(:disabled) { color: var(--text) }`. `:not(:disabled)` leaves a Zotero button that is busy refreshing in the shared disabled grey (`--muted`), so a quiet link never takes the disabled look.
  - `.note-row`'s `gap` value goes from `var(--space-3)` to `var(--space-5)`. It is the same declaration, so the count is unchanged (RS-D12).
- `src/layoutBudget.json`: not changed (`research.css` stays at 52). BUDGET passes.
- `tests/cb-research-actions.spec.ts`: not changed. It checks only the two-and-two positions, and it passes.
- `tests/rs-notes-actions.spec.ts` is new, with 6 cases:
  - `acquisition links are quiet while a source is open; Cite here stays the accent`
  - `Delete note sits --space-5 off its dropdown, on the same row`
  - `scene Sources (L079): back on Sources, the first saved source is near the top of the body`
  - `scene Rules, notes and folder: each Delete note belongs to its own note; a rail jump shows the note whole`
  - `pictures: light`, `pictures: dark`
  - The colours are compared with `var(--text)` and `var(--accent)`, each resolved by a probe in the panel; `--space-5` is resolved the same way.

## Fail-first
Run on the tree after RS-5 with the product untouched. Log `node_modules/.cache/personal-word-beta/v7/RS-6-logs/failfirst.log` (`-g "scene|quiet|Delete note sits"`):
```
  ✘  1 ... acquisition links are quiet while a source is open; Cite here stays the accent
RS-6 Delete note gap: 12.00 px, --space-5 24 px
  ✘  2 ... Delete note sits --space-5 off its dropdown, on the same row
RS-6 first saved source row: 220.4 px below the top of .research-body
  ✓  3 ... scene Sources (L079) ...
  ✓  4 ... scene Rules, notes and folder ...
    Error: Capture quote with a source open  Expected: "rgb(36, 36, 40)"  Received: "rgb(0, 105, 217)"
    (the same for Enter manually, Upload PDF, Import file, Connect local Zotero)
    Error: gap equals --space-5  Expected: <= 0.5  Received: 12
  2 failed
  2 passed
```
- The two scenes are guards (steps 5 and 6) and pass on both trees.
- Scene Sources: the first saved source is **220.4 px** below the top of `.research-body` at 1240 x 840 after Notes and back. That is under the 420 px limit, so there is no question for the owner.

## Checks (`plancheck.py --checks RS-6`)
1. TSC `npx tsc -b`: no output, exit 0.
2. BUDGET and 3. GUARDS, run together (`npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): `Tests 36 passed (36)`.
4. E2E `tests/rs-notes-actions.spec.ts tests/cb-research-actions.spec.ts tests/research.spec.ts tests/zotero.spec.ts`. Log `RS-6-logs/e2e-1.log`:
```
RS-6 Delete note gap: 24.00 px, --space-5 24 px
RS-6 first saved source row: 220.4 px below the top of .research-body
  42 passed (1.0m)
test-slot: 21:08:48 slot 1 released (RS-6) status=0
```
   No case was skipped (`BASELINE.md` lists no skips for these files). The 6 new cases ran and passed.
5. Spec type-check (the brief's line) on `tests/rs-notes-actions.spec.ts`: no output, exit 0.

## Pictures (SHOTS)
Folder `node_modules/.cache/personal-word-beta/v7/RS-6/rs-notes-actions-pictures-<scheme>/`. Plain, System font.
- Starting state: six imported books and three notes.
- `sources-open-<w>x<h>-<scheme>.png`: Sources, with the first source open and the body at its top.
- `notes-<w>x<h>-<scheme>.png`: Notes.
- Sizes: 2560 x 1415, then 1240 x 840. 8 files.
- Looked at by me:
  - `sources-open-1240x840-light`: the four links and "Connect local Zotero" are in the text colour, and the open source's Remove and the tabs stay accent. "Is a saved source the first thing under the links?" Yes: the open source's row comes straight after the Zotero line.
  - `notes-1240x840-dark`: "Which note does this Delete note belong to?" Each Delete note sits at the right end of its own "Attach to source" row, 24 px off the chevron, above that note's divider.
  - The other 6 were not looked at.

## For the owner
- In text colour the quiet links read as plain words rather than as links while a source is open (RS-D11 as written). They are not the disabled grey. LK-3's disabled rule does not apply to them: they are never disabled, and `:not(:disabled)` keeps a busy Zotero button's own grey.

## Mac-only check
- In the Mac app, open a source in Research: Capture quote, Enter manually, Upload PDF, Import file and Connect local Zotero turn the text colour, and Cite here stays blue. Close the source: they are blue again.
- On Notes, Delete note sits clearly apart from the dropdown's chevron, on the same line.

## Document lines
- design-system, "Notes tab (wave 6, T228)": "The dropdown and Delete note share one row, `--space-5` apart."
- design-system, Research panel: "While a source is open, the acquisition links and the Zotero buttons take the text colour; the open source's Cite here is the accent action."
