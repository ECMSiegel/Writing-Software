# OW-3 -- The Projects page header row is one Tab stop

Task T1046, worker w2-sonnet-c. State: CLAIMED, in review (Chromium and Playwright WebKit; not the Mac app).

## Progress
Done: spec (10 cases), code, found specs, Tab-stop numbers, pictures. Nothing left.

## What changed
- `src/library/Outline.tsx`: a second `useRovingLists(headerRef, { lists: ".outline-header", rows: ".outline-header", line: true })`, props spread on the header row. `rovingList.ts` untouched. Resize handles: Enter or Space starts keyboard resizing (it no longer sorts); while resizing, Left/Right change the width by 8 (as before), Enter keeps it, Escape puts back the width it started at (and does not reach the page); `onBlur` keeps the width and ends resizing. Outside resizing the handle's arrows are the hook's (move). A keyboard-made click (`detail === 0`) on a handle does nothing. Accessible description via `aria-describedby` to a hidden span: "Press Enter or Space to resize with the arrow keys." / "Resizing. Left and Right change the width, Enter keeps it, Escape puts the old width back." Name (`Resize X column`) and `aria-valuenow` unchanged.
- `tests/ow-projects-header.spec.ts` (new, 10 cases): one stop and Tab/Shift+Tab; walk in DOM order with `:focus-visible`, Right at the end stays and does not scroll, Home/End; remembered control; Enter/arrows/Enter; Space + Escape; leave mid-resize; sort Enter, Alt+Arrow, Shift+F10 still work; mouse drag and click; pictures light and dark.
- `tests/kb-tab-stops.spec.ts`: Projects page now asserted `toBe(11)` (constant `PROJECTS_AFTER`). Before: recorded only; KB-20 measured 19 (Wave 0 baseline 20).
- `tests/my-columns.spec.ts` (Specs found, registered, approved copy in `notes/approved/OW-3/`): three places press Enter on the handle before the arrows. Keys only.

## Tab stops, Projects page
| Size | Wave 0 | KB-20 | Now |
|---|---|---|---|
| 1240x840 | 20 | 19 | 11 |
| 2560x1415 | 20 | 19 | 11 |
The header's 9 stops (Name + 4 columns x sort and handle) are 1.

## Fail-first
Approved-base Outline.tsx swapped in (announced, msg 5557; cmp `restored-same`), `v7/OW-3-logs/failfirst.log`: `9 failed`, `1 passed` (the mouse guard). Reason: walkTo "Expected sort:Words, Received sort:Name" (arrows do not move), one-stop count.

## Checks (logs in node_modules/.cache/personal-word-beta/v7/OW-3-logs/)
- `npx tsc -b`: no output.
- Test-file tsc (3 files): only the two known base errors (galleryStates.ts, layout-helpers.ts) and `tests/my-columns.spec.ts(173) rowNames unused` which is old code, not mine.
- GUARDS `Tests  33 passed (33)`; BUDGET `Tests  3 passed (3)`; RATCHET `Tests  2 passed (2)`.
- E2E spec + kb-tab-stops (final.log): `14 passed (14.2s)`.
- E2E found/related, 29 specs (found.log): `13 skipped` / `253 passed (3.9m)`, 0 failed. The skips are screenshot cases (fb-folders, my-columns-shots x2, my-multiselect-projects, ob-outline, ob-drag, ob-sort-menu x4, ob-pins x3).
- WEBKIT: `browser: webkit`; `11 passed (15.5s)` (identity 1 + 10).

## Pictures (`v7/OW-3-shots/`, 18; WebKit copies in `OW-3-wk/`)
`<size>-<light|dark>-{sort,handle,resizing}.png` at 2560x1415, 1240x840, 850x600; reached by keys only. Looked at 2560 dark sort (ring on "Words"), 1240 light handle (ring around the 8 px edge with the accent line), 850 dark resizing. Seen: the resizing picture looks the same as the focused handle (no new look was allowed); the state is told by the description only.

## Mac-only check
In the built app: Tab to the Projects header, Right/Left through Name, sort buttons and edges; on an edge Enter, arrows, Escape.

## Document lines
User guide "Projects page": "The column headers are one Tab stop: Left and Right move between sort buttons and column edges. On an edge press Enter or Space, use the arrows to resize, Enter to keep, Escape to undo."

