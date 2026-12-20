# Brief: FIN-4a, the sidebar that stays open over the page (board task T1079)

For the owner's outside agent. Written by the coordinator (`agent-da2c`) 2026-12-17, 14:50 EST. The coordinator reviews the result.
Project folder: `/Users/ecms/Local Projects/VC Projects/Project 13 - Word Processor`. Run from it, one plain command per call, absolute paths.

## Read first
1. `AGENTS.md`.
2. `docs/agent-work/2026-12-13-0.7.0/WORKER-BRIEF.md`: "Rules that are never bent" and "Outside agents".
3. `docs/agent-work/2026-12-13-0.7.0/notes/FIN-4-PICTURES.md`, Part 2, section 1 (the evidence).
4. `docs/agent-work/2026-12-13-0.7.0/notes/WS-1.md`, line 14 (why a tuck keeps the sidebar shown while a control in it has keyboard focus).

## The fault
In a small window (850 x 600, 900 x 700) the sidebar is tucked away and opens over the page from the left edge; an unpinned sidebar uses the same code. After a mouse click on a row in it (Read manuscript, Comments, a section, Research) it stays open when the pointer moves onto the page, when the page is clicked, and when Escape is then pressed. It covers Undo, Redo, zoom, Paragraph style, Rename and Delete section, and Read's Font and Export plain text. Seen in Chromium and in Playwright's WebKit; not tried in the Mac app.

Cause as read in the code: `onMouseLeave` on `.sidebar-shell` in `src/components/ProjectSidebar.tsx` closes only when the focus is outside the sidebar, and the clicked row keeps the focus. Nothing listens for a press on the page. Escape is heard only inside the sidebar. The same `onMouseLeave` rule was in 0.6.0.

## What it must do
1. After a mouse click on a row, moving the pointer off the sidebar closes it.
2. A press on the page closes it, however it was opened (mouse or keyboard), and the press still does its normal work on the page.
3. It stays open when the pointer leaves while any of these is true: the focus inside is keyboard focus (`:focus-visible`); the focus is in a text field in it (the search field, a name being edited); a menu opened from it is showing; the mouse button is still down (dragging a row, or the width handle).
4. A press inside a menu or a dialog is not a press on the page.
5. Unchanged: the docked (pinned) sidebar, the floating sidebar, opening from the edge, Escape inside the sidebar, "Show sidebar" by keyboard (WS-27), and the tuck rule of WS-1. No saved setting changes, and nothing is written to the project.

Make the smallest change that does this. No change to looks, words or animation.

## Files
- `src/components/ProjectSidebar.tsx`
- `tests/ws-overlay-closes.spec.ts` (a draft by the coordinator, yours to change)
- `docs/agent-work/2026-12-13-0.7.0/notes/FIN-4a.md` (you write it)

Nothing else. Other uncommitted files in the tree belong to the coordinator: leave them. In particular do not edit `docs/changelog.md`, the version files, the two budget files, `HANDTEST.md`, or the specs `my-updates`, `fp-export-popover` and `fb-folders`.

## State of the draft test
8 cases, run on the code as it is now (Chromium): all 8 fail, but only 2 for the right reason. "a press on the page closes it" fails as it should (`is-revealed` stays). The other 6 run into the time limit at a step inside the sidebar; the likely cause is how the draft finds the row or the search field, but that was not looked into. Repair the draft first, so that each case for rules 1 and 2 fails on today's code because the sidebar stays open. The "keep it open" case should pass before and after. Add a case for rule 3's mouse button and for rule 4's dialog. Show the failing output before your fix.

## Checks (Node 22; browser runs only through the slot script, never with `--slot1`)
Put this in a script file outside the project and run the file, so that each call stays one plain command:

    export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
    cd "/Users/ecms/Local Projects/VC Projects/Project 13 - Word Processor"
    scripts/test-slot.sh "FIN-4a" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npx playwright test tests/ws-overlay-closes.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/FIN-4a'

1. `npx tsc -b` and `npm test`.
2. The new spec in Chromium, and again with `PW_BROWSER=webkit` in front of `npx playwright test`.
3. In Chromium, the specs that use the sidebar: `ws-fit`, `ws-reveal-focus`, `ws-narrow-return`, `ws-narrow-split`, `ws-tucked-row-settles`, `floating`, `motion`, `layout`, `my-find`, `my-multiselect-sidebar`, `sidebar-context-menu`, `sb-bottom-rules`, `sb-list-cut`, `sb-scroll-open`, `scrollspy`, `st-group-name`, `kb-swatches`, `rd-controls`, `w9-open-beside`. A failure: run it alone; if it still fails, say so in the notes.
4. WebKit for `ws-fit`, `ws-reveal-focus` and `floating`. WebKit has older failures on this Mac, so list what fails and do not repair other tests.

## Never
No `git stash`, `checkout`, `reset`, `clean`, `restore`, commit or push. No `rm -rf`. No installs. Do not open the Mac app, build it, or take the screen. Do not read the owner's projects, app data or any `.env`. Keep no doctored copy inside the project.

## Finish
Write `notes/FIN-4a.md`: what changed and why, the failing output before, the passing output after with counts, and anything you could not settle. Say CLAIMED, not verified. Then `done T1079` and `leave`. The coordinator reviews; do not approve your own card.
