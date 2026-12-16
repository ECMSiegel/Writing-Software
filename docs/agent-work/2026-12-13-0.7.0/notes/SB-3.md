# SB-3 -- The sidebar opens at its top, and a row's menu does not move the list (investigate)

Task T985, worker w1d-opus-r (Opus). Ledger row SB-e. State: CLAIMED -- **not reproduced**; no product code changed (`src/components/ProjectSidebar.tsx` untouched by this card).

## Finding
At 862 x 682 and at 1240 x 840 (Chromium) `.sidebar-groups` `scrollTop` stays 0 and the Manuscript heading stays inside the list's rect in every state the card names. The list is cut (taller than its room) in every one of them:
- (a) first open (at 862 x 682 the sidebar is tucked; it is shown with its "Show sidebar" button, as a person would);
- (c) a right click with the mouse on a source row that is wholly in view, with the source's own menu open (its "Open" item is checked). At 862 x 682 no source row is in view at first, so the test collapses Fragments with its chevron, as a person would. That collapse is the "group above changes height" suspect, and it did not move the list;
- (d) Escape closes the menu and focus returns to the source row (`closeMenu`'s plain `focus()` on an in-view row did not scroll);
- (e) Option+Down on that row (the `pendingFocus` refocus did not scroll);
- (b) a mouse click on the bottom row Read manuscript.

None of the suspects shows: `focus()` without `preventScroll` in `closeMenu` and in `pendingFocus` (the row is in view, so focusing it does not scroll), scroll anchoring, or the harness. The 0.6.0 pictures (`read--page--empty-sections-narrow--light.png`, `sidebar--context-menu--source--light.png`) were probably reached by a scripted click on a row below the cut: Playwright's `locator.click` scrolls its target into view. This test avoids that by using `page.mouse` only, and the 0.6.0 library records no reach steps for them. Following the card's default, I changed nothing; hand-test line 7 stays.

The list's `scrollTop` is saved nowhere (Decision 17): the card's step 3 fix was not needed, and nothing was added.

## What changed
- `tests/sb-scroll-open.spec.ts` (new), 3 cases, kept as a guard. It was **never shown failing**, because the fault did not reproduce. Cases:
  1. `862 x 682: the list opens at its top and a source row's menu, Escape and Option+Down do not move it`
  2. `1240 x 840: the list opens at its top and a source row's menu, Escape and Option+Down do not move it`
  3. `2560 x 1415: the list is not cut, so there is nothing to scroll (picture)` (the owner's size has no cut list: `cut: false`).
  - Fixture: seeded through the saved project (as tests/pages-helpers.ts `seedBlocks` does). Five sections, one of them empty, three fragments, and six sources written directly rather than through a CSL import (the same sidebar rows, faster). Each state is reached with `page.mouse` at a row in view or with the keyboard, and the pointer is parked afterwards: at (0, 0), or inside the overlay sidebar's top while it is an overlay (leaving it hides it).

## Run output (`node_modules/.cache/personal-word-beta/v7/SB-3-logs/failfirst-7.log`; the product tree was untouched, so this is both the fail-first and the acceptance run)
```
SB-3 sidebar tucked: shown with Show sidebar
SB-3 (a) first open: {"scrollTop":0,"headingInside":true,"cut":true}
SB-3 collapsed fragments to bring a source into view
SB-3 (c) right click on a source row, menu open: {"scrollTop":0,"headingInside":true,"cut":true}
SB-3 (d) Escape closes the menu: {"scrollTop":0,"headingInside":true,"cut":true}
SB-3 (e) Option+Down on the row: {"scrollTop":0,"headingInside":true,"cut":true}
SB-3 (b) a click on Read: {"scrollTop":0,"headingInside":true,"cut":true}
  ✓  1 tests/sb-scroll-open.spec.ts:96:3 › 862 x 682: ... (2.1s)
SB-3 (a) first open: {"scrollTop":0,"headingInside":true,"cut":true}
SB-3 (c) ... (d) ... (e) ... (b) ... all {"scrollTop":0,"headingInside":true,"cut":true}
  ✓  2 tests/sb-scroll-open.spec.ts:96:3 › 1240 x 840: ... (1.6s)
SB-3 2560: {"scrollTop":0,"headingInside":true,"cut":false}
  ✓  3 tests/sb-scroll-open.spec.ts:147:1 › 2560 x 1415: ... (1.5s)
  3 passed (7.3s)
```
Earlier logs `failfirst.log` to `failfirst-6.log` are drafts of the spec: the tucked sidebar was not shown; the pointer was parked outside the overlay so it hid; the selector picked the Research heading, which also has a `data-row-id`; and a strict-locator error. None of them showed a scrolled list.

## Checks (`plancheck.py --checks SB-3`)
- TSC `npx tsc -b`: exit 0, no output.
- BUDGET + GUARDS + RATCHET `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts`: `Test Files 5 passed (5)`, `Tests 38 passed (38)`.
- Spec type check (`npx tsc --noEmit ... tests/sb-scroll-open.spec.ts`): exit 0, no output.
- E2E(tests/sb-scroll-open.spec.ts): 3 passed, 0 skipped (above).
- E2E(tests/w9-sidebar-scroll.spec.ts tests/sidebar-context-menu.spec.ts tests/drag-reorder.spec.ts), output `v7/SB-3-b`, log `SB-3-logs/e2e-b.log`:
  ```
  Running 47 tests using 3 workers
    4 skipped
    43 passed (1.1m)
  ```
  The 4 skipped are `sidebar-context-menu`'s, as BASELINE lists (18 / 0 / 4).

## Pictures (SHOTS; folder `node_modules/.cache/personal-word-beta/v7/SB-3/`)
Question for each: "Is the list at its top, with the Manuscript heading showing?"
- `.../sb-scroll-open-862-x-682-.../sb3-open-light-862x682.png`: (a) after Show sidebar.
- `.../sb3-menu-light-862x682.png`: (c). Looked at: yes. The list is at its top (Manuscript and Opening first); Fragments is collapsed; the menu of "0 -- Coastal Methods (2010)" (Open, Move up disabled, Move down, Delete source) is open over the list.
- `.../sb3-read-dark-862x682.png`: (b) after Read manuscript, dark.
- `.../sb-scroll-open-1240-x-840-.../sb3-open-light-1240x840.png`, `sb3-menu-light-1240x840.png`, `sb3-read-dark-1240x840.png`: the same three states.
- `.../sb-scroll-open-2560-x-1415-.../sb3-open-light-2560x1415.png`: the whole list fits, so there is no cut at the owner's size.

## For the owner / coordinator
- Nothing to decide. Card default applied: change nothing, keep hand-test line 7.

## Hand-test line (7, kept)
- In the Mac app, in a project whose sidebar list is taller than the window: open the project, then right-click a source row that is in view, press Escape, then press Option+Down. Does the list stay where it was, with the Manuscript heading showing?

## Mac-only check
- WebKit's scroll anchoring and focus scrolling can differ from Chromium's. The hand-test line above is the check.

## Document lines
- None (not reproduced).