## Card says / code says
- Escape restores the width it began at; a column with no saved width gets its measured width saved.

## Repair (w2-sonnet-c, after w2-rev-f's rejection)
- `src/library/Outline.tsx` only. Keyboard resizing now works on a draft width (shown at once through the column's CSS variable, not saved). Enter or leaving the handle saves it, and only if it differs from the start; Escape drops the draft, so saved widths are exactly as before (a column with no saved width keeps following its default). No change to ProjectLibrary.
- A polite `role=status` (visually hidden) child of the outline says "Resizing <label> column. Arrow keys change the width, Enter keeps it, Escape puts the old width back.", then "<label> column width kept." or "<label> column width put back."
- Spec: 3 new cases (Escape leaves saved widths unchanged, no saved width and a saved width of 100; the status text). Spec now 13 cases.
- Fail-first on the pre-repair code (`v7/OW-3-logs/repair-ff.log`, announced msg 5565, cmp `restored-same`): `2 failed`, `11 passed`. "no saved width": Expected null, Received {"words": 72}. Status case: no role=status. The "a saved width" case passed on the old code (it already restored the saved width); it stays as a guard.
- Checks (`repair.log`): TSC no output; spec, kb-tab-stops, my-columns, kb-projects-rows, ob-sort-menu, pj-column-width: `4 skipped` / `55 passed (1.0m)`; WebKit: `browser: webkit`, `14 passed (23.5s)`; GUARDS `Tests  33 passed (33)`; BUDGET `Tests  3 passed (3)`; RATCHET `Tests  2 passed (2)`. Test-file tsc: no error in ow-projects-header.
- Not changed: how a resizing handle looks, the focus ring over the label's last letter (owner's decision).

## Second repair (w2-opus-l, after w2-rev-f's second rejection)
- `src/library/Outline.tsx` only. The three pieces of keyboard-resize state (a ref with start and live width, a `resizing` column, a `draft` width) are now one state, `keyRun = { column, start, width? }` (`width` only once an arrow is pressed). The shown width, the "Resizing" description and what is saved all read that one value, so they cannot disagree.
- Fault 1 (drag lost): `onPointerDown` (left button) on any handle now calls `endKeyResize(true)` first. An open run is kept (saved once, only if an arrow changed it) and ended, so the drag starts from the width on screen and is the last write; a later Enter starts a new run, and Escape, Enter or blur with no arrow write nothing. Same rule as a drag of another handle, which the reviewer called fine.
- Fault 2 (start not re-announced): the status now uses ProjectLibrary's way: clear, then write on the next animation frame (`announceFrame`, cancelled on unmount). So every start, kept and put back is a new write, the same text twice too. Leaving by Tab stays silent.
- Spec, 2 new cases (15 now): "a mouse drag while resizing by keys wins: shown and saved widths are the drag's, and later keys write nothing over it"; "every start of resizing is announced again, the same column twice too" (a MutationObserver counts the writes that start "Resizing Words column").

### Fail-first (current code before this repair, `v7/OW-3-logs/repair2-ff.log`)
`2 failed`. Drag case: saved `{words: 128}` but `Expected: 128 / Received: 88` for the shown width (aria-valuenow) -- the draft still covered the drag. Announce case: `Expected: 2 / Received: 1`.

### Checks (after the repair)
- TSC (`npx tsc -b`): no output, exit 0. Test-file tsc on `tests/ow-projects-header.spec.ts`: no output, exit 0.
- GUARDS `Tests  33 passed (33)`; BUDGET `Tests  3 passed (3)`; RATCHET `Tests  2 passed (2)`. `git diff --check` on both files: clean.
- E2E (`repair2.log`): ow-projects-header + kb-tab-stops + my-columns, Chromium: `38 passed (28.3s)`, none skipped, none failed. Both new titles in the output.
- WEBKIT (`repair2-wk.log`): `browser: webkit`; browser-identity + ow-projects-header `16 passed (25.9s)`.

