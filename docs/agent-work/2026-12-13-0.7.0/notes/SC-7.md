# SC-7 (T1012) -- The pane in the mode: one write path per mount, and the stale-write guard
Agent `w2-opus-e` (Opus 5.5). CLAIMED, never VERIFIED. Logs: `node_modules/.cache/personal-word-beta/v7/SC-7-logs/`.

## Progress
- 2026-12-16 11:33 joined, claimed and started T1012. Base copies: `notes/approved/SC-7-base/` (`tools/approved_copy.py T1012 SC-7-base`).
- Read: card, Interfaces, Defaults, CHECKS block, notes SC-5, SC-6, SC-21b, SC-22, reviewers' notes on T1010/T1011.
- Plan: (1) unit tests first (mountRegistry, writerBridge guard rows, Lifetime with real headless editors), see them fail; (2) mountRegistry.ts + bridge guards; (3) useSectionScroll + paneWriter + EditorArea/MainPane + App wiring; (4) sc-bodies "five slots" and "no write on mount" first; (5) rest of spec, doctored copies, checks.
- 11:40 unit tests written (mountRegistry.test.ts new; writerBridge.test.ts SC-7 blocks); fail-first logged (`unit-failfirst.log` at import, `unit-failfirst2.log` 19 failed on the untouched bridge); then `mountRegistry.ts`, the bridge guards: `unit-r2.log` 90 passed.
- 11:50 wiring done: `useSectionScroll.ts` (new), `paneWriter.tsx`, `EditorArea.tsx`, `MainPane.tsx`, `App.tsx` (+9 net lines, 2333). tsc 0.
- 11:55 `tests/sc-bodies.spec.ts` written (8 cases: 4 per layout); first run `e2e-bodies-r1.log`.
- Next action: read e2e-bodies-r1.log ("no write on mount" first), then doctored copies (i)-(iv), timing re-measure, full check list.

## State at hand-off (2026-12-16 ~12:00, w2-opus-e, context limit; coordinator told me to stop)
No deliberately broken file is under src/: no doctored copy was ever made (step 9 not started). WriterShell.tsx untouched.

