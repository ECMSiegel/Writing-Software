# TB-3 -- Escape from Align inside More keeps the keys out of the text (investigate)
Worker: w1d-opus-e, 2026-12-15. CLAIMED, not VERIFIED.

## Progress
- 10:55 EST: claimed. Wrote `tests/tb-more-escape.spec.ts` (step 1) at 862 x 682 and 850 x 600: text typed first, More opened with the mouse, Tab to Align, Return, Escape (focus on Align, More open, Align row and More's first row inside More), Up (focus on the row above Align, text and selection unchanged), Return (that row runs, nothing typed), then Align again, End to its last choice, Escape back to the Align row. Read from the code first: More has no arrow-key handling between its rows anywhere (only `align.tsx`'s own menu handles Up/Down; the comment in `align.tsx` line 68 says "inside More the arrows move between More rows", but no code does that), so the Up step is expected to fail for that reason. Reproduce run (Chromium, WebKit with Option+Tab) queued: `v7/TB-3-logs/run1.log`.
- 11:00 EST: reproduce run (`v7/TB-3-logs/run1.log`; Chromium `v7/TB-3-repro`, WebKit `v7/TB-3-repro-wk`, the log prints `browser: webkit`). Both sizes fail in both browsers at the Up step, differently:
  - **Chromium:** Escape returns focus to the Align row and More stays open (passes); Up does nothing (`after Up focus is on "Align"`): there are no arrow keys between More's rows, so the card's "Up: focus on the row above Align" ("Text colour and highlight" at 862 x 682 and 850 x 600) fails. The text is untouched.
  - **WebKit: the L046 fault, reproduced.** Escape returns focus to the Align row (passes); then Up moves focus into the text (`after Up focus is on "Writing editor"`), so the next Return would type into the document, as L046's second try saw.
- Probe (TEMP case, since removed; `v7/TB-3-logs/probe1.log` both browsers, `probe2.log` WebKit with an unminified build), focus log in WebKit:
```
376 keydown Escape on dropdown-option row gap-3 is-current
376 focus() on Align from close@...index-CsxAb1Q7.js:36205:26 | onEscape@...:36212:12
378 focusin Align
after Escape+500: Align
886 keydown ArrowUp on Align
891 focusin Writing editor
end: Writing editor
```
  No script calls `focus()` on the editor (every `HTMLElement.prototype.focus` call is logged, and there is none after the Up), there is no pointer event and no scroll. Chromium, same keys: `868 keydown ArrowUp on Align` / `end: Align`.