### The whole resize state, looked at once
Orders checked by reading the code against the one-state model: Enter/arrows/Enter, Enter/Escape, Enter/arrows back to start/Enter (writes nothing), Enter/arrows then Tab, click elsewhere, right-click menu, sort click (all blur the handle: kept once), drag on the same or another handle (kept, then the drag), saved widths changed underneath while a run is open (the run's tried width stays shown and is what Enter saves; Escape shows the new saved width: shown and saved agree either way). No further fault in this card's scope.
Left as notes, not changed:
- A run whose handle disappears without a blur (the column hidden while focus stays on its handle) would keep `keyRun`; today the only way to hide a column is the column menu, which takes focus first (blur keeps the run), so it cannot happen. Chromium also does not fire blur on removal, so a future "hide" shortcut on the handle would need to end the run.
- The window losing focus fires blur on the handle (keeps the width); not produced headless.

### Mac-only check
In the built app: on the Projects page, Tab to the header, Right to the Words edge, Enter, Right twice, then drag the same edge with the mouse: the column follows the drag and stays there after Enter or Escape. With VoiceOver: Enter, Right, Tab, Shift+Tab, Enter -- "Resizing Words column" is read both times.

## Addition: the resizing look (w2-opus-l; owner approved 2026-12-16, sent by the coordinator)
The card had gone to review before this addition arrived; the coordinator sent it back (procedure only) so `src/library/outline.css` could be registered (`files add`, it was unowned).
- `src/library/outline.css`: new rule `.outline .outline-resize[data-resizing]`. A focused handle draws one 2 px `--accent` line in the middle of its 8 px box; a handle being resized by keys draws two 2 px lines with a 2 px gap (a grip). Told apart by shape, not colour; same box, so nothing moves its neighbours. Same token and same background-line technique as the existing handle rule; no spacing property, so `src/layoutBudget.json` is untouched (BUDGET passes). The focus ring and the ring over the label's last letter are unchanged.
- `src/library/Outline.tsx`: `data-resizing` on the handle, read from the same `keyRun` state. It goes the moment the run ends: Enter, Escape, blur, or a mouse press (which ends the run first). A mouse drag adds nothing (it has no run).
- Checklist "Before you touch the interface": 1 no spacing property; 2 no old declaration overridden (a new attribute state); 3 hover/focus rule untouched; 4 no fill; 5 colour only `--accent`, square, flat, no shadow (the background "gradient" is the existing solid-line technique, two solid stops); 6-7 no type or icon change.
- Spec, 3 new cases (18 now): "a handle being resized by keys looks different from one that only has focus, and the look ends with the resize" (compares the computed background lines, opacity, the handle's box and the Sections heading's box; ends by Enter, Escape, leaving, a mouse press); "pictures, high-contrast: ..." and "pictures, night: ..." (light and dark each).

### Fail-first (`v7/OW-3-logs/look-ff.log`, before the CSS and the attribute)
`1 failed`: `Error: Enter` / `Expected: not "linear-gradient(rgb(0, 105, 217), rgb(0, 105, 217)) | 50% 50% | 2px 100%"` -- the resizing handle drew exactly the focused look.

### Checks (`v7/OW-3-logs/look.log`)
- TSC: no output, exit 0. Test-file tsc on the spec: no output, exit 0.
- Chromium, ow-projects-header + kb-tab-stops + my-columns: `41 passed (32.0s)`, none skipped or failed.
- WEBKIT: `browser: webkit`; browser-identity + ow-projects-header `19 passed (38.3s)`.
- GUARDS `Tests  33 passed (33)`; BUDGET `Tests  3 passed (3)`; RATCHET `Tests  2 passed (2)`; `git diff --check` clean.

### Pictures (2560 x 1415, Chromium; header strip; reached by keys: Words handle focused, then Enter)
Full strips in `node_modules/.cache/personal-word-beta/v7/OW-3-shots/look/`, enlarged crops of the handle in `.../OW-3-shots/look/zoom/`:
`2560x1415-{light,dark}-{handle,resizing}.png` (the resizing ones after two Right presses), `2560x1415-high-contrast-{light,dark}-{handle,resizing}.png`, `2560x1415-night-{light,dark}-{handle,resizing}.png`.
Looked at: light handle/resizing, dark resizing, High contrast dark handle/resizing, High contrast light resizing, Night dark resizing. Seen: focused = one line inside the focus ring; resizing = two lines inside the same ring, plain at a glance in every look; nothing beside it moved (Words label and Sections unchanged when no arrow was pressed).

### Mac-only check (addition)
In the built app at 1x and 2x: Words edge focused shows one line; after Enter two lines; Enter, Escape, Tab away or a mouse press returns it to one line at once.
