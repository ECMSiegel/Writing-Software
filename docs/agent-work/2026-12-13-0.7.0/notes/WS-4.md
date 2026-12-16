# WS-4 -- One shared tip: OverflowTip (T943, w1c-opus-a)
State: CLAIMED (Chromium only). WS-12 (T942) approved before this card was claimed.

## What changed
- `src/components/tipPlacement.ts` (new): `tipWanted`, `placeTip`, `tipOwner`, `tipHost`, `addDescribedBy`, `removeDescribedBy`, exactly as the card's step 2.
- `src/components/tipPlacement.test.ts` (new): 12 cases (tipWanted; placeTip below / above for a two-sentence tip taller than the room below / below when it fits neither way / left clamped both sides; tipOwner on the child, a checkbox inside a label child, a sibling with and without rowFocus, none; add/remove with an existing id, twice, empty). `tipHost` is DOM-only: proved by WS-21.
- `src/components/OverflowTip.tsx` (new): `<OverflowTip label always? rowFocus?>{one child}</OverflowTip>`. `cloneElement` merges the child's ref (React 19 prop ref) and its pointer enter/move/leave, focus and blur handlers. Pointer rest: a 500 ms timer, restarted while the pointer moves. Keyboard focus (the focused element matches `:focus-visible`) shows it at once; with `rowFocus`, `focusin`/`focusout` on the child's parent element (effect). Decides with `tipWanted` on the child's own scrollWidth/clientWidth at the moment it would show. `aria-describedby` written with `addDescribedBy`/`removeDescribedBy` on the `tipOwner` element only while shown by key, never through React props. Portal to `tipHost(child)`; placed with `placeTip` (gap = computed `--space-1`), after first reading the tip at 0,0 so a transformed or filtered containing block cannot displace it (U8). Hides on blur (focus leaving the child), pointer leave (a pointer-shown tip), window resize; a capture scroll hides a pointer-shown tip and re-places a key-shown one, hiding it only once the child's box no longer meets its nearest scrolling ancestor's box (else the window's). Escape while shown: a window capture `keydown` listener hides it with `preventDefault` + `stopPropagation`; the listener exists only while a tip shows. No animation.
- `src/components/overflow-tip.css` (new): the card's step 4 rule as written; no counted property.
- `src/components/layout.css`: primitive `.tip { padding: var(--space-1) var(--space-2); }` after `.panel`.
- `src/styles.css`: `--tip-width: 320px;` in the first `:root`, after `--space-6`.
- `src/layoutBudget.json`: `"src/components/overflow-tip.css": 0` (no number raised).
- `src/components/ProjectTabs.tsx`: each tab's name button wrapped in `<OverflowTip label={tab.title}>` (re-indented only).
- `tests/ws-overflow-tip.spec.ts` (new): cases (a)-(g) of step 1 and (h) the pictures.

## Fail-first
- E2E on the untouched tree (log `v7/WS-4-logs/fail-first.log`): (a), (b), (c), (d), (f), (g), (h) fail with `getByRole('tooltip')` "element(s) not found"; (e) passes (it asserts there is no tip, which cannot fail on a tree with no tips). `7 failed / 1 passed (3.6m)`. The premises held: the long name is cut, and in (f)/(g) the strip scrolls.
- UNIT: first `Error: Cannot find module './tipPlacement'` (`Test Files 1 failed`); then scratch copies under the scratchpad (`ws4-mut-top`: placeTip returns the anchor's own top -> `3 failed | 9 passed`: below, above, neither-way; `ws4-mut-owner`: tipOwner returns the child -> `1 failed | 11 passed`: "is a checkbox inside a label child, never the label").

## Checks (after the last edit)
- TSC `npx tsc -b`: no output, exit 0.
- UNIT `npm test -- src/components/tipPlacement.test.ts`: `Test Files 1 passed (1) / Tests 12 passed (12)`.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1) / Tests 3 passed (3)`.
- GUARDS: `Test Files 3 passed (3) / Tests 33 passed (33)`.
- Spec tsc (brief's strict command on tests/ws-overflow-tip.spec.ts): no output, exit 0.
- E2E (log `v7/WS-4-logs/e2e.log`, the card's command exactly):
```
  4 failed
    tests/layout-invariants.spec.ts:597:5 > dialogs, forms, Settings, versions (T6) > MN-18: Capture quote with nothing filled in keeps its buttons disabled and in view at 2560 x 1415 / 1240 x 840 / 862 x 682 / 850 x 600
  6 skipped
  118 passed (5.3m)
