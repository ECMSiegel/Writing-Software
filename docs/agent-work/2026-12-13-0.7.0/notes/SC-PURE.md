# SC-PURE (T1055) -- The two pure pieces SC-9 and SC-12 need, unit tested, imported by nothing
Agent `w2c-opus-b` (Opus 5.5). State: sent to review. CLAIMED, never VERIFIED: headless unit tests only (vitest, node), not the Mac app, no browser. Logs: `node_modules/.cache/personal-word-beta/v7/SC-PURE-logs/`.

## What changed (registered paths only)
- `src/editor/sectionHistory.ts`: `evictionsFor(before: Project, after: Project): string[]` (SC-9 step 2 (b)) and its private helper `sameJson`. The keeper (`park`, `resume`, `forget`, `forgetAll`, `size`) is unchanged. 120 lines.
- `src/editor/sectionHistory.test.ts`: 7 new cases (SC-9 step 2 (a) x3, (b) x4); SC-1's 6 cases unchanged.
- `src/editor/sectionEdgeKeys.ts` (new): `edgeMove(state, key, shift, atVisualEdge): "previous" | "next" | null`, the card's exact signature (SC-12 step 2). 38 lines.
- `src/editor/sectionEdgeKeys.test.ts` (new): 22 cases on headless `EditorState`s built from `getSchema(documentExtensions())` (as `pageKeys.test.ts` does).
- Nothing in the app imports the new code. Grep of `src` outside test files for `evictionsFor|edgeMove|sectionEdgeKeys|sectionHistory`: only the two definitions, plus `src/editor/sectionTrial.tsx:18` importing `createSectionHistoryKeeper`, which was already there (SC-21's trial harness, VITE_SC_TRIAL builds only).
- SC-9 step 2 (c) and every later step of SC-9 and SC-12 are left to those cards.

## Behaviour
- `evictionsFor`: the ids of `before.entries` that `after` removed or whose `content` differs, in `before`'s order. Only `content` is compared, structurally, as saved JSON: arrays by index, objects by key set (key order ignored), a key holding `undefined` counted as absent. `contentRevision`, title, text, group, dates, order and anything else are ignored (an undo restore leaves an older revision: PLAN-SC Context line on `contentRevision`). Entries only in `after` are never listed. An unchanged entry is never listed.
- `edgeMove`: null when Shift is held or the selection is not empty (text range, node selection, select-all, cell selection). For an empty selection (a text caret or a gap cursor):
  - ArrowLeft / ArrowRight: "previous" / "next" when nothing of the section lies before / after the caret (`$head.pos === $head.depth`, or `=== doc.content.size - $head.depth`). `atVisualEdge` is not read.
  - ArrowUp / ArrowDown: only when `atVisualEdge` is true, and then "previous" / "next" when the caret's text block is the section's very first / very last (its content starts at `$head.depth` / ends at `doc.content.size - $head.depth`). A gap cursor counts as its own block (its own position is used).
  - So a block in the middle never leaves, even on its edge line; nested lists, quotes, tables and code blocks are handled by the same depth test.

## Fail-first
Stubs first (`evictionsFor` returning `[]`, `edgeMove` returning `null`), tests written against them (`failfirst-stubs.log`):
```
     × paragraphs: the first block's start goes to the previous section, the last block's end to the next 4ms
     × Up and Down need atVisualEdge (the caret's line is the block's first or last) 1ms
     × a caret inside the text, not at its start or end, moves nowhere by Left or Right 0ms
     × an empty section: every key leaves it, Up and Down only with atVisualEdge 0ms
     × headings at the start and end 0ms
     × lists: only the first item's start and the last item's end are edges, nested ones included 0ms
     × a quote and a code block at the edges 0ms
     × tables: the first cell's start and the last cell's end are edges; other first-row and last-row cells are not 0ms
     × a picture, rule or page break at the start: the text after it is not the edge; a gap cursor before it is 0ms
     × a picture, rule or page break at the end: the text before it is not the edge; a gap cursor after it is 0ms
     × a footnote marker: the edge is past it, not before it 0ms
     × a hard break at the very end: the caret after it is the end 0ms
     × reads Left as backward and Right as forward in the document, whatever the paragraph's direction 0ms
     × Selection.atStart and atEnd of a plain section match the edges edgeMove reports 0ms
     × lists an entry whose content changed (same contentRevision) and an entry removed, in before's order 3ms
     × lists content changes a text compare would miss: an attribute, a mark, one more empty paragraph 1ms
 Test Files  2 failed (2)
      Tests  16 failed | 18 passed (34)
```
The 18 that passed on the stubs: SC-1's 6, step 2 (a)'s 3 (the content check already existed; its fail-first is the doctor below), the two "never lists" (b) cases, and the edgeMove cases whose answer is null (Shift, selections, middle blocks).

First real run (`unit-r1.log`, `unit-r2.log`): 2 failed, both my test's expectations, not the code: the text after a leading picture is still the section's last block, so Down from it is "next"; and a caret at the start of a word is not at the end, so Right stays. Expectations corrected to the exact answers per key (the code unchanged), then `unit-r3.log`: 52 passed.

### Doctored copies (coordinator told before, #5632, and after, #5633)
The `resume` doctor was put back by hand (the reverse text edit). The `evictionsFor` and `edgeMove` doctors were put back by copying my own saved good copy of the file (scratchpad) over it. After each, `cmp` against the good copy printed nothing (identical).
- `resume` without its content check (the `doc.eq` refusal replaced by `void parsed`, type-clean: `npx tsc -b` 0 while doctored), `doctor-resume.log`:
```
     × step 5: keeper park/resume preserves undo for that section, leaves others untouched, refuses changed content, and cleans up on mismatch/forget 24ms
     × under the same key, the text differs: refused, forgotten and destroyed once; matching content resumes 11ms
     × under the same key, only an attribute differs (heading level): refused, forgotten and destroyed once; matching content resumes 9ms
     × under the same key, the stored content lacks the editor's trailing paragraph (SC-21b): refused, forgotten and destroyed once; matching content resumes 11ms
      Tests  4 failed | 5 passed | 4 skipped (13)
```
- `evictionsFor` that returns nothing (`doctor-evictions-nothing.log`):
```
     × lists an entry whose content changed (same contentRevision) and an entry removed, in before's order 4ms
     × lists content changes a text compare would miss: an attribute, a mark, one more empty paragraph 1ms
      Tests  2 failed | 5 passed | 6 skipped (13)
```
- `evictionsFor` that returns every id (`doctor-evictions-every.log`), so the "never unchanged" cases bite:
```
     × lists an entry whose content changed (same contentRevision) and an entry removed, in before's order 3ms
     × never lists an entry whose content is unchanged 1ms
     × treats a key holding undefined as absent (it is not saved), and nothing changed as nothing listed 0ms
      Tests  3 failed | 4 passed | 6 skipped (13)
```
- `edgeMove` whose Up/Down leave on `atVisualEdge` alone, with no first/last-block check (`doctor-edge.log`): `Tests  11 failed | 10 passed (21)`, among them "a block in the middle never leaves the section, even on its edge line", "Up on the last block and Down on the first block stay inside (two blocks)" and "a gap cursor between two blocks in the middle is no edge".
- `edgeMove` without its Shift and non-empty-selection guard (`doctor-edge-guard.log`): `Tests  6 failed | 16 passed (22)`:
```
     × a picture, rule or page break at the end: the text before it is not the edge; a gap cursor after it is 3ms
     × a footnote marker: the edge is past it, not before it 1ms
     × Shift at either edge gives null for every key 0ms
     × a text selection reaching the edge gives null for every key 0ms
     × select-all and a cell selection give null 0ms
     × an empty section's select-all is still a selection (null) 0ms
```
  (The node-selected atom at the *start* still passed without the guard: its head lies after the node, so it is not evidence for the guard; the node selection at the end and the selected footnote marker are.)
- `edgeMove` whose Left/Right leave from any position (`doctor-edge-horizontal.log`): `Tests  15 failed | 7 passed (22)`, among them "a caret inside the text, not at its start or end, moves nowhere by Left or Right", "a footnote marker: the edge is past it, not before it", "a hard break at the very end: the caret after it is the end" and the right-to-left case.
(The `resume` and `evictionsFor` doctor runs used `-t` filters, hence their skipped counts; the full runs below skip nothing.)

## New cases
`src/editor/sectionHistory.test.ts`:
- "under the same key, the text differs: refused, forgotten and destroyed once; matching content resumes"
- "under the same key, only an attribute differs (heading level): ..." (same tail)
- "under the same key, the stored content lacks the editor's trailing paragraph (SC-21b): ..." (same tail). Each case first resumes a control editor with its own content under the same key, then checks the mismatching content parses and `check()`s in the editor's schema (so the parse `catch` cannot be what refuses it).
- "lists an entry whose content changed (same contentRevision) and an entry removed, in before's order"
- "lists content changes a text compare would miss: an attribute, a mark, one more empty paragraph"
- "never lists an entry whose content is unchanged" (same object; a new object with equal content and title, revision, group, text, date, synopsis changed; equal content with keys in another order; an entry added; project revision, order and title changed)
- "treats a key holding undefined as absent (it is not saved), and nothing changed as nothing listed"

`src/editor/sectionEdgeKeys.test.ts` (21): paragraphs at start and end; Up/Down need `atVisualEdge` (Left/Right do not); a middle block never leaves; Up on the last block and Down on the first stay; a caret inside the text; an empty section; headings; lists (first item, second item, nested last item); a quote and a code block; tables (leading: first cell leaves, top-right cell does not, last cell does not; trailing: last cell leaves, bottom-left does not); a table at the end as the mode leaves it (`p, table, p()`: the last cell's end stays for every key, the empty last paragraph gives Down/Right "next", Up/Left null); a picture, rule or page break at the start and at the end (the text beside it, the node selection, the gap cursor); a gap cursor in the middle; a footnote marker at the end and at the start (caret before / after the marker, the selected marker); a hard break at the very end; Shift at both edges; text selections reaching the edge (forward and backward); select-all and a cell selection; an empty section's select-all; a right-to-left paragraph (records the logical rule, see open point 1); `Selection.atStart` / `atEnd` agree.

## Check output (all after the last code change; the card has no CHECKS.md block: `plancheck.py --checks SC-PURE` prints `unknown card SC-PURE`, so the launch message's list is used)
- TSC `npx tsc -b`: `tsc=0`, no output (`tsc.log`).
- UNIT `npm test -- src/editor/sectionHistory.test.ts src/editor/sectionEdgeKeys.test.ts src/editor/pageKeys.test.ts` (`unit-final.log`): verbose run `unit-final2-verbose.log` (after the last test and code change): `Test Files  3 passed (3)` / `Tests  53 passed (53)`; sectionHistory 13 passed / 0 failed / 0 skipped (6 from SC-1 + 7 new); sectionEdgeKeys 22 / 0 / 0 (new); pageKeys 18 / 0 / 0 (unchanged). `npx tsc -b` again after it (`tsc-final.log`): 0.
- RATCHET `npm test -- src/fileSize.test.ts` (`ratchet.log`): `Test Files  1 passed (1)` / `Tests  2 passed (2)`. Neither file has a budget entry; no number touched.
- GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` (`guards.log`): `Test Files  3 passed (3)` / `Tests  33 passed (33)`.
- RATCHET + GUARDS again after the last change, one command (`ratchet-guards-final.log`): `Test Files  4 passed (4)` / `Tests  35 passed (35)`.
- No spec under `tests/` was created or edited, so the brief's spec tsc does not apply. Both new test files are under `src/` and type-checked by `npx tsc -b`.

## For SC-9 (how to call `evictionsFor`, and what it does not do)
- In `mutate`'s non-edit path, with `before` the project as it was and `after` the result: `for (const id of evictionsFor(before, after)) keeper.forget({ projectId: before.id, entryId: id })` (then the step 5 epoch migration for the rest). It compares entries by id only and assumes one project: on a switch, close or full restore use `forgetAll()` as step 5 says, never `evictionsFor`.
- It has no schema. JSON that differs only by an attribute written out at its default in one copy and left out in the other is listed (the history is dropped: safe, never stale). `resume`'s own check (schema parse + `doc.eq`) stays the second guard, tested alone in step 2 (a).
- Footnote text lives in `project.research.footnotes`, not in the entry's content, so a footnote text change does not list the entry (the editor holds only the marker). A section turned into a fragment with the same content is not listed either.
- Cost (inferred, not measured or traced through `mutate`): if unchanged entries keep their `content` object across a mutation, as immutable mutations should, the compare returns at `a === b` for them and only a changed object is walked; otherwise each entry's JSON is walked once.
- Interfaces say `size()`; SC-1 wrote a getter `size` (also noted in SC-21's notes). `SectionKey.epoch` is typed `number | string`, the Interfaces say `number`. Both left as they are (`sectionTrial.tsx` uses the keeper); SC-9 picks.
- Step 2 (c) (a body with `hasHeldRepair()` true is not parked) is SC-9's: it needs the slot, not the keeper.

## For SC-12 (how to call `edgeMove`)
- In the body's `handleKeyDown`, after the page-view plugin's own Up/Down handling, only for a plain or Shift arrow with no Alt, Meta or Control and not while `view.composing` (the signature has no room for these; the caller filters):
  `const dir = key === "ArrowUp" ? "up" : "down"; const atVisualEdge = view.endOfTextblock(dir);` (any value for Left/Right; it is not read), then `const where = edgeMove(view.state, key, event.shiftKey, atVisualEdge)`; on "previous" / "next" call `scroll.onEdge(id, where)` and return true; on null return false.
- Pass the raw `view.endOfTextblock("up" | "down")`: `edgeMove` itself checks that the caret's block is the section's first or last, so "on the last or first block" (card step 3) need not be checked by the caller.
- Backspace and Delete are not `edgeMove`'s (card step 3 handles them in the body).

## Open points (not settled by the card or by SCD-7 and SCD-8; nothing invented beyond the rule above)
1. **Right-to-left paragraphs.** Direction is a display decoration (`paragraphDirection.ts`, `dir="auto"`), not in the state, so `edgeMove` reads Left as backward and Right as forward. ProseMirror's own Left/Right handling (`prosemirror-view`, `findDirection`, read here) picks a direction per key: outside Chrome (so in WebKit, the Mac app) it compares the drawn positions of the characters beside the caret; in Chrome, or when that is inconclusive, it reads `getComputedStyle(view.dom).direction`, the whole editor's, not the paragraph's. For a plain text caret the move itself is left to the browser, which moves visually. So in the Mac app, at the end of a Hebrew last paragraph, Right moves the caret back into the text today (inferred from that reading, not run); with `edgeMove` as written SC-12 would leave for the next section there instead, and Left (today: nothing) would stay. Options: (A, recommended) SC-12 swaps Left and Right before calling when the caret's paragraph is drawn right to left (the computed `direction` of the paragraph's own element, which `dir="auto"` resolves -- inferred, to be checked in WebKit; or the character-position comparison ProseMirror uses in WebKit), `edgeMove` unchanged; (B) a fifth argument; (C) no crossing by Left/Right in right-to-left paragraphs (Up/Down still cross). Pinned by the RTL test so a change is deliberate.
2. **A table at the start of a section.** Today (inferred from reading prosemirror-tables and prosemirror-gapcursor, not run: no DOM here) Up from a top-row cell (with nothing above the table) puts a gap cursor above the table, the only keyboard way to type above it. `edgeMove` answers "previous" from the first cell's start (Up on its first line, or Left at its start), since nothing of the section lies before it; other top-row cells answer null (the table keys and the gap cursor as today). Because ProseMirror asks the view's own props (Tiptap's `editorProps.handleKeyDown`) before any plugin's key handler, SC-12's wiring would make the first cell leave before the gap cursor is offered. Mirrored for a table at the end, which in the mode cannot happen (SC-22 always leaves a trailing paragraph).
3. **A picture, rule or page break at the start.** From the text after it (inferred, not run), Up selects the picture (the editor's own move, `edgeMove` null), Up again gives a gap cursor above it (the editor's own move: a node selection is not empty, so null by the card), and only then does Up leave ("previous" from the gap cursor). Three presses; whether a selected first atom should leave at once is not settled.
4. **A gap cursor and `atVisualEdge`.** A gap cursor sits on no text line; what `view.endOfTextblock` answers there was not checked (no DOM here). SC-12 may need to pass `true` for a `GapCursor` selection.
5. **Where the caret lands.** Up/Down from anywhere on a one-line first or last block leave; the caret then lands at the neighbour's end or start (`revealSection(id, "end" | "start")`), not at the same column. As the card says; recorded only.

## Pictures
None (nothing visible; no browser run).

## Mac-only check
None for this card (pure functions, not wired). SC-12 carries the WebKit and Mac caret checks (its step 5).

## Document lines
None (nothing a writer can see).
