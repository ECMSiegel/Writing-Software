# MY21e / T478 -- a project and its duplicate must never share an editor

## Fix
src/App.tsx renderWriter (about line 2094): `key={project.id + ":" + entry.id + ":" + editorEpoch}`.
renderWriter builds BOTH panes' Writers (left and right), so one edit covers the second split pane.

## Fail first (before the fix, slot run, log node_modules/.cache/personal-word-beta/T478-fail.log)
- case 1: `Expected substring: "Alpha base COPYEDIT"  Received string: "Alpha base"` (the copy showed the original's text, i.e. the same editor was reused)
- case 2 (split on in both): `Expected substring: "COPYEDIT"  Received string: "Alpha base"`
After the fix both pass. Spec: tests/my-duplicate-editor.spec.ts (2 tests; reload then read saved text from the preview store).

## Checks (log T478-run.log, out T478-out)
my-duplicate-editor, my-duplicate, split-view, writing, revisions, my-find, my-history, sidebar-selection: 77 passed (1.9m). `npx tsc -b` clean. No unit tests for App.tsx.

## key= inspected in src/App.tsx
- 2094 Writer: CHANGED (holds the ProseMirror doc).
- 2706 `key={project.id}`: already project-scoped. 2948 section.id, 3122/3134/3140/3214 Read view elements: display only, no document state. 3114/3145/3162/3205 constants; 3151/3253 note ids, 3165-3276 bibliography/parts: display. 3305 "split-panes" constant (the wrapper survives a project switch, but the Writers inside are now keyed by project). 3422 cardEpoch, 3526 researchEpoch: counters, not entry ids.

## Sweep (read only)
- Editor undo history: lives in the ProseMirror instance; new key = new instance per project. Fixed by the key.
- Project undo stack (src/undo/stack.ts): entries carry before.id; undoLast refuses when project id or revision differs; apply() calls clearUndo() on a project change. Safe. `editorAt` map is keyed by entry id alone (stack.ts:25) but only picks which undo (editor vs project) Cmd+Z runs, cannot write content. Display-level, left.
- SaveQueue (src/save-queue.ts): journal keys use project id (journalKey/entryKey(p.id, e.id)); `saved` is reset when the project id differs (line 179); `dirty` is reset when journaledState is another project (178). Safe. Note (not caused by shared ids): one queue and one `pending`; a second enqueue for another project before flush replaces `pending`. Existing code flushes before switching (create/import paths do `await queue.flush()`); not re-audited.
- Recovery journal: project-id keyed. Safe.
- Derived/prose worker (src/derived/prose.worker.ts:41-48): block cache keyed by entryId alone, so after a switch between a project and its copy it can briefly show the other project's underlines. Display only, cannot save. Left.
- Find (src/editor/find.ts:185-193 requestFind/takePendingFind): entry id alone, 5 s window, display only (opens a find bar). Left.
- Comment anchors, split state, scroll/caret: split state is cleared in apply() when the project id changes (App.tsx about 606-612) and loadSplit/readSplit take projectId (split.ts:46). Comment anchors live in the project. Not content-writing. Left.
- pendingContentChange: checked against projectId (App.tsx onEdit: `amendment?.projectId === p.id`) and cleared on project change. Safe.
- onInsertImage (App.tsx about 528): captures `projectId` before the await and stages the asset under it. Safe: the image is stored in the right project; the unmounted editor of the other project is gone.
- Late editor callbacks: Writer calls onEdit synchronously from its transaction handler (Writer.tsx:718), no timer. With the new key the old project's editor unmounts on a switch, so no stale onEdit reaches the other project. I did NOT add an extra `current.current?.id !== project.id` guard in onEdit (not needed; could be added as defence in depth, App.tsx onEdit about line 2240).
No other code found that can write one project's content into the other. Nothing else changed.

## Follow-up (not done): mint new section ids in src/organization/duplicate.ts (about 93-112)
Would remove the whole class of problem but every reference to the old ids must be remapped: comments/annotations (entryId and anchors), footnote locations, fragments (origin), research notes/citations linked to sections, split state and project.order/groups, snapshots. Risk: a missed reference silently detaches a comment or note. The key fix is enough for the editor; do this only if more shared-id bugs appear.

## Question 5: owner's build 2814f80 (2026-11-23), same key `entry.id + ":" + editorEpoch` (App.tsx:1946)
- Duplicate project: no such feature in that build.
- Import a project archive / backup as a second project: YES. importProject (App.tsx:1568-1581) does `{...p, id: crypto.randomUUID(), title: p.title + " (recovered)"}` and keeps every entry id and the order from the archive (readProjectArchive, src/projectArchive.ts:41-75, does not touch ids). Steps: open project A, export the complete project (App.tsx:915 exportCompleteProject, archive JSON), then on the Projects page import that file while A still exists. Now A and "A (recovered)" share section ids. Open the same section in both (project tabs), edit one, switch tabs and type: same overwrite. Importing the same archive twice gives three projects sharing ids.
- Save as / templates / new from template: NO. create() (App.tsx:1497-1520) builds entries with entry() which makes new random ids (model.ts:88/100). Custom templates copy only section content, not ids.
- Import of docx/html/markdown writing (confirmImport): NO for sharing with an existing project (docxImport.ts:282 / htmlImport.ts:178 mint ids; importing the same file twice gives different ids).
- Restore from Trash: no Trash in that build (none in src or store.rs at 2814f80); NO.
- Folder copied in Finder: NO / probably damaged. store.rs list() (line 208-232) treats a folder as a project only when its name is a UUID and read_header (line 738) finds a row with id = folder name; a copy under a new name has the old id inside, so the lookup fails and the folder is listed under "damaged". A copy under the SAME name cannot coexist. I did not run it (cannot tell about a copy whose db id is rewritten, which Finder cannot do).
- Restoring a version/snapshot inside one project: same project id, not relevant.
So the only path in the owner's installed build is archive import while the original exists.

## Opus review, 2026-12-02 -- REJECT (one required guard, one test)

The key change itself is right: renderWriter (src/App.tsx 2090-2274) is the only place a Writer is made (both split panes; Read, History preview, Peek and search results mount no editor; the only other editor is FragmentEditor, whose cards are keyed p.id + e.id in src/organization/FragmentLibrary.tsx:94). Agree with every other key= ruling in the notes. tsc -b clean. Slot run (log node_modules/.cache/personal-word-beta/T478-review/run.log): my-duplicate-editor, my-duplicate, split-view, writing, revisions, my-find, my-history, import: 51 passed. Fail-first of the new spec confirmed (T478-fail.log, 2 failed before the fix).

Probes (node_modules/.cache/personal-word-beta/T478-review/review.spec.mjs, logs probes.log, probe6.log), all exact text after reload:
- R1 P8 replica: copy "Alpha base COPYEDITZ", Alpha "Alpha base". PASS.
- R2 four projects sharing one section id (Alpha, Alpha copy, Alpha copy copy, Alpha (recovered) from an imported archive), round-robin typing: baseaaa / basebbb / baseccc / baseddd, no journals left. PASS.
- R3 type then switch inside the 250 ms debounce, 6 rounds both ways: Alpha "baseA0..A5", copy "baseC0..C5", no journals left. PASS (flush-before-switch works for ordinary edits).
- R4 same with split view on in both: both panes of both projects exact. PASS.
- R5 FAIL: one change dispatched in the OUTGOING (Alpha) editor after the switch commits, before Tiptap's deferred destroy (@tiptap/react 3.32 scheduleDestroy, setTimeout 1 ms): the copy was saved as "base ALPHALATE" (Alpha's whole section plus the change) over "base COPY", while its editor still showed "base COPY". Cause: onEdit (App.tsx 2240-2252) calls mutate, which applies to current.current (already the copy) by entry id (shared). The epoch guard does not help: a project switch does not bump editorEpoch. The worker's note "no stale onEdit reaches the other project" is wrong. Real triggers: Writer.handleCommitImage (src/Writer.tsx 457-476) inserts into an editor captured before `await onInsertImage` (decode + stageAssets can take long; a tab click in that time); and any keystroke reaching the outgoing editor between enter() setting current.current (App.tsx 775) and the commit (a native-menu switch such as File > Open Recent keeps the web view's focus; whether a tab click in WKWebView blurs the editor is untested).
- R6 (edit lands after open()'s flush, while the copy loads, then typing in the copy at once): Alpha's edit is NOT on disk (the copy's enqueue replaced the single `pending`), but it stays in Alpha's recovery journal and comes back on reopen ("Recovered pending edits from the local journal."), saved as "base ALPHAMID". No cross-write. Follow-up below.

Required changes
1. src/App.tsx renderWriter: every callback that already checks `mountEpoch !== editorEpochRef.current` must also return when `current.current?.id !== project.id` (project is the render's project, the same one in the Writer's key): onEdit (line 2242), onFootnoteTextChange (2117), onFootnoteDelete (2129), onDocumentSettingsChange (2171), onLayoutChange (2178). Footnote ids are shared by a duplicate too. A late change from an editor whose project is no longer open is dropped (at most that one transaction, which is shown nowhere any more); that is the accepted trade against overwriting another project.
2. tests/my-duplicate-editor.spec.ts: add R5 as a third case (MutationObserver on the outgoing `[aria-label="Writing editor"]` element's `.editor`, insert when it leaves the page, then reload and expect the copy's exact saved text). It fails on the current tree (above), and must pass after change 1.
Recommended, not blocking: the same project-id guard on the FragmentLibrary onEdit in App.tsx (about line 3492).

Sweep rulings (verified): undo stack -- editorAt (src/undo/stack.ts:14) is cleared by clearUndo, which apply() (App.tsx 613) and enter() (771) call on every project change, and undoLast refuses another project's entry; the ProseMirror history is now per instance. Find (src/editor/find.ts 185-193): only opens a find bar with a query; a replace needs a user action in the current editor. Prose worker cache (src/derived/prose.worker.ts 41): per block text, display only. Recovery journal: keyed by project id; journaled() rejects a header from another project. Comments: stored in the project. All accepted as display-only or scoped.

Follow-ups (not gate-blocking)
- SaveQueue (src/save-queue.ts open() and enqueue(); App.tsx open() 817-827): one `pending` slot; an edit enqueued for A after open()'s flush is left pending across queue.open(B) and replaced by B's first enqueue (R6). Recovered from the journal, but not on disk until A is reopened; natively drain() would send A with B's baseRevision (inferred, untested), which can raise a false "older than this editor expected" error. Fix in a later task: queue.open() drains or refuses a pending project with another id, or open() flushes again just before queue.open.
- New section ids for duplicates and imports: with the key fix and change 1, shared ids are safe enough for this wave. Schedule it in the next wave rather than urgently. Pairs that share ids today: Duplicate (src/organization/duplicate.ts 93-112) and importing a project archive while the original exists (App.tsx 1711-1725; readProjectArchive keeps ids; a backup restored by import is the same path). New-from-template mints ids.
- Question 5 CONFIRMED: at 2814f80 Writer key is entry.id + ":" + editorEpoch (App.tsx 1946) and importProject (1568-1581) keeps every section id, with project tabs present. The owner's installed build overwrites writing if an exported archive of a project is imported while the original exists and both are open on the same section. It stays exposed until a rebuilt app replaces it.

## Repair 1, 2026-12-02 (agent-2eb2)

State found: the cut-off worker had added the R5 case (third test) to tests/my-duplicate-editor.spec.ts but no guards in App.tsx. One flaw in the case: `JSON.parse(textOf(...))` then `not.toContain` on an object (matcher error); changed to assert on the saved JSON string.

Fail first (T478-repair-fail.log, current tree, before guards): 2 passed, 1 failed -- `a change dispatched in the outgoing editor after the switch never reaches the copy`: Expected substring: not "ALPHA", Received ... "text":"base ALPHALATE" (the copy saved as Alpha's section plus the change).

Fix (src/App.tsx, 3615 -> 3621 lines, Edit tool, small regions): `if (current.current?.id !== project.id) return;` added after the mountEpoch check in onEdit, onFootnoteTextChange, onFootnoteDelete, onDocumentSettingsChange, onLayoutChange (renderWriter), and on the FragmentLibrary onEdit (recommended item). Closure checked: renderWriter is re-run each render, so `project` is the render's project (same one in the Writer key); `current` is a ref, so it is the live open project. No stale-memo problem, no dependency change needed.

Results (log T478-repair.log, T478-repair-out): my-duplicate-editor (3 cases), my-duplicate, split-view, writing, footnotes, revisions, my-find, my-history, my-page-setup, ruler: 97 passed (6.5m). Reviewer probes (T478-repair-probes.log): R1-R5 pass; R5 copy "base COPY", Alpha "base ALPHA". R6 also passes now: Alpha "base ALPHAMID" is on disk after reload, no journal left, no "Recovered" notice (consistent with the T479 SaveQueue fix being in the tree; not mine). npx tsc -b: clean.

## Opus re-review, 2026-12-02 -- APPROVE

1. Diff: the Writer key is unchanged (`project.id + ":" + entry.id + ":" + editorEpoch`, src/App.tsx 2094). The guard `if (current.current?.id !== project.id) return;` sits right after the mountEpoch check and before any mutate, amendment or queue work in onFootnoteTextChange (2118), onFootnoteDelete (2131), onDocumentSettingsChange (2174), onLayoutChange (2182) and onEdit (2248, with a comment at 2247). On FragmentLibrary onEdit it is an inline ternary (3499). Nothing is committed since 61b1c1f, and that diff of App.tsx also holds other tasks' guards (2777, 3430, 3545, 3552). So "exactly these lines" is INFERRED from the notes and the reading, not proved by git.
2. Legitimate edits: `current.current` and `project` are always set together (apply 615-616, enter 775-776; null at 1327, 1778 and 2651 with setProject(null)). Undo, rename, restoreVersion, footnote, page-setup and ruler changes all go through apply with the same id. The Writer key contains project.id, so a mounted Writer's `project.id` always equals the open project's id, except for an outgoing editor after enter(). The guard can therefore drop only an outgoing project's late change. Probes (node_modules/.cache/personal-word-beta/T478-rr/rr.spec.mjs, log run.log), exact text after reload:
   - Q1, typing at once after open, continuously across saves, after a section delete and Undo, and after Restore this: "abc0123456789RS", no journals left.
   - Q2, the first keystroke straight after each tab switch with no wait, 6 rounds both ways, then the right split pane 4 rounds: Alpha ["basea0a1a2a3a4a5","R0R1R2R3"], copy ["basec0c1c2c3c4c5","Q0Q1Q2Q3"], no journals left.
   - Project rename was reasoned, not probed (same id).
3. Runs: R1-R5 passed; R5 copy "base COPY", Alpha "base ALPHA". Specs passed 93 (my-duplicate-editor x3, my-duplicate, split-view, writing, footnotes, revisions, my-page-setup, ruler, comments). `npx tsc -b` clean. Fail-first of case 3 confirmed (T478-repair-fail.log: "base ALPHALATE").
4. Sweep of the other renderWriter callbacks:
   - onInsertImage (528) stages the asset under the captured project id, and the insert itself goes through the guarded onEdit.
   - onLink applies through the editor, so it also reaches onEdit.
   - onComment uses addAnnotation (1782), which checks `p.id !== projectId` on confirm.
   - onSelectionChange (2223) checks projectId.
   - onFootnote, onPageStatus and onEditorReady do not write project data.
   - Citations inserted from the research side are editor dispatches, so they reach onEdit.
   - The one unguarded write: onExtract -> extract (1430-1479) writes editor.getJSON() into current.current by entry id. It is synchronous from a toolbar click or shortcut (Writer.tsx 1079), so it can only happen between enter() and the commit. NOT required.

Notes (non-blocking)
- Recommend a project check in extract (src/App.tsx 1430) for symmetry, for example capturing the Writer's project id, in a later task.
- tests/my-duplicate-editor.spec.ts 207-209: case 3 reads only the copy, and with toContain. It should also assert Alpha's exact saved text ("base ALPHA").
- Earlier follow-ups stand: SaveQueue single pending (now covered by T479, judged there) and new section ids next wave.