```
  All 8 new cases pass: "(a) resting the pointer on a cut name shows the whole name after the pause, none before 300 ms", "(b) reaching the cut name by Tab shows it at once and describes the button, keeping its own ids", "(c) the tip is at most --tip-width wide, wraps, lies inside the window and is drawn on top", "(d) blur, pointer leave and scroll hide it; Escape hides only the tip and goes no further", "(e) a short name shows no tip, by pointer or by Tab", "(f) at 862 x 682 with the tab at the right edge the tip still lies inside the window", "(g) Tab to a cut name scrolled out of the strip: the tip shows once the strip brings it in, and stays", "(h) pictures: the long name by pointer and by Tab, and a short name hovered". Every other listed spec passed in full (fb-tab-drag 3, alignment 13, cb-backup-close 2, features 10, fp-set-aside 5, hs9 8, my-duplicate-editor 3, my-research 11, my-save-switch 1, my-shell 7, my-trash-open 4 = BASELINE). layout-invariants: 6 skipped = BASELINE; it now holds 53 cases (other cards added some); the 4 failures are MN-18's Capture-quote cases, `strict mode violation: locator('.source-item').filter({ hasText: 'Lamps and Ledgers' }).getByText('0 footnotes, 0 quotes') resolved to 2 elements`. They failed the same way in my ST-4 run at 00:26, before any WS-4 product edit existed (00:48), and passed at MN-18's own run (18:00): another card's work in the Research rows, not this card's. Not called a regression; told to the coordinator.

## Pictures (`node_modules/.cache/personal-word-beta/v7/WS-4/ws-overflow-tip--h-picture-7b130-ab-and-a-short-name-hovered/`)
Start: two projects open as tabs (the two-sentence title, then "Short"), on the Projects page. Sizes 2560 x 1415 first, then 1240 x 840 (the card's SHOTS line names these two); light and dark.
- `ws4-<size>-<scheme>-long-pointer.png` -- pointer resting on the long tab name. "Can you read the whole project name?" Yes (looked at 1240 light): the tip under the tab reads both sentences, wrapped to two lines, inside the window.
- `ws4-<size>-<scheme>-long-tab.png` -- the long name reached by Tab. Same question. Yes (looked at 1240 dark).
- `ws4-<size>-<scheme>-short-pointer.png` -- pointer on "Short". "Is there no tip?" No tip.
- In the later pictures the long tab's close button shows its ring: the previous step pressed Tab from the name to it (test state, not a defect).

## Card / code differences and choices
- Card step 1 (c) asks `document.elementFromPoint` at the tip's centre to return the tip, and step 4 gives the tip `pointer-events: none`; `elementFromPoint` skips such elements. The test lifts `pointer-events` for that one reading and restores it, so it still asks "what is painted on top". Reviewer to rule.
- "Every case fails" on the untouched tree: (e) cannot (it is the no-tip case); recorded above.
- Pointer leave hides a tip the pointer showed; a tip shown by keyboard focus stays while the focus stays (it hides on blur). The card says "hide on pointer leave"; I read that as the pointer's own tip, so a keyboard user whose mouse happens to cross the tab keeps the tip. One-line change if the reviewer reads it otherwise.
- Stop conditions: no `title` attribute or other native tooltip on the tabs (none exists in ProjectTabs.tsx); the left clamp keeps the tip inside the window (unit test + case f at 862; at 850 the same clamp applies, not run in the browser); merging the ref broke nothing (fb-tab-drag, whose refocus effect queries the name button, passes); no listed spec presses Escape on a focused, cut tab name (all passed); fixed placement under a transformed/filtered ancestor is corrected by the 0,0 read (inside a dialog it is WS-21's to prove).

## Mac-only check
- In the built app, open a project whose name is longer than its tab: rest the pointer on the tab name for half a second, then press Tab to it: both times the whole name shows in a small box under the tab, inside the window; Escape hides the box and leaves focus on the tab; a short name shows nothing. (CLAIMED: Chromium only; WebKit not named by the card.)

## Document lines
- "One shared tip, `OverflowTip`: hover after a pause or keyboard focus; only when the name is cut, or always for icon-only controls and setting explanations; drawn over any open dialog; Escape hides it first".
