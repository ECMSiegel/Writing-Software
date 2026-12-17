# SC-21b (T1042) -- Trial follow-up: the jump traced, memory with long histories, the SC-22 gap
Agent `w2-opus-a` (Opus 5.5). From w2-rev-a's review of T1007. CLAIMED only, never VERIFIED: Chromium preview (and Playwright WebKit where named), not the Mac app. Logs: `node_modules/.cache/personal-word-beta/v7/SC-21b-logs/`.

## Progress
- Joined as `w2-opus-a`, claimed and started T1042. Registered paths only: this file, `src/editor/sectionTrial.tsx`, `tests/helpers/scTrial.ts`, `tests/sc-trial-load.spec.ts`, `tests/sc-trial-bodies.spec.ts`. The approved SC-21 copy of `sectionTrial.tsx` is kept at the session scratchpad (`sectionTrial.sc21-approved.tsx`) for comparison.
- (1) The jump: added a scroll log and a switch per suspect to the harness; three runs, one suspect off at a time (`jump-diag.log`); cause found (harness); fixed in the harness; the place really tested (load 3, now with a jump and 200 steps up).
- (2) Parked memory with long histories: new test in `tests/sc-trial-load.spec.ts` (heap only).
- (3) TrailingNode: new case (j) in `tests/sc-trial-bodies.spec.ts`, nine last-block types, both layouts. The reviewer's claim is half right; see below.
- Unrelated: `npx tsc -b` reports `src/library/Outline.tsx(153,9): error TS6133: 'roving' is declared but its value is never read` -- another agent's file (src/library is being edited by others), not touched here.

## (1) The view leaving Section 150 after a jump -- cause: the harness
Method: `SectionTrialInput.anchorMode` (registered harness only). `"sc21"` = SC-21's code (a new anchor taken on every scroll event); default = the fix below; `"no-live"` = the fix plus no correction in the live-set layout effect. Every scroll event and correction is logged in order (`__scTrial.scrollLog`). One jump from the top of 200 x 1,500-word sections to Section 150, Page view, cap 24, Chromium; reader read 1.5 s later.

| Run | Where the reader ended | Mounts | Log |
|---|---|---|---|
| SC-21's code (first run, `jump-diag.log`, before the switch was renamed) | Section 17, 4,256 px into it | 186 | below |
| SC-21's code again (`anchorMode: "sc21"`, `load3-jump-r2.log`) | Section 64, 2,752 px in | 159 | same pattern |
| Only suspect 1 off (no new anchor on the correction's own scroll event) | **Section 150, 0 px** (both runs) | 91 | anchor stays s150 throughout |
| Only suspect 2 off (no correction in the live-set layout effect, suspect 1 on) | Section 148, 2,752 px in | 54 | `scroll:350984:own:s149:-1336` -- the same re-pick fault, smaller |
| Both off (`"no-live"`) | **Section 150, 0 px** | 49 | |

What the log shows (SC-21's code): `scroll:296688:user:s150:0` (the jump), `correct:live:s150:0:296688->284720` (the live set changed; the new bodies above had drawn shorter than the one-sheet estimate, so Section 150 rose and the correction brought it back -- right), then `scroll:284720:own:s139:-352`: the scroll event *caused by that correction* arrives one frame later, after the bodies above have paginated and grown, and before the resize correction for that growth runs (scroll events run before ResizeObserver callbacks in a frame). The harness takes a new anchor there: Section 139, a section that is itself still growing. From then on it keeps the wrong section still: `correct:live:s139:-352:284720->262960`, `scroll:262960:own:s119:-992`, ... `s100`, `s82`, `s64`, `s46`, `s28`, `s17`, `s6`: each hop moves about 20 sections up, the size of the growth it failed to keep below the reader. That is the reviewer's "one hop of about the summed growth, in the wrong direction".

So: **harness**, not SC-2's method. `src/editor/scrollAnchor.ts` (pure `pickAnchor` and `anchorCorrection`) is right and unchanged; SC-2's own harness takes the anchor just before the swap, not on every scroll event (SC-2 notes, line 50). SC-21's harness diverged from that.
Fix (harness only, `sectionTrial.tsx`): a scroll event whose `scrollTop` equals the value the harness's own correction just wrote keeps the current anchor (its offset is still the one the correction restored); a scroll event from the reader takes a new one. Suspect 2 is not a cause of the loss, but it doubles the churn after a jump (91 mounts against 49): the live-set correction runs before the new bodies have paginated and moves the view by their unpaginated heights, the resize correction moves it back, and each swing changes the live set again.
For SC-8 (its step 4 already says "in that frame", once): take the anchor from the reader's scroll only, never from a scroll the correction itself caused, and correct after the slots have their drawn heights (the ResizeObserver frame), not in the live-set commit. Fail-first: `anchorMode: "sc21"` (SC-21's code) loses the place in both runs; the fixed default keeps it.

### Keeping the place, really tested (load 3: 200 steps down, a jump to Section 150, 200 steps up)
200 x 1,500 words, Page view, cap 24, Chromium, 1,000-px wheel steps, each settled (3 still frames). Drift = how far the reader's section moved on screen beyond the 1,000 px asked (steps at the ends left out). **Timing figures are provisional: the Mac was loaded** (other agents' runs): before `load3-fixed-r3.log` load averages 10.89 11.90 9.19, `CPU_Speed_Limit = 87`; before `load3-no-live-r3.log` 6.50 10.18 8.90, `CPU_Speed_Limit = 90`; after 7.03 9.39 8.73. Place and drift figures do not depend on load.

