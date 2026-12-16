# FX-7 -- An APA citation has no note box, and a note's typing can be undone
Task T828. Started by agent-c321 (steps 5 and 6, two spec cases), handed on by w1b-codex-a (no edits), finished by w1c-opus-b (Opus 5.5, high effort). Ledger rows FX-f, RS-f. State: CLAIMED, not VERIFIED.

## Progress
- Done: every step and check; sent to review. Final run log `node_modules/.cache/personal-word-beta/v7/FX-7-logs/slot-run4.log` (one slot run: (b) on the before build, then the acceptance E2E).
- Paths: `src/research/ResearchPanel.tsx`, `src/app/ResearchAside.tsx`, `src/undo/stack.ts`, `src/undo/stack.test.ts`, `src/App.tsx`, `tests/fx-apa-note-box.spec.ts`, this notes file: uncommitted edits. (`src/undo/stack.ts`, `src/undo/stack.test.ts` and `src/App.tsx` also hold FX-6's approved edits: compare with `notes/approved/FX-6/`.)

## Why the whole card, not the default
agent-c321 did steps 5 and 6 only and left 3, 4 and 7 "paused per the card's default pending the owner". The default applies only when a "Stop and ask if" condition is met, and none was: no spec needs the box in an APA project (step 8's grep: none), the note-text undo remounts no editor (test c checks it), Cmd+Z inside the box keeps its own undo and does not pop the project stack (test e), and no existing `stack.test.ts` case changed its expectation. So steps 3, 4 and 7 are done here as the card says.

## What changed
- `src/research/ResearchPanel.tsx` (agent-c321, kept): `renderFootnote` draws no `Footnote text` box when the note is an APA in-text citation (`apaLinked && markKind(note, data) === "inline"`); Chicago notes and APA notes in other forms keep it. The `pendingFocus` effect: when the note's row is drawn but has no box, it clears `pendingFocus` and moves focus nowhere (it still waits while the row is not drawn yet).
- `src/research/ResearchPanel.tsx` (this seat): `onChange` takes an optional second argument `undo?: { label: string; group: string }`. Two refs count note-box editing sessions: each box's `onFocus` adds one to the counter and stores it for that note. `patchFootnote` for a `text` change calls `onChange(next, { label: "Edit note", group: "note:<note id>:<session>" })`; every other `onChange` call is unchanged.
- `src/app/ResearchAside.tsx`: the `mutate` prop widens to `(change, edit?: undefined, undo?: RestoreOptions) => void`; the `onChange` handler calls `mutate(change, undefined, { label, undo: true, group })` when the second argument is given, and `mutate(change)` as before otherwise.
- `src/undo/stack.ts`: `UndoEntry` and `RestoreOptions` gain `group?: string`; `pushUndo` folds only when `previous.group === entry.group` as well as every earlier condition (FX-6's `discrete` check stays). Both absent counts as equal, so every other caller keeps today's rule.
- `src/App.tsx`: `mutate`'s third-argument type gains `group?: string`, passed into `pushUndo`.
- `src/undo/stack.test.ts`: block "grouped entries (FX-7)", four cases (below); the harness's `change` extra now also takes `group`.
- `tests/fx-apa-note-box.spec.ts`: rewritten from agent-c321's two cases into the card's five, (a) to (e), plus four SHOTS cases.

## Specs found
None. Step 8: no spec under `tests/` types into an APA citation's `Footnote text` box (grep of `Footnote text` against files naming APA: only this card's spec).

## Fail-first
Unit, `npm test -- src/undo/stack.test.ts` with FX-6's `stack.ts` (log `v7/FX-7-logs/unit-failfirst.log`):
```
     × two Edit note pushes for different notes, 100 ms apart, leave two entries 28ms
     × a new focus of the same box (a new session) starts a new entry 1ms
      Tests  2 failed | 28 passed (30)
```
(The other two new cases, same note same session folds and no group folds, pass before and after, as they should.)

E2E, on a build with FX-7 reversed: built from a private copy of the tree (scratchpad) whose `src/research/ResearchPanel.tsx` is HEAD's (agent-c321's two hunks reversed with `patch -R`; it was the only FX-7 change in the tree when the copy was made, before this seat's edits), into `node_modules/.cache/personal-word-beta/v7/FX-7-before-dist`; served in the slot with `PW_OUTDIR` pointed at it. The shared tree was never reversed. Log `v7/FX-7-logs/slot-run.log`, section "=== FX-7 FAIL-FIRST":
```
  ✘  1 tests/fx-apa-note-box.spec.ts:74:1 › FX-7 (a): APA in-text citations have no Footnote text box in Used in (9.6s)
  ✘  3 tests/fx-apa-note-box.spec.ts:108:1 › FX-7 (c): Chicago, Cmd+Z in the text takes back what was typed in a note box, and remounts no editor (10.7s)
  ✘  4 tests/fx-apa-note-box.spec.ts:129:1 › FX-7 (d): two notes typed in within a second are two steps, undone and redone one note at a time (10.3s)
  ✓  5 tests/fx-apa-note-box.spec.ts:160:1 › FX-7 (e): Cmd+Z inside a note box is the box's own undo; the project's Undo is not taken and the box keeps focus (6.1s)
  (a) Expected: 0  Received: 1   (the Footnote text box under the APA citation)
  (c) Expected: "Note words."  Received: "Note words. extra"
  (d) undo 1: N2  Expected: ""  Received: " two"
```
(a), (c) and (d) fail as the card expects; (e) passes before and after (the box's own undo was never broken: it is the guard that the fix does not take it away). (b) failed in that run at a setup step of the test (the Research group's title does not close the panel), not at the behaviour; the case now closes the panel with its "Close research" button and was run again on both builds (below).

(b) again, on the before build, with the panel closed by its button (log `v7/FX-7-logs/slot-run2.log`, "=== FX-7 (b) on the before build"):
```
  ✘  1 tests/fx-apa-note-box.spec.ts:81:1 › FX-7 (b): after a click on an APA citation, Cmd+Right, Return and typing go into the text, not a note (9.0s)
    Expected: "First words typed."
    Received: "Evidence here ."
```
So NATIVE step 15 (c) **is reproduced in Chromium** on the untouched tree: after the click on the citation the typing did not reach the text (no new paragraph; the click had opened the Research panel and moved the focus into the citation's note box). R3 section 9's suspect 1 holds.

## Differences from the card (Decision 9)
- Test (b): the card says "Research panel closed"; the case closes it with the panel's "Close research" button (the sidebar's Research heading does not close it). After the click on the citation, Cmd+Right stops just after the citation, before the sentence's full stop (Chromium), so Return carries the full stop into the new paragraph: the new paragraph reads "First words typed.." The case checks that the words open a new (second) paragraph, that the first paragraph does not hold them, the citation is still `.cite-inline`, and the saved note text is "". It does not ask the new paragraph to be exactly "First words typed.".
- Test (e): "the project's Undo entry count is unchanged" is checked as the card's own brackets say (the toolbar's Undo stays enabled, N2's text unchanged), plus a bubble-phase `keydown` listener that records whether the app's key handler took the press (`defaultPrevented`): it did not. What the browser's text undo takes back is checked as "some or all of ' abc', and nothing else" (the value is a shorter start of " abc").
- SHOTS: four cases (APA and Chicago, Plain and Color) added to the spec; they run every time (no switch), so they are not skips.

## Checks (Decision 18; commands printed by `plancheck.py --checks FX-7`)
1. TSC `npx tsc -b`: exit 0, no output.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1) / Tests 3 passed (3)`.
3. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 3 passed (3) / Tests 33 passed (33)`.
4. RATCHET `npm test -- src/fileSize.test.ts`: `Test Files 1 passed (1) / Tests 2 passed (2)`; `src/App.tsx` 2,296 lines (budget 2,394).
5. UNIT `npm test -- src/research src/undo` (log `v7/FX-7-logs/unit.log`):
```
 Test Files  1 failed | 83 passed (84)
      Tests  1 failed | 1136 passed | 3 expected fail (1140)
     × compares against 300 pages in a few seconds at most 9531ms   (src/research/pdf/quoteMatch.test.ts)
```
   The one failure is the known speed test (brief: re-run alone when the Mac is loaded; load average 226 to 336 then). Alone: `npm test -- src/research/pdf/quoteMatch.test.ts`: `Test Files 1 passed (1) / Tests 21 passed (21)`. `npm test -- src/undo` alone: `Test Files 2 passed (2) / Tests 44 passed (44)` (40 after FX-6, plus the four FX-7 cases: "grouped entries (FX-7) > two Edit note pushes for different notes, 100 ms apart, leave two entries"; "... > two pushes in the same note's same session fold into one"; "... > a new focus of the same box (a new session) starts a new entry"; "... > two pushes with no group still fold (today's rule)"). No existing case changed its expectation.
6. Tests type-check (brief) on `tests/fx-apa-note-box.spec.ts`: exit 0, no error.

(b) on the before build with the final spec (run 4, "=== FX-7 (b) on the before build"): `✘ FX-7 (b) ... (8.3s)`, `Expected: true / Received: false` (no paragraph starting "First words typed." ever appears).

## Acceptance (E2E, run 4, log `v7/FX-7-logs/slot-run4.log`, output `v7/FX-7-acc4`)
```
  ✓  23 tests/fx-apa-note-box.spec.ts:74:1 › FX-7 (a): APA in-text citations have no Footnote text box in Used in (2.9s)
  ✓  24 tests/fx-apa-note-box.spec.ts:81:1 › FX-7 (b): after a click on an APA citation, Cmd+Right, Return and typing go into the text, not a note (3.7s)
  ✓  27 tests/fx-apa-note-box.spec.ts:112:1 › FX-7 (c): Chicago, Cmd+Z in the text takes back what was typed in a note box, and remounts no editor (3.5s)
  ✓  30 tests/fx-apa-note-box.spec.ts:133:1 › FX-7 (d): two notes typed in within a second are two steps, undone and redone one note at a time (3.4s)
  ✓  33 tests/fx-apa-note-box.spec.ts:164:1 › FX-7 (e): Cmd+Z inside a note box is the box's own undo; the project's Undo is not taken and the box keeps focus (4.1s)
  ✓  36/39/42/45 FX-7 SHOTS (APA and Chicago, Plain and Color)
  ✘  22 tests/fragments-panel.spec.ts:160:1 › a long project title wraps in fragment details without moving the list (1.5m)
  ✘  58 tests/fragments-panel.spec.ts:218:1 › inline edits in the panel are saved to the fragment (needs App wiring) (1.5m)
  ✘  61 tests/fragments-panel.spec.ts:308:1 › FX-6 (b): two extractions within a second are two steps, undone and redone one at a time (6.4s)
  3 failed
  4 skipped
  58 passed (3.9m)
```
- research, ap-research-panel, ap-citation-card, w9-used-in, footnotes: every case passed. The 4 skipped are fragments-panel's FP39 screenshot cases, as in BASELINE (fragments-panel 7 / 0 / 4).
- The three failures are all in `tests/fragments-panel.spec.ts`, which FX-7 does not touch; none of them involves a note box or the undo `group`:
  - line 160 is a case HS-2 (T844) added and left unfinished when T844 was released; it waits 90 s for `.research-panel`.
  - line 218 (in BASELINE, passing) waits 90 s for a fragment button named exactly "Original fragment words.": HS-2's unfinished change to how fragment titles read is in the tree.
  - FX-6 (b) (my approved FX-6 case) failed in both FX-7 acceptance runs at its setup: the triple click on "One." selects "One.\n" (into the next paragraph). It passed when FX-6 was approved; since then the tree has gained FX-16's `ParagraphDirection` extension (`dir="auto"` on paragraphs, `src/editor/extensions.ts`), a possible cause, not checked. Its fix (select the paragraph through the editor instead of a triple click) is in a file FX-7 does not hold; reported to the coordinator.
- fx-undo-keys (FX-5, run 1): 2 passed.

## Pictures (SHOTS; `node_modules/.cache/personal-word-beta/v7/FX-7/fx-apa-note-box-FX-7-SHOTS-*/fx7-<style>-<palette>-<width>-<scheme>.png`; 2560 x 1415, 1240 x 840, 862 x 682, 850 x 600, light and dark)
For each: window at that size, a new project with one source cited once (APA or Chicago), Research panel open on that source, "Used in" open. Question: "Is there any box to type a note into under an in-text citation?"
- APA, Plain, 2560 light (looked at): no. "Used in" shows "Footnote / in Opening Go to / Page [field] / Narrative (Author (year)) / Unlink source": no text box.
- Chicago, Color, 862 dark (looked at): yes, as it should: the Footnote text box sits under "in Opening Go to", then Page, Note form, Preview.

## Mac-only check
- Hand-test line 6 and NATIVE step 15 (c): in the built app, an APA project; click an in-text citation, press Cmd+Right, Return, type: the words go into a new paragraph of the text, not into a note. (Reproduced and fixed in Chromium, (b) above; WebKit not run.)
- In the built app, a Chicago project: type in a note's box, click into the text, Cmd+Z: the note's words are taken back; type in two notes quickly: two Cmd+Z presses take them back one note at a time.

## Document lines
- User guide (Research, notes): "An APA in-text citation has no note box; its page and the narrative switch stay. Typing in a Chicago note's box can be undone from the text with Cmd+Z, one note and one visit to the box at a time; Cmd+Z inside the box undoes its own typing."
