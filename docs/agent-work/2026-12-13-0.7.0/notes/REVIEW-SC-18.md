# Review of SC-18 (T1078) -- w2c-rev-n, Opus reviewer 0.7.0, 2026-12-17

Verdict: REJECT. Results CLAIMED (browser only, Chromium and Playwright WebKit; nothing ran in the Mac app).
Copy reviewed: `scratchpad/copies/SC-18M` (read only). Probes: `scratchpad/copies/review-SC-18` (own copy; it also holds a one-line probe hook in `src/native/menu.ts` that puts the preview menu model on `window.__probeMenu`, a `docs/agent-work` symlink for settingTips, and `tests/zz-review-sc18-probe.spec.ts`). Logs: `scratchpad/rev18/`.

## What I ran
- `git diff` of SC-18M equals `notes/patches/SC-18.patch` (index lines aside); 9 files, as the notes say. No other file changed.
- `npx tsc -b`: exit 0. Tests tsc on the four changed specs: no error.
- Full unit suite, ordinary: 1 failed test plus 2 failed files. The failed test is `src/native/native.test.ts` "menu model is kept...", caused by my own probe hook, so it does not count. The 2 failed files are `src/toolbar/order.test.ts` and `src/toolbar/registry.test.ts`, which fail to load with "ReferenceError: Cannot access '__vite_ssr_import_18__' before initialization". They pass without SC-18's action file and fail with it (shown both ways; finding 1).
- Full unit suite, `VITE_SC_DISABLED=1`: the same, plus `src/settings/store.test.ts` "every def file's settings are in the list". That one is only the withdrawn definition, the failure the coordinator accepted.
- Mutations of the unit tests (each put back and checked with `cmp`): removing the MENU_REFRESH dispatch, `checked` always false, order 31, changing one word of `help`, and a toggle that always writes true each turned 1 or 2 named tests red. The new unit tests can fail.
- E2E Chromium in one build: my probe plus the card's nine specs plus `mn-menu-refresh` and `readme-gallery`. Result: 122 passed, 29 skipped, and only the 2 probe tests failed. The card's own specs all pass.
- E2E WebKit: the probe plus `sc-entry` and `sc-setting`. sc-entry and sc-setting pass; the probe shows the same results as in Chromium.
- The worker's withdrawn-build and round-trip logs (`disabled.log` 10:57:26, `roundtrip.log` 10:57:40) are newer than the last edit (10:56:51), so I did not re-run them.
- Pictures looked at: `page-group-focus-2560-light`, `page-group-focus-1240-dark`, `palette-scroll-through-2560-dark`. The row sits under the heading "Page" with "This project" at its right. The focus ring is drawn and the tip carries the approved words. The palette row "Scroll through sections" shows under "View" with no key.
- The explanation matches SETTING-TIPS.md line 67 word for word.

## The writer's probe (12 sections of unequal length; Chromium and WebKit give the same results)
Things that work:
- The Settings tick reaches the open project only.
- The View item's check mark follows a change from Settings, the palette and the menu (preview menu model polled: true/true, then false/true).
- Typing, scrolling, clicking Section 9, adding a section and undo kept every word in its own section. Untouched sections are unchanged, and a reload matches what was stored.
- Split of two with unsaved typing: all three tokens are in Section 4, once each.
- No old text came back after a body outlived the mode being off. Sequence: X typed in Section 9 in the mode, mode off, Y typed in the ordinary writer, mode on. The body shows X and Y; typing Z and pressing Cmd+Z twice removes only Z; after Saved and a reload, X and Y are each there once, stored and shown. The Settings box is ticked after turning the mode on from the menu. Same in Chromium and WebKit.
- A version shown: toggling writes nothing.

Things that fail:
- **Leaving the mode loses the caret.** With the caret at the end of Section 9 (selection 24 of 25), turning the mode off from the menu or from Settings opens the ordinary writer on Section 9 with its selection at 1. Typing after refocusing lands at the start of the section.
- **Entering the mode does not carry the caret.** In the ordinary writer with the caret at the end of Section 9, turning the mode on from the menu focuses Section 9's body with its selection at the start. The next word typed lands at the start of the section (" k2 k3Section 9 body text. k1").
- **Turning the mode off from the View menu or the palette leaves focus on the page body.** The next keystrokes go nowhere: tokens tC3, tD1, tP2 and k2 never reached the text. Page view run from the same menu or palette keeps the editor focused.