### Done and passing
- `src/app/mountRegistry.ts` (new): `MountToken`, `createMounts(epoch)` (`open(projectId, entryId, at?)` -- `at` is an addition: the epoch the pane was rendered under, so a slot bound between `remountEditors()` and its commit is dead at once; `isLive`, `revoke`, `revokeAll`, `holder`), `claimSlot` (pure registration guard used by App's `registerEditor`: untokened = today; tokened null clears only when its token is the stored one), `bindSection(deps, entry)` (opens a mount; binds the 3 section writes with `isLive` + `mount`, ready/page status/focus checked live; null ready matched by identity).
- `src/app/writerBridge.ts`: `WriterWho.isLive?` and `mount?` (mount only for the SD11 log); every handler runs `stale()`: epoch, project, entry present, `isLive?.() !== false`, logging `console.warn("Stale write dropped", { entryId, mountEpoch, mount, reason })`. Note: the entry-present check and the log also apply off the mode (card step 2 applies them to every handler); a dropped write off the mode now logs.
- `src/app/useSectionScroll.ts` (new): `paneScrollState` (SC-5 table; `writing && item` so `activeKind` undefined can never be "on" -- point 4; also "inactive" when the caret section is not among `scrollSections`), `useSectionScroll` (one `createMounts` per project id, `revokeAll` on change; `scrollProps` with `bindSection`; `paneStatus` routes the shell's page status to the caret section's live binding -- one writer per `pageStatus[id]`, so `SectionSlots.tsx` was not needed; `onPageCountChange` has no consumer in App (grep), nothing to bind), `countForTrial` (VITE_SC_TRIAL=1 only, `window.__scCounts`).
- `paneWriter.tsx` (scroll/paneStatus args; key `project.id + ":scroll:" + editorEpoch`; section writes, onEditorReady and the origin header off in the mode; pane's settings/layout from the caret entry's bag), `EditorArea.tsx` (key `"s:" + project.id`, `renderWriter(entry, undefined, scroll)`, split origin hidden in the mode), `MainPane.tsx` (passes `scroll`), `App.tsx` (+9 net lines, 2333 <= 2394: `paneTokens` + `claimSlot` in `registerEditor`, hook call after `usePointerInput`, `renderWriter` third arg, two `countForTrial` lines).
- TSC 0. UNIT `npm test -- src/app/writerBridge.test.ts src/app/mountRegistry.test.ts`: `unit-r2.log` `Tests 90 passed (90)` (after that, Origin was changed to tell the bridge B is active via `bindB.onFocus()`: writerBridge alone 79 passed). New unit cases: mountRegistry 11; writerBridge: (c) x5, (d) x5, order/reason x5, "acts when isLive says live" x5, Origin, Lifetime (fake, replay before/after cleanup), Lifetime (replacement revoked first), Lifetime with real editors (mount 1's first edit dropped with its held repair; mount 2 writes repair + edit once, before = stored doc, undo depth 1), Membership x2.
- Fail-first: `unit-failfirst.log` (import), `unit-failfirst2.log` with mountRegistry present and the bridge untouched: `Tests 19 failed | 71 passed (90)` -- (c) x5, (d) x5, order x5, both fake Lifetime, real-editor Lifetime (`expected ... length 0 but got 1`), Membership deletion.
- E2E first run `e2e-bodies-r1.log` (8 tests, before the Origin e2e addition and the timing test were appended): `4 passed, 4 failed (6.3m)`, slot released status=1. Passed, both layouts: "five sections in order ..." and "Bold twice in Section 1 ... changes only Section 3 ...". So the mode renders in the app and keys follow the caret (CLAIMED, Chromium).

### Failing (real output)
All four cases that seed the damaged Section 4 (`blocks: damaged`: paragraph, holed table, paragraph), both layouts, the ordinary-path control included, fail INSIDE `seedSections` (read-only helper) before any SC-7 assertion:
```
Test timeout of 90000ms exceeded.
Error: expect(locator).toBeVisible() failed
Locator: getByRole('textbox', { name: /Writing editor/ }).first()
Error: element(s) not found
  at helpers/sectionScroll.ts:158
```
Since the ordinary path (scroll absent) fails the same way, the cause is the fixture or the app's load of a project holding a holed table, not the mode. Unknown which (not investigated). "No write on mount" (reviewer point 1) has therefore NOT run yet.

### Next step (first concrete action)
Reproduce one damaged case alone with a screenshot (`npx playwright test tests/sc-bodies.spec.ts -g "outside the mode" ` through the slot) and look at the page after seedSections' reload: Projects page instead of the editor (the helper then clicks a tab named "Scroll trial"), or a load error banner. If the app rejects the stored holed table at load, seed the table through the fixture's own evaluate after seedSections (as `fixture()` already patches pageLayout) instead of through `blocks`. Then: the Origin e2e step added to the Bold test and the timing test (appended, untested; type-checked exit 0) must run; then doctored copies (i)-(iv) of step 9 (planned: (i) `isLive` ignoring identity in createMounts; (ii) drop the entry check; (iii) `bindSection` writing to the entry last passed to `onFocus` (module variable) -- fails unit Origin and the e2e Origin step; (iv) WriterShell `holdMountRepair: false` in the mode, announce first); then the full CHECKS list (TSC, RATCHET, GUARDS, UNIT, E2E line) and notes sections (Check output, Mac-only, Document lines).
Not done: anchor in NOTE was computed with ProseMirror's textBetween in a scratch script (from 62, to 66, prefix "a\nb\nc\nd\nAfter the table is the ", suffix ".").

### Registered paths
- src/app/mountRegistry.ts, src/app/mountRegistry.test.ts, src/app/useSectionScroll.ts, tests/sc-bodies.spec.ts: new, uncommitted
- src/app/writerBridge.ts, src/app/writerBridge.test.ts, src/app/paneWriter.tsx, src/app/EditorArea.tsx, src/app/MainPane.tsx, src/App.tsx: uncommitted edits
- src/editor/WriterShell.tsx: clean
- notes/SC-7.md: uncommitted edits

## Taken over by w2-opus-f (Opus 5.5), 2026-12-16 ~11:55 UTC
Re-checked first: `tsc-f1.log` exit 0; `unit-f1.log` `Tests  90 passed (90)`.

### Cause of the four failures (evidence, not the mode, not SC-22)
The failure snapshot (`v7/SC-7/sc-bodies-Page-view-outsid-.../error-context.md`) shows the Projects page with the alert
"RangeError: Table is not valid: spans, widths or rows are out of range." That is `validateProject` -> `checkRustRules`
(`src/model.ts`), which `storage.load()` (`src/storage.ts`) runs on every load, browser preview and Mac app alike
(the Mac app after `invoke("load_project")`). It is in HEAD unchanged (`git diff --stat HEAD -- src/model.ts src/storage.ts`
empty) and dates from `61b1c1f9` (2026-12-02), older than the plan. So a stored project holding the loaded-hole table never
opens and no editor mounts: not an app fault from SC-22, and not a fault of the ordinary editor path. Posted to all (#5516).
- Card says (SC-7 step 8; SD8; SC-8 broken-table case; SC-19 step 3; hand-test 16): open a stored project whose section holds
  a table with a hole. Code says: such a project is refused at load (path above), so the grid repair is unreachable from storage.
- The one mount repair a stored, loadable section can need is TrailingNode's last paragraph (a section whose last block is not a
  paragraph). `sc-bodies` now seeds Section 4 as: paragraph "Intro four", a whole 2 x 2 table (a b / c d), the paragraph
  "After the table is the note.", a horizontal rule. NOTE's anchor is unchanged (the whole table has the same cells and text
  as the holed one, so "note" is still 62-66 with the same prefix/suffix; the test reads it back with textBetween).
- Ordinary path, measured (`e2e-control-f2.log`): opening Section 4 and clicking in it writes nothing (no project or journal write,
  revision unchanged), the editor shows the trailing paragraph, and the first edit saves it with the Z. So "the ordinary path writes
  on mount" (card step 8's control) has no loadable equivalent: the control case now records today's behaviour instead, with a
  comment in the spec saying why.
- Coordinator ruling on #5516 (accepted): use a Section 4 ending in a valid table or rule; the table-grid repair stays covered by
  SC-22's and SC-7's unit tests only, and **cannot be reached from a stored project today** (load refuses it in `checkRustRules`,
  save refuses it in `save-queue.ts`). model.ts / storage.ts / what a load accepts are not changed (owner question). The coordinator
  corrects SC-8, SC-19 and hand test 16.
- `e2e-bodies-f1.log` (new fixture, before the control was rewritten): 7 passed, 2 failed (the old control asserting a write; now
  rewritten as above, `e2e-control-f2.log` 2 passed). "No write on mount" PASSED in both layouts: the first time SC-22's hold ran
  in the app (CLAIMED, Chromium).
- Timing (provisional, busy Mac, other slot running): `SC-7 timing (Page view, 24 x 1,500 words): one body {"n":50,"median":8.3,"p95":10.8,"max":12}; 24 live bodies, shared tick {"n":50,"median":9,"p95":14.2,"max":15.3}`.

### Doctored copies (step 9), each put back by hand and proved with `cmp` against a scratchpad copy taken just before
Copies at `/private/tmp/claude-502/s/429110363833/scratchpad/doc/`; announced (#5526), restored (#5530).
- (i) `createMounts.isLive` compares entry and epoch only (`holders.get(t.entryId)?.entryId === t.entryId`): `doctored-i.log`
  `Tests  4 failed | 86 passed (90)` -- "a second open immediately supersedes...", "an equal copy of a live token is not live",
  **Lifetime** (fake), **Lifetime with real editors**.
- (ii) entry-present check removed from `stale()`: `doctored-ii.log` 11 failed -- (c) x5, order/reason x5, **Membership: after A is deleted...**.
- (iii) `bindSection`'s `onEdit` writes to the entry last passed to `onFocus` (module variable): unit `doctored-iii-unit.log`
  `Tests  2 failed | 88 passed (90)` (**Origin**, Lifetime with real editors); e2e `doctored-iii-e2e.log` "Bold twice ..." failed in both
  layouts at the Origin step: `Expected: "YSection 1 body text." Received: "Section 1 body text."` (`one write for the change in Section 1`).
- (iv) `WriterShell` `holdMountRepair: scroll ? false : undefined`: `doctored-iv-e2e.log` "no write on mount" failed in both layouts:
  after the first edit the comment on "note" is `detached` (expected `attached`, spec line 174). Without the hold, nothing is written
  by looking either (as on the ordinary path); what the hold buys for a stored section is that the first edit is handed on as one exact
  mapping (repair + edit), so the comment stays on its words. Whether the ordinary path (mode off) also detaches a comment in a section
  ending in a rule or table on its first edit: **unknown** (the control case has no comment; not this card's scope; this is SC-22's
  "today's fault" (d) in the unit tests).
- Caveats, honest: (iv)'s slot run overlapped another slot (both locks existed when it started; WriterShell held the fault 07:13:41 to
  07:14:31 local; disclosed in #5530). The (iii) and (iv) builds also contained w2-opus-d's temporary base copies of toolbar files
  (#5528); the failing assertions are on stored text and comment status, not the toolbar.

### With the mode off: can the entry check or the drop log drop or delay an ordinary save? (reviewer's question)
- **Delay: no.** `stale()` is synchronous, runs before `mutate`, awaits nothing, schedules nothing; `console.warn` runs only on a drop.
  The save queue is reached through `mutate` -> `apply` -> `queue.enqueue` exactly as before.
- **`isLive`: no effect.** The ordinary path (`renderPaneWriter`'s `makeWriterHandlers(...)`) passes no `isLive`; `undefined !== false`.
  Epoch and project checks are byte-for-byte today's conditions (`git diff HEAD -- src/app/writerBridge.ts`).
- **Entry check: drops only a call whose own section is no longer in the project `mutate` would change.** `stale()` and `mutate`
  read the same ref (`current.current`) in the same synchronous call. Every place App sets the rendered project
  (`apply`: `current.current = p; setProject(p)`; `enter`: `current.current = p; ... setProject(p)`; the three `setProject(null)`
  sites, where the project check already drops) writes the ref first, so the ref is never older than any rendered pane. A pane's
  entry comes from `project.entries` (`item = project.entries.find(...)`, split panes from the same list), so a writer can only be
  shown for an entry that is, or was, in the ref. A new section, a split, an undone delete, an import or a restore each go through
  `apply`/`enter` before the editor for that section renders, so the check passes for them.
  - `onEdit` for an entry not in the ref: today `p.entries.map(...)` matches nothing, so the writer's text was never saved anyway;
    today's only effect was a revision bump with identical entries (and a pending footnote amendment). Now: no write, one log line.
  - `onFootnoteTextChange`, `onFootnoteDelete`, `onDocumentSettingsChange`, `onLayoutChange` from a pane whose section has just been
    removed (between the removal and the re-render that moves the pane): today applied, now dropped and logged. This is the card's
    required behaviour (step 2: every handler, "entry still present"), visible only in that window; no writer text is involved.

## Check output (w2-opus-f, 2026-12-16 ~12:25-12:28 UTC; logs `final-*.log`)
1. TSC `npx tsc -b`: exit 0, no output.
2. RATCHET `npm test -- src/fileSize.test.ts`: `Test Files  1 passed (1)` / `Tests  2 passed (2)` (App.tsx 2333 <= 2394; no number raised).
3. GUARDS: `Test Files  3 passed (3)` / `Tests  33 passed (33)`.
4. UNIT `npm test -- src/app/writerBridge.test.ts src/app/mountRegistry.test.ts`: `Test Files  2 passed (2)` / `Tests  90 passed (90)`, 0 skipped.
   New titles: mountRegistry.test.ts 11; writerBridge.test.ts: (c) x5, (d) x5, order/reason x5, "acts when isLive says live" x5, Origin,
   Lifetime (fake), Lifetime (replacement revoked first), Lifetime with real editors, Membership x2 (as listed by w2-opus-e above).
5. E2E (the card's exact line, slot 1): `4 skipped` / `88 passed (2.8m)`, `slot 1 released (SC-7) status=0`. By file: sc-bodies 9
   (new spec: 4 cases x 2 layouts + timing), sc-off 4, w0-editor-area 1, split-view 31, my-undo 16, w9-open-beside 3, my-third-pane 11 +
   4 skipped (the four "shots: three panes at 1800/1600 px" titles, as BASELINE lists), comments 6, w0-writer-shape 7. None fewer than
   BASELINE (comments 2, my-third-pane 11/4 skipped, my-undo 16, split-view 27, w0-editor-area 1, w9-open-beside 1).
   sc-bodies titles: "five sections in order, each with its own editor; a click puts the caret in that section"; "Bold twice in Section 1,
   then typing in Section 3, changes only Section 3; a change in 1 meanwhile goes to 1; back in 1 one bar and one footer"; "no write on
   mount: a section needing a repair is repaired on screen and nothing is saved until the first real edit"; "outside the mode, opening the
   same section and placing the caret writes nothing; its first edit saves the repair with it, as today" (each in Page view and continuous
   view); "timing: key to next frame, 24 live bodies against one (logged only)".
   Spec type check (tests are not in tsc -b): the brief's `npx tsc --noEmit ... tests/sc-bodies.spec.ts`: exit 0, no errors.
- Timing, provisional (busy Mac, other agents' slots running): this run `one body {"n":50,"median":9.5,"p95":21.1,"max":30.8}; 24 live
  bodies, shared tick {"n":50,"median":10,"p95":21.1,"max":48.4}`; earlier run 8.3/10.8/12 vs 9/14.2/15.3. Medians within ~1 ms; tails noisy.

## Mac-only check (not run: no Mac app)
- Seed nothing in the owner's data. In a test project with the mode stored on (until SC-18 there is no switch): type in Section 3 after
  toggling Bold in Section 1: only Section 3 changes; a section ending in a rule or table, only looked at and clicked, shows no
  "Saving" and Edit > Undo stays grey; its first letter saves once and a comment after its table stays on its words after quit and reopen.
  WebKit rendering of the scroll is not proved by Chromium.

## Document lines
- None for writers: the mode has no switch until SC-18. For the owner (separate question, coordinator holds it): a stored project holding
  a table with a missing cell is refused when it opens (banner "Table is not valid: spans, widths or rows are out of range."), in both
  builds, since 2026-12-02; the held table-grid repair is therefore reachable only from unit tests today.

## State
All steps done; CLAIMED, never VERIFIED. No file under src/ is doctored (cmp after each fault). WriterShell.tsx: only SC-22's edit, no SC-7 edit.