- **Cause (inferred from the log, not one of the card's three suspects):** WebKit's own default action for Up on a focused button. On the Mac, WebKit keeps the document's selection in the editor when a button takes focus; an arrow key runs WebKit's "move up" editing command on that selection, which focuses the editable element holding it (the editor). Nothing in More stops the key (More has no arrow handling of its own; `align.tsx` handles arrows only inside its own open menu). Not suspect 1 (`button.current` is right: Escape focuses Align), not 2 (no timer refocus, no `focus()` call), not 3 (Escape is handled once, by `align.tsx`'s close).
- Stopped and asked (card: "Stop and ask if the cause is not one of the suspects").
- 11:25 EST: **Ruling (coordinator, #4947, on Q068): option A.** More gets Up/Down/Home/End between its own rows (only when the key comes from a More row; nested menus such as Align keep their own keys), with preventDefault. Adjust TB-2's spec for Down-from-a-mouse-open. Check the reviewer's TB-1 note: End inside Align-in-More must not jump to More's last row. Add a WebKit run of the TB-3 spec. Unblocked.
- Made: `src/editor/ToolbarControls.tsx`, `moveInMore` in PanelButton's More popover `onKeyDown`: Up/Down/Home/End (no modifier) from a More row move focus to the row above/below/first/last and `preventDefault`; a key from inside an unfolded menu or panel (its rows sit in their own `.popover`) is left alone. One addition beyond "from a More row": a key from **More's own frame** (where a mouse open puts focus) is also taken: Down goes to the first row, Up to the last. That is what TB-2's Down-from-a-mouse-open needs (the ruling asks for its spec to be adjusted); without it Down stays a browser scroll that cuts the top row. align.tsx unchanged (its own menu already stops its arrow keys from reaching More, so End inside Align stays in Align; the spec now asserts the last choice and the Align row inside More after End). The comment in align.tsx line 68 ("inside More the arrows move between More rows") is now true.
- TSC: `npx tsc -b` reports two errors in files other agents are changing (`src/settings/settingTips.test.ts` `PALETTE_HELP`, `src/components/tipPlacement.test.ts` `tipAnchor`); none in my files. Spec TSC on both specs: exit 0. BUDGET/RATCHET/GUARDS: ` Test Files  5 passed (5)` / `      Tests  38 passed (38)`. Slot run queued: `v7/TB-3-logs/run2.log` (fail-first both browsers, then both cards' E2E, then WebKit).

## Result
### Fail-first (`v7/TB-3-logs/run2.log`, "=== FAIL-FIRST TB-3"; ToolbarControls.tsx as before TB-3, one build, then put back)
```
  ✘  1 tests/tb-more-escape.spec.ts:48:3 › 862 x 682: after Escape from Align in More, Up and Return act in More and nothing reaches the text (7.2s)
  ✘  2 tests/tb-more-escape.spec.ts:48:3 › 850 x 600: after Escape from Align in More, Up and Return act in More and nothing reaches the text (7.2s)
    Error: Up moves to "Text colour and highlight"
  2 failed
browser: webkit
  ✘  2 tests/tb-more-escape.spec.ts:48:3 › 862 x 682: after Escape from Align in More, Up and Return act in More and nothing reaches the text (8.5s)
  ✘  3 tests/tb-more-escape.spec.ts:48:3 › 850 x 600: after Escape from Align in More, Up and Return act in More and nothing reaches the text (7.5s)
  2 failed
  1 passed (19.4s)
restored: cmp identical (ToolbarControls.tsx)
```
(WebKit before: focus went to "Writing editor" after Up, run1/probe logs above.)

### Checks (pasted)
1. TSC `npx tsc -b`: two errors, both in other agents' files being changed (`src/settings/settingTips.test.ts(5,10): error TS2305: Module '"./GeneralSettings"' has no exported member 'PALETTE_HELP'.`, `src/components/tipPlacement.test.ts(2,55): error TS2305: Module '"./tipPlacement"' has no exported member 'tipAnchor'.`); none in TB-2/TB-3 files. Spec TSC on `tests/tb-more-escape.spec.ts tests/tb-more-height.spec.ts`: exit 0.
2. E2E (`run2.log`, "=== E2E (current)", output `v7/TB-3`), this card's list plus TB-2's and tb-more-panels: `  33 passed (51.5s)`. By file: tb-more-escape 2, tb-more-height 4, my-toolbar-more 8 (BASELINE 8), hs10-repairs 3 (BASELINE 3), popover-bounds 8 (BASELINE 8), tb-more-panels 8; none skipped. New case titles: "862 x 682: after Escape from Align in More, Up and Return act in More and nothing reaches the text" and the same at "850 x 600".
```
TB-3 862x682: the More row above Align is "Text colour and highlight"
TB-3 862x682: after Up focus is on "Text colour and highlight"
TB-3 850x600: the More row above Align is "Text colour and highlight"
TB-3 850x600: after Up focus is on "Text colour and highlight"
```
3. WEBKIT (`run2.log`, "=== WEBKIT (current)", output `v7/TB-3-wk`): `browser: webkit` / `  7 passed (21.9s)` (browser identity, tb-more-escape 2, tb-more-height 4). The WebKit-only fault (Up moved focus into the text) no longer happens: after Up focus is on "Text colour and highlight" there too.
4. Reach: after Escape the next Up and Return act inside More ("Text colour and highlight" opens its panel; the text and selection are unchanged at every step); End inside Align-in-More focuses Justify, with Justify and the Align row inside More (the reviewer's TB-1 note: not reproduced now).

### Mac-only check
In the Mac app (WebKit) at about 862 x 682: open More, Tab (or Option+Tab) to Align, Return, Escape, then Up and Return: the Text colour panel opens and nothing is typed into the document. Also Up/Down move between More's rows.