## Findings (all must be fixed; files and lines are in SC-18M)
1. `src/actions/defs/scrollThroughSections.ts:3` imports `../../app/sectionScroll`, which imports `../settings/registry` at load. That makes an import cycle (actions registry -> this action -> sectionScroll -> settings registry -> `settings/defs/toolbar.ts` -> `toolbar/registry` while it is still loading). As a result `src/toolbar/order.test.ts` and `src/toolbar/registry.test.ts` no longer load. Ruling (Decision 9): the card's step 3 names `scrollWanted` and `SCROLL_SETTING_ID`, but importing them from `app/sectionScroll` at load is what breaks the two toolbar files. I tried it in my copy: the action defines the id itself and reads the setting through `allSettings()` from `settings/store` (the def's `project.get`). With that, toolbar order, toolbar registry and menuModel pass, 42 of 42 in both configurations. Done: no such cycle; the full `npx vitest run` passes in both configurations, except the accepted `store.test.ts` withdrawn case; add both toolbar test files to the notes' unit run.
2. SD10 and card step 6 ("unticking returns the ordinary writer at the caret (R6)"): leaving the mode opens the ordinary writer at the section's start, not at the caret. `tests/sc-setting.spec.ts:426-430` and `tests/sc-entry.spec.ts:263-266` only check that the ordinary textbox is visible. Done: both specs put the caret mid-section or at the end of a far section and check, after the switch off, that the ordinary writer's selection is at that caret (for example, read `view.dom.editor.state.selection` or type a letter after the editor's own focus). The tests are shown failing first, then pass. The behaviour sits in SC-15's leaving path ("On leaving, the ordinary pane opens on `active` at its caret": `src/app/useSectionScroll.ts`, `src/app/EditorArea.tsx`); the coordinator routes it (`team.py owner` reports both files unowned).
3. The launch message's "the caret kept" (SD10 itself only puts the section at the top on entry; "keeps its selection" is the code comment at `src/app/useSectionScroll.ts:384-385`; if SD10 is read as being about the section only, this goes to the owner): entering the mode from the ordinary writer does not carry its caret into the section's body. The focused body keeps its own old or start selection, so the next typed words land at the start of the section. Done: after turning the mode on from Settings, the palette and the menu, the caret's section has its caret where the ordinary writer had it; a case in `tests/sc-entry.spec.ts` types right after turning the mode on and checks where the letters land.
4. Turning the mode off from the View menu or the palette leaves `document.activeElement` on the page body, so the writer's next keystrokes are lost. Page view from the same menu or palette keeps the editor focused. Done: after a menu or palette switch, either way, the writing editor has focus at the caret; `tests/sc-entry.spec.ts` types without clicking right after each switch and finds the letters at the caret in the right section. (After the Settings row, focus returning to Settings' opener is ordinary and is not a finding.)
5. Minor, does not block alone: `tests/sc-disabled.spec.ts:168` checks only that the fixture file exists, so a fixture left over from an earlier run would pass. Done: the round trip checks that the fixture was written by this gate's withdrawn run (for example its modification time, or a run id written into it).

## For the owner and coordinator
- Visible behaviour nobody has ruled on (does not block): the find bar closes when the mode turns on.
- Findings 2 to 4 sit in SC-15's code paths but first become reachable through SC-18; SC-18 cannot meet its own step 6 until they are fixed.
- HANDTEST.md has no line for "View > Scroll through sections has a check mark, and it follows a change made in Settings". Item 12 there is Tab stops. In the browser the preview menu model followed both ways (CLAIMED), but the real Mac menu remains a hand test.
- Not checked: whether any section was actually parked in my 12-section probes; a shortcut already stored in a withdrawn build; the Mac menu itself, trackpad, IME composition (SC-21 hand tests), and the memory limit (SC-20, with the owner).

## Second look (after w2c-opus-n's repair) -- APPROVE
Read: the repair section of notes/SC-18.md, and the diff of src/app/useSectionScroll.ts and src/App.tsx (one line) in copies/SC-18M.
- **Finding 1 (import loop):** fixed. The action no longer imports app/sectionScroll.
- **Finding 5 (round-trip fixture):** fixed. The fixture carries its run id.
- **Findings 2 to 4 (caret and focus across a switch):** covered by 9 new cases, with fail-first shown on the old code and on doctored copies.
- **The new focus argument of revealSection:** it is the fifth argument, default true. No other caller passes five arguments: useSectionJumps (SC-16), sidebarHandlers, and the structure, arrow and jump reveals inside useSectionScroll (SC-12, SC-13) are unchanged. The `quiet` flag is set on every revealSection call, so it cannot leak into a later reveal.

Own writer probe in copies/review-SC-18b (tests/zz-review2.spec.ts), Chromium and WebKit, with the same results in both:
- A switch on from the menu with the caret far down a tall Section 35, then at once a click on the row for Section 2, typing, and a wheel scroll back to Section 35 with more typing: every letter is where it was typed, once. The delayed hand-on of the caret never took the focus back.
- A selection across three paragraphs, a wheel scroll still running, the switch off, and typing in the same moment: the typed letters replace the selection (27 of 30 paragraphs remain).
- Switch on, type, Cmd+Z: undoes only the new typing; nothing else is lost.
- Beside a PDF, off then on with typing: WebKit kept every letter in 6 of 6 runs.
- Chromium only: a space typed in the very same frame as the switch is dropped, with or without a PDF (6 of 6 runs). Letters typed at 0 ms are kept, and every keystroke is kept with a wait of 16 ms or more (5 runs). No writer can press a key 0 ms after a menu choice, and the Mac app is WebKit, so this is a follow-up, not a block.

Not read: MERGE9's own results. MERGE9-webkit.log was still running, with no summary yet, and there was no Chromium log.
Results CLAIMED: nothing ran in the Mac app.
