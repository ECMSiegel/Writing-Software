# FP1A (T527): What's new shows highlights and a link
Changed: src/updates/changelog.ts (new changelogHighlights; section lookup shared via rawSection), src/updates/changelog.test.ts (new, 6 cases), src/app/overlays/WhatsNew.tsx (highlights as a list when present, else the whole section as before; a "Full change log" button that calls openExternal), tests/my-updates.spec.ts (two new cases; stand-in change log made by rewriting the bundled JS in a route). No CSS, no Highlights text written (FP42).
## Link address
Used the address git remote -v shows: https://github.com/ECMSiegel/Personal-Word/releases (coordinator instruction; the card names ECMSiegel/Writing-Software, GitHub redirects the old name). FP40 updates it when the remote changes: constant CHANGE_LOG_URL at the top of src/app/overlays/WhatsNew.tsx. Visible strings still say "Personal Word" (Decision 16).
## Fail-first
Unit: before the code, all 6 new cases failed with "TypeError: changelogHighlights is not a function".
Browser (before WhatsNew.tsx change):
  ✘  3 tests/my-updates.spec.ts:106:1 › What's new shows the highlights and a Full change log link when the section has them (7.3s)
  ✘  4 tests/my-updates.spec.ts:134:1 › What's new keeps the whole section, and still offers the link, when it has no highlights (6.5s)
    Error: expect(locator).toHaveText(expected) failed
    Timeout: 5000ms
    Error: expect(locator).toBeVisible() failed
    Timeout: 5000ms
    Error: element(s) not found
## Checks
- npx tsc -b: no output. UNIT src/updates: 14 passed.
- E2E tests/my-updates.spec.ts: 4 passed.
## Owner look
Nothing shows highlights yet (the 0.4.0 section has none); the dialog looks as before plus a "Full change log" button beside Close. It opens the releases page in the browser. Highlights appear once FP42 adds a "### Highlights" block.
## Plan differences
- Plan says the link goes to Writing-Software/releases; coordinator said use the git remote address (Personal-Word). Link shown even when there are no highlights ("followed by one link" in both cases).
- The link is a Settings-style button, not a text link: no CSS allowed in Wave 1. A restyle is for a later task.
- The e2e cannot see which address was opened in the browser preview (previewOpened is module-private); it checks the button exists and clicking raises no error.

## Opus review, 2026-12-07

Opus review agent-8ebc: REJECT (one visible defect). Unit (6 cases) and the browser fail-first are real; fp1a3.log has 4 passed, status 0. changelogHighlights stops at the next ## or ### heading and ignores other versions' Highlights; changelogSection is unchanged. My screenshots (Plain/Color x light/dark x 900/1280/1600, plus hover and keyboard focus, with and without highlights: node_modules/.cache/personal-word-beta/fp/review-8ebc/shots/fp1a-*): the list reads well, nothing is clipped, square corners, no fill. DEFECT: ModalFrame focuses the first button when it opens (src/app/ProjectDialogs.tsx:13). That is now "Full change log" (WhatsNew.tsx:56), so the dialog opens with the browser link focused, and Enter or Space, which closed it before, now opens the releases page. See fp1a-whatsnew-hl-plain-light-1280.png: the focus ring is on Full change log. REQUIRED: 1. src/app/overlays/WhatsNew.tsx:55-58: Close gets the focus when the dialog opens. Simplest: put Close first and Full change log after it in the same dialog-actions row (ModalFrame is not this task's file). 2. tests/my-updates.spec.ts: assert Close is focused when the dialog opens; show it failing before fix 1. RULINGS: (a) The link drawn as a settings-button, like Close, is ACCEPTED for good: it is an action in the dialog's action row and needs no restyle later. (b) The link is shown even when there are no highlights: ACCEPTED. (c) CHANGE_LOG_URL using the git remote's Personal-Word address: ACCEPTED for now. FP40's card does not catch it (its address list names only the update check, and src/productName.test.ts looks only for "Personal Word" with a space), so the coordinator must add "WhatsNew.tsx CHANGE_LOG_URL -> ECMSiegel/Writing-Software/releases" to FP40.

## Repair (agent-bbeb, Opus), 2026-12-07
Fixes only the review's defect. src/app/overlays/WhatsNew.tsx: Close now comes first in the dialog-actions row and Full change log after it, so ModalFrame's first-button focus lands on Close again. CHANGE_LOG_URL untouched (FP40). tests/my-updates.spec.ts: new case "What's new opens with Close focused, and Enter closes it without opening the change log" (asserts Close is focused, takes light/dark shots, presses Enter, expects the dialog gone; the change log button leaves the dialog open, so a closed dialog means Close was pressed and nothing was opened).
Fail-first (before the WhatsNew.tsx edit; log node_modules/.cache/personal-word-beta/fp/FP1A-repair/fail.log):
    ✘  1 tests/my-updates.spec.ts:146:1 › What's new opens with Close focused, and Enter closes it without opening the change log (6.8s)
    Error: expect(locator).toBeFocused() failed
    Locator:  getByRole('dialog', { name: 'What\'s new in Personal Word 0.4.0' }).getByRole('button', { name: 'Close', exact: true })
    Expected: focused
    Received: inactive
  1 failed
After the fix (pass.log): E2E tests/my-updates.spec.ts 5 passed (11.0s), slot status=0. UNIT src/updates: 2 files, 14 passed.
TSC `npx tsc -b`: one error, not in this task's files: src/settings/SetupBlock.tsx(5,37) TS6133 'customLooks' is declared but never read (uncommitted edit from another task; that file is registered to T365/T420/T458).
Screenshots (Close has the focus ring, Full change log beside it): node_modules/.cache/personal-word-beta/fp/FP1A-repair/out/my-updates-What-s-new-open-b4f4f-hout-opening-the-change-log/fp1a-whatsnew-focus-light.png and fp1a-whatsnew-focus-dark.png.
Owner look: open What's new after an update; the focus ring is on Close and pressing Return closes it.

## Opus re-review, 2026-12-07

Opus re-review agent-8ebc: APPROVE. WhatsNew.tsx now puts Close first and Full change log after it, so the focus ModalFrame gives the first button lands on Close and Enter closes the dialog. RULING on order: Close first is right and needs no special focus code. Every dialog in the app puts its dismiss button first, then the other actions: Trash.tsx:68 Close, replaceInProject.tsx:60 Cancel then Replace all, ProjectDialogs.tsx:54/58, CslImportPreview, CaptureQuote, SettingsPage:412. Fail-first is real (fail.log: Close not focused). pass.log: 5 passed, status 0. The screenshots save through testInfo.outputPath (Decision 8). I looked at them in light and dark: the focus ring is on Close and Full change log sits beside it; square, no fill, nothing clipped. The tsc error in SetupBlock.tsx:5 belongs to FP17, not to this task.