| Phase | Fixed harness (default) | Fixed + no live-set correction (`SC_ANCHOR_MODE=no-live`) | Pass number |
|---|---|---|---|
| Down, 200 steps: largest drift | 0 px (199 steps, 0 over 2 px) | 0 px | 2 px (SC-8) |
| Down: mounts, request to ready (median / p95 / max) | 19: 12.3 / 16.3 / 16.3 ms | 19: 11.0 / 16.5 / 16.5 ms | 33 ms |
| Down: dropped frames | 4 of 1,020 | 7 of 1,024 | -- |
| Jump to Section 150: where the reader landed 1.5 s later | **Section 150, 0 px** | **Section 150, 0 px** | the jump's target |
| Jump: mounts (24 is the window) | 67; first ready 35 ms after the jump, last 282 ms (median 186.8) | 29; first 38 ms, last 197 ms (median 114) | (a jump is a re-open: SC-3's open figure 519 ms) |
| Jump: dropped frames, long tasks | 78 of 100, 8 long tasks (max 289 ms) | 27 of 99, 3 (max 155 ms) | -- |
| Up, 200 steps from Section 150 (to Section 119): largest drift | **0 px** (200 steps, 0 over 2 px) | **0 px** | 2 px |
| Up: mounts, request to ready | 77: 14.0 / 20.7 / 21.8 ms | 31: 11.3 / 16.2 / 16.9 ms | 33 ms |
| Up: request to the frame after pagination | 22.0 / 30.1 / 34.9 ms | 22.3 / 25.8 / 27.3 ms | -- |
| Up: dropped frames, long tasks | 0 of 1,113, none | 8 of 1,132, none | -- |
| Live sections at every down step | 24 | 24 | 24 |

Reading it: with the fix, the place holds exactly going down, after the jump, and going up over sections never seen (one-sheet estimates growing to about four sheets as they mount above the reader). The live-set correction before drawing causes the extra mounts: going up, 77 mounts for the 31 sections crossed (each mounted about 2.5 times) against 31 without it; after the jump, 67 against 29. Each swing moves the view by the unpaginated height, changes the live set, and is undone a frame later. Recommendation for SC-8: correct only once the slots have their drawn heights. An earlier run of the fixed harness (`load3-jump-r2.log`, load 8.27, CPU limit 97) gave the same places and 0 px drifts, with up-phase mounts at 13.4 / 24.7 / 49.3 ms.

## (2) Parked memory with long histories (heap only)
Test: `SC-21b parked memory with long histories (heap only)` in `tests/sc-trial-load.spec.ts`. 1,500-word sections, 24 held far away. For each history profile, 10 sections that were never opened are mounted, given their history, and parked. The figure is the heap difference after GC, divided by 10. It covers each parked section's editor, document and history. Chromium, two runs (`parked-long-r1.log`; `load3-*-r3.log` twice more). Every figure matched to 0.01 MB, except 1,000 steps (0.30 / 0.29) and the paste (0.22 / 0.23).

| History before parking | Per parked section | History alone (minus "none") | Undo steps held |
|---|---|---|---|
| none (editor and document only) | 0.14 MB | -- | 0 |
| 20 typed steps (SC-21's case) | 0.18 MB | 0.04 MB | 20 |
| 200 typed steps, each separately undoable | 0.19 MB | 0.05 MB | 116 |
| 1,000 typed steps, each separately undoable | 0.29-0.30 MB | 0.15-0.16 MB | 118 |
| one paste of 5,000 words (one step) | 0.22-0.23 MB | 0.08-0.09 MB (the document grew by 5,000 words too) | 1 |
| 100 pastes of 50 words, separately undoable | 0.21 MB | 0.07 MB | 100 |

- The editor keeps at most about 100 undo steps per section. StarterKit's UndoRedo has `depth: 100`, which `src/editor/extensions.ts` does not change, and prosemirror-history lets 20 more build up before trimming. That is why 200 and 1,000 steps both show about 116-118 steps. History therefore cannot grow without limit. Its cost depends on how much text the last 100 or so steps carry.
- The jump from 200 to 1,000 steps (0.05 to 0.15 MB) with the same number of steps held is measured but not explained. The steps that were trimmed may leave position maps behind (inferred, not traced).
- A realistic allowance: **0.35 MB per parked section**. That covers the largest figure measured here (0.30 MB at 1,000 steps) with room to spare, and comes to about 70 MB for a project whose 200 sections have all been visited and edited. SC-1's headless figure (0.32-0.36 MB) agrees. Only an unusual history goes past it: about 100 separately undoable large pastes in a single section. One 5,000-word paste cost 0.09 MB, so 100 such pastes would be about 9 MB for that one section (inferred). A cap on bytes rather than on sections would cover that case (option B below).
- Not measured: WebKit's heap (Playwright WebKit has no CDP heap call), and the Mac app.

## (3) TrailingNode: what really happens (case (j), 9 last-block types, Page and continuous, Chromium and Playwright WebKit)
New case `SC-21b (j)` in `tests/sc-trial-bodies.spec.ts` (`j-r1.log`, then `j-r2.log`: 2 passed). It covers nine section types, each made of a first paragraph followed by a last block: paragraph (the control), table (a whole one, with no hole), image, bullet list, ordered list, heading, quote, code block and horizontal rule. Steps: open all nine; send them away with nothing typed and bring them back; type two separately undoable steps into each; send them away and bring them back again.

| Last block | After opening | First update logged | Edits reported before typing | Undo steps before typing | Untouched, away and back | Typed, away and back | Undo steps after typing 2 |
|---|---|---|---|---|---|---|---|
| paragraph | unchanged | none | 0 | 0 | kept | kept | 2 |
| table, image, bullet list, ordered list, heading, quote, code block, horizontal rule (all eight the same) | `<block>` + **an empty paragraph** | `root=0:appended=1` | 0 | **1** | **refused** (editor remade) | **kept** | **3** |

What is confirmed, and where the reviewer's claim goes too far:
- Confirmed: StarterKit's TrailingNode adds an empty paragraph to the end of any section whose last block is not a paragraph. It does this on the section's first transaction, even a selection-only one: here, the body's own meta-only dispatch. This happens in both layouts and for all eight types. The body is never told about it: `onUpdate` checks only the root transaction's `docChanged` (`src/editor/useSectionEditor.ts` line 214), and the root transaction changed nothing.
- Confirmed: a section that is opened and left **without an edit** has its parked editor refused by the keeper on return, because its saved content lacks the paragraph, and the editor is remade. In SC-21's case (f) a table repair by the safety net was appended in the same batch as this paragraph.
- **Not confirmed: "loses its parked history".** Once the writer types, `onEdit` sends the editor's whole document (`getJSON`), and that includes the paragraph. The saved content then matches, and the parked editor and its history are kept (`typedReturn=kept` for all eight types). So no typed history is lost. What an untouched section loses on return is only its editor: a remount from JSON instead of a resume, and the empty paragraph's own undo step.
- **New: the empty paragraph is an undo step of its own** (`undoDepth` 1 before any typing, and 3 after 2 typed steps). TrailingNode's transaction does not set `addToHistory: false`. A writer who undoes past their own typing gets one more Undo that removes an empty line they never typed. I infer that today's app does the same, since the plugin and the root-only check are the same there. It was not measured in the app.
- Comment anchors: the paragraph is added at the very end of the document, so it moves no position before it. Mapping a later edit without it does not move a comment. The table repair is different: it changes cells in the middle of the document, and that is the part SC-22 must map.
- Scope beyond TrailingNode: on a section's first transaction, three things can change the document without the writer doing anything. The first is TrailingNode's paragraph. The second is prosemirror-tables' `fixTables` appendTransaction (from `tableEditing()`). The third is the `tables.ts` safety net (`appendTransaction`), and in SC-21 (f) it repaired the hole before the editor's own `create` event. So `tables.ts`'s `onCreate` repair (the only thing SC-22 tags) found nothing left to do in the retained route. Tagging `onCreate` alone misses all three. Searching only `src/editor/` for `view.dispatch` misses the first two, because both live in node_modules.

### Replacement text for the SC-22 card in PLAN-SC.md (for the coordinator to apply; PLAN-SC.md and CHECKS.md not edited here)

```
#### SC-22 -- Changes the editor makes on its own when a section loads stay local until the first real edit -- Opus (high effort) -- Wave 2 -- After SC-6 -- Chain: Writer -- Early: no
- Ledger rows: none: review B1 (SD8; master Decision 17); SC-21b (TrailingNode, appended repairs)
- Files: `src/editor/tables.ts`, `src/editor/useSectionEditor.ts`, `src/editor/SectionBody.tsx`, `src/editor/WriterShell.tsx`, create `src/editor/mountRepair.ts`, create `src/editor/mountRepair.test.ts`; read only: `src/editor/extensions.ts` (StarterKit, `tableExtensions()`), `src/editor/tables.test.ts` ("a table loaded with a hole"), `src/editor/commentAnchors.ts` (`withCommentRevisions`), `src/app/writerBridge.ts`, `node_modules/@tiptap/extensions/dist/trailing-node/index.js`, `docs/agent-work/2026-12-13-0.7.0/notes/SC-21.md` (case f), `docs/agent-work/2026-12-13-0.7.0/notes/SC-21b.md` (case j).
- Interfaces: provides `MOUNT_REPAIR`, `isMountRepair`, `normalizeOnMount(state): Transaction | null`, `composeHeld` (Interfaces), `useSectionEditor`'s `holdMountRepair` input and `hasHeldRepair()` result, and `SectionBodyProps.holdMountRepair`. The shell sets it only when `scroll` is set; absent, everything is exactly as today (the table repair goes to `onEdit` on mount, TrailingNode's paragraph arrives with the first transaction and is saved with the first edit). SC-7 proves it in the app, SC-8 through eviction, SC-9 never parks a body with a held repair, SC-19 gates it.
- Steps:
  1. Tests first in `mountRepair.test.ts` (headless as `tables.test.ts` lines 21-26 and 416-422, with the app's full extension list from `extensions.ts`, StarterKit included). (a) For each last block -- table, image, bullet list, ordered list, heading, quote, code block, horizontal rule -- and for the loaded-hole table: `normalizeOnMount(state)` returns one transaction tagged `MOUNT_REPAIR` and `addToHistory: false` whose document ends in a paragraph and whose tables are rectangular; applying it and then any transaction (a selection-only one, a typed letter) appends nothing (`appendedTransactions` empty, every appendTransaction plugin idle); a section ending in a paragraph with whole tables returns null. (b) Undo depth after normalising and typing two separate steps is exactly 2 (today it is 3: the trailing paragraph is an undo step). (c) `composeHeld(repair, edit)`: `before` is `eq` to the loaded document, `doc` is `eq` to the edit's, `docChanged` is true, a position after the table maps as repair then edit, `time` is the edit's. (d) `withCommentRevisions(previous, next, { entryId, transaction: composeHeld(repair, edit) })` keeps a comment in a paragraph after the table attached and moved by the edit; with the edit's own transaction it is detached (today's fault). (e) Undo after the edit removes only the edit and leaves the repaired table and the trailing paragraph. (f) A first edit that itself makes an appended document change (remove the trailing paragraph with Backspace; paste a holed table): the batch handed on includes the appended steps; assert both mapping endpoints, the final JSON, comment positions and Undo; dropping the appended transactions from the batch must fail. Run: fails at import.
  2. `mountRepair.ts`: `normalizeOnMount(state)` builds one transaction from the loaded document: the table repair (`repairTables` from `tables.ts`, exported if it is not) and then, if the last block is not a paragraph, one empty paragraph at the end; tagged `.setMeta(MOUNT_REPAIR, true).setMeta("addToHistory", false)`. `composeHeld` builds one mapping transaction from the saved document in its own schema, replaying all applied steps in order from both batches (root plus every `appendedTransactions` item), checking each before/doc boundary and final equality to the editor JSON, keeping the real edit root's time; reject a discontinuity before publication; never redispatch replayed steps into editor history.
  3. `tables.ts`, `onCreate` only: when the editor was made with `holdMountRepair`, do nothing (the hook has already normalised); otherwise exactly as today. The safety net and every command stay as they are.
  4. `useSectionEditor`, with `holdMountRepair` only: dispatch `normalizeOnMount(editor.state)` once, right after the editor is made and before any other transaction (before the body's first dispatch, before `create`); hold it locally, keeping `initialContentRef` and the analysis revision unchanged. `onUpdate` takes `{ transaction, appendedTransactions }` and treats the batch as a document change when any of them changed the document (not the root alone). On the first batch that changed the document and is not `MOUNT_REPAIR`, send one combined mapping and the final JSON to `onEdit`, then clear on successful delivery. Ignore selection-only activity. Expose `hasHeldRepair()`; discard an unedited repair on eviction; ordinary updates unchanged. Without `holdMountRepair`: no normalising, the root-only check as today.
  5. `SectionBody` passes `holdMountRepair` through to `useSectionEditor`; `WriterShell` sets it true on every body only when `scroll` is set.
  6. List in the notes every change the editor can make without a person's act, from the extension list (`extensions.ts`, StarterKit's own options included) and node_modules, not only `src/editor/`: every `appendTransaction` (TrailingNode, prosemirror-tables `fixTables`, the `tables.ts` safety net, any other), every `onCreate`/`onUpdate` dispatch, and `view.dispatch` / `setMeta(` in `src/editor/`. Each is either folded into `normalizeOnMount` or shown idle after it by step 1 (a).
- Acceptance check: TSC; UNIT(src/editor/mountRepair.test.ts src/editor/tables.test.ts src/editor/commentAnchors.test.ts src/editor/undoSteps.test.ts) all pass; E2E{VITE_SC_TRIAL=1}(tests/sc-trial-bodies.spec.ts) with case (j) changed to expect, for the eight non-paragraph types, untouched return kept and undo depth 2 after two typed steps, once the trial uses `normalizeOnMount` (the trial harness is test-only; its owner applies the change); E2E(tests/sc-off.spec.ts tests/w0-writer-shape.spec.ts tests/rp-tables.spec.ts tests/tables-context.spec.ts tests/w0-editor-area.spec.ts) all pass (outside the mode nothing changes); RATCHET; GUARDS.
- Fail-first: step 1's (a), (b) and (d) fail on the untouched tree (no normaliser; the trailing paragraph is an undo step; the edit's own transaction detaches the comment); SC-21b case (j) recorded today's behaviour (untouched return refused, undo depth 3).
- Stop and ask if: `composeHeld`'s result is not treated as exact by `withCommentRevisions`; another change made without a person's act is found that `normalizeOnMount` cannot fold in or show idle; holding the repair changes anything outside the mode; removing the trailing paragraph's undo step in the mode is judged a visible change (it is in the owner questions).
- Default if unanswered: none -- must ask.
```


## What changed (registered files only)
- `src/editor/sectionTrial.tsx` (diagnostic harness only; ordinary builds do not include it):
  - **The fix:** a scroll event caused by the harness's own correction keeps the anchor.
  - `SectionTrialInput.anchorMode` (`"sc21"` reproduces the fault; `"no-live"` also drops the correction in the live-set commit).
  - `__scTrial.scrollLog`, which lists every scroll event and correction.
  - `__scTrial.pasteInto(id, words)` and `__scTrial.undoDepth(id)`, which uses `undoDepth` from `@tiptap/pm/history`.
- `tests/helpers/scTrial.ts`: `TrialInput.anchorMode`.
- `tests/sc-trial-load.spec.ts`:
  - load 3 is split into three phases: down, a jump to Section 150, and up. It reports frames, mounts and long tasks for each phase, and `SC_ANCHOR_MODE=no-live` runs it without the live-set correction.
  - New tests: the jump diagnosis (one run per mode) and the parked memory with long histories.
  - The `times` poll now tolerates a page that is still loading. Under load, load 3 once failed reading `__scTrial` before the harness existed.
- `tests/sc-trial-bodies.spec.ts`: new case (j), with 9 last-block types in each layout.

## Check output (logs `node_modules/.cache/personal-word-beta/v7/SC-21b-logs/`, all after the last code change)
- `npx tsc -b`: tsc=0. The `src/library/Outline.tsx` error seen earlier is gone; another agent fixed it.
- Spec tsc (the brief's command) on `sc-trial-bodies`, `sc-trial-compose`, `sc-trial-load`, `sc-production-entry` and `helpers/scTrial`: exit 0, no output.
- GUARDS and RATCHET (`npm test -- src/fileSize.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): `Test Files  4 passed (4)` / `Tests  35 passed (35)`.
- E2E{VITE_SC_TRIAL=1} bodies + compose, Chromium (`final-5.log`): `31 passed (1.3m)`, EXIT=0. That is SC-21's 29 plus the 2 new (j) cases.
- WEBKIT{VITE_SC_TRIAL=1} identity + bodies (`final-6.log`): `browser: webkit`, `31 passed (1.2m)`, EXIT=0. Case (j) in WebKit gives the same table as in Chromium.
- Ordinary build (`final-skip.log`): bodies and load specs `39 skipped`, and `sc-production-entry` `1 passed` (no harness in an ordinary build), EXIT=0.
- Measurements:
  - `jump-diag.log`: the three suspect runs.
  - `load3-jump-r2.log`: load 3 and the jump diagnosis, 4 passed.
  - `load3-fixed-r3.log` and `load3-no-live-r3.log`: 2 passed each.
  - `parked-long-r1.log`: 1 passed.
  - `j-r1.log` (the first version of (j), whose assertion of the reviewer's claim failed: "table: ... Expected: false Received: true", which is how the claim was found to go too far) and `j-r2.log` (2 passed).

## Owner questions (corrected; plain English)
The scrolling-manuscript work keeps each section's typing history while the section is out of view, so that Undo still works when you scroll back. These are the decisions only the owner can make. Nothing has been chosen.

1. **Memory for undo history of sections out of view.**
   - Who notices what: nobody, unless the Mac runs short of memory. Each section you have visited keeps its editor and undo history. A 1,500-word section measured 0.14 MB with no edits and at most 0.30 MB after 1,000 separate edits. The editor itself keeps at most about 100 undo steps per section.
   - Options:
     - (A) allow up to 0.35 MB per section, with no limit on how many. That is about 70 MB if you visit and edit all 200 sections of a 300,000-word book.
     - (B) the same, but stop at a total (for example 70 MB). When the total is reached, the section visited longest ago loses its undo history, as switching sections does today.
     - (C) keep no history out of view: undo is lost whenever a section scrolls far away.
   - **I recommend (A).** It is the simplest, and the measured worst case fits well inside it. (B) is worth it only if you often paste very large passages many times into one section.
2. **Opening a long project in the scrolling manuscript.**
   - Who notices what: the moment between opening and being able to type. On a quiet Mac, SC-21 measured the first section ready at 171 ms and all 24 nearby sections at 275 ms. Today's app takes 276 ms to show the first section's text. The plan's limit is 519 ms.
   - Options:
     - (A) show the sections in view first and build the rest over the next moments.
     - (B) accept it as it is: within the limit, and about as fast as today.
     - (C) keep fewer sections ready (for example 12), which is faster to open but has more sections coming and going while you scroll.
   - **I recommend (A).** (B) is also fine, because the measured time is already within the limit.
3. **An extra, invisible empty line at the end of some sections.**
   - Who notices what: a section that ends in a table, picture, list, heading, quote, code block or rule gets an empty paragraph after it the first time it is touched. It is how you can click below a table and type. You would notice only through Undo: after undoing all your own typing in that section, one more Undo removes that empty line, which you never typed. I believe today's app does the same, but this was not checked in the app.
   - The line is saved with your first edit, as today. Nothing you type is lost.
   - Options:
     - (A) in the scrolling manuscript, add the line (and any table repair) once when the section loads, as a change Undo never offers. Saving still waits for your first real edit. This is the amended SC-22 above.
     - (B) leave it as today.
   - **I recommend (A).** It also lets a section you only looked at keep its editor when you scroll back, instead of rebuilding it.

Removed from SC-21's list:
- "Hold SC-4 until SC-22": impossible, because SC-22 comes after SC-6, which comes after SC-5 and SC-4.
- The runaway after a jump: it was a fault in the trial harness, not in the method, so there is nothing to decide. SC-8 gets the two lessons, both in part (1) above.
