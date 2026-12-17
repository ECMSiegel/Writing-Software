# OW-2 (T1045) -- A project with a malformed table opens with the table repaired, after a safety snapshot

Agent: w2-opus-k (Opus). Owner approved 2026-12-16. Status: CLAIMED (browser preview and cargo only; not run in the Mac app).

## Progress
- [x] Read the brief, the card, the code paths (model.ts validateProject/checkRustRules, storage.ts load/snapshot, save-queue.ts, tables.ts repairTables/fixTables, commentAnchors.ts, store.rs load/read/snapshot/validate/commit/archive).
- [x] Unit tests (src/tableRepair.test.ts) seen failing first
- [x] Rust test seen failing first
- [x] Browser spec (tests/ow-table-open.spec.ts) seen failing first (against a build without the feature, made in the scratchpad; no src file was broken)
- [x] Implementation
- [x] Checks (see "Check output")

## What the code did before (answers to the two unknowns)
- **Rust refused on load.** `Store::load` (store.rs) started with `self.read(id)?`, and `Store::read` ended with `validate(&p)?`. `validate` -> `validate_entry` -> `validate_node_in_context`, whose table rules refuse with "Table cell span must be a whole number from 1 to 50", "Invalid table column width" or "Table rows must all have the same number of cells". So in the Mac app the front end never received such a project; the writer saw Rust's sentence, not the front end's.
- **Taking a snapshot refused too.** `Store::snapshot` also started with `self.read(id)?` (validates). In the browser preview `storage.snapshot` calls `this.load(id)`, which runs `validateProject`. So the stock snapshot could not keep such a project on either side.
- Reading a snapshot back does not validate: `Store::version` only deserialises; `storage.version` in the browser only reads. So a kept snapshot can be shown.
- Front end order inside `validateProject` for each entry: `jsonDepthOk`, `doc.check()` (schema: a table with no rows, a row with no cells, a cell with no block all fail here), `validateTableNesting` ("Tables cannot be nested."), then `checkRustRules` (the one "Table is not valid: spans, widths or rows are out of range." refusal). Only that last refusal is the fault this card repairs.
- `Store::commit` (save) validates every sent entry with the strict rules; `archive` (Recovery history) copies stored rows without validating.

## What changed
- `src/model.ts`: `export class TableShapeError extends RangeError {}`; `checkRustRules` throws it for the table rule, same message. Nothing else in validation changed, so saving, importing, restoring, journals and archives refuse exactly as before (they all call `validateProject`, which still throws).
- `src/tableRepair.ts` (new): `repairProjectTables(stored)` returns a repaired copy as the next revision, or null. It first re-runs `validateProject` on a copy and goes on only when the refusal is a `TableShapeError` (so an empty table, a nested table or any other fault is never touched). Per section with a bad table: the table library's `fixTables` when every span is 1..50 and every width in range (it adds the missing cells and trims spans that overlap or run past the last row, so merges are kept); otherwise tables.ts's `repairTables` (bad widths dropped, spans back to 1, short rows padded). A repair is accepted only if every table is then valid and every text (with its marks) and every leaf (picture, note mark, break, rule) is unchanged and in the same order. Comment anchors and `contentRevision` go through `withCommentRevisions` with the repair transaction; a comment that the whole-table replacement detached is put back when its quote is found exactly once. The whole result is then validated strictly; any refusal gives null. `stored` is never changed. Also `tableRepairNotice`, `TABLE_REPAIR_SNAPSHOT` ("Before repairing a table"), `sameProject`.
- `src/storage.ts`: new `storage.open(id)`, used only by App's open. `storage.load` (search, peek, Fragments, duplicate, page copies, the browser snapshot) is unchanged and still refuses. `open`: read; if `validateProject` passes, return it (no notice). If it throws a `TableShapeError` and the repair succeeds: keep the untouched original as a snapshot (Mac: `create_snapshot` then `load_version`; preview: written to `folio.preview.snapshots.<id>` then read back), compare it with the original key-order-blind (a "Before repairing a table" snapshot an earlier opening kept of the same original is used again instead of a new one, so a save that keeps failing does not leave one snapshot per opening), then save the repaired sections as revision + 1 with `baseRevision` = the stored revision (Mac: `save_changes`; preview: `storage.save`, which also puts the original in Recovery history). Any failure in those steps rethrows the original refusal. Returns the project and the notice.
- `src/App.tsx` (3 lines in `open`): calls `storage.open` instead of `storage.load`, and shows the notice after `enter`, unless the "local recovery copy" notice applies.
- `src-tauri/src/store.rs`: `read` split into `read_stored` (unchecked) + `validate` (unchanged behaviour). New private `read_tolerating_tables`: strict `validate` first; if it fails, `validate_with(p, true)` (which skips only the cell span/width rule and the table grid rule); if that also fails, the strict error is returned (today's message). `load` and `snapshot` use it. When `load` lets a table fault through it still runs the integrity check but neither overwrites `previous-session.sqlite3` (the last good session's backup stays) nor queues the strict mirror pass (the project is not open until the front end has saved the repair, and that save queues it). `read` (mirrors, smoke), `commit` (save) and every other caller stay strict.

### Exact App.tsx change (the file also holds other cards' uncommitted work; this is the whole of mine)
```
+        let repaired: string | undefined; // OW-2: a table repaired on opening, after a snapshot
-          saved = await storage.load(id);
+          ({ project: saved, notice: repaired } = await storage.open(id));
+        else if (repaired) setNotice(repaired);
```

## What the writer sees
The project opens. The existing notice says, in one sentence: `Repaired a table in “<section>” -- the earlier version is kept in Snapshots & history as “Before repairing a table”.` (several sections: `Repaired tables in “A”, “B” and “C” -- ...`). The kept version opens from Snapshots & history > Snapshots; its page draws the original table and the compare lists only the table as changed (the repair rewrites only the repaired table in the stored JSON; every other block keeps its stored JSON exactly, checked in the unit tests). In the browser preview the original revision is also in Recovery history; in the Mac app the save archives it there too (cargo test checks the history row).

## Decisions and limits (for the reviewer and the owner)
- "Recovery history" in the brief: a named snapshot is listed in the "Snapshots & history" panel under its **Snapshots** tab, not under "Recovery history", so the notice names "Snapshots & history" (the sidebar row's own label). The automatic Recovery history also gets the original revision when the repair is saved.
- An empty table (no rows, or a row with no cells) is not this fault: the editor schema refuses it before the table rule (front end) and Rust refuses "Empty structural node". It still refuses exactly as today; no design choice was needed.
- `fixTables` first, `repairTables` second: a missing cell is filled without undoing merges elsewhere. Spans out of 1..50 or bad widths go to `repairTables`, which sets that table's spans to 1 (the merge is lost, the text is kept).
- On the Mac, a project the Rust side now tolerates but the front-end repair still refuses (a second fault only the front end checks, or the snapshot cannot be kept) shows the front end's "Table is not valid: spans, widths or rows are out of range." instead of Rust's table sentence. Projects with any fault the Rust side checks still get Rust's own message, unchanged. `storage.load` callers (search, peek) on the Mac now also get the front end's sentence for such a project; they refused before and still refuse.
- A recovery journal for the same project: if one exists at the repaired revision the existing "Two copies of this project disagree" choice appears; a journal newer than the repair still wins, as today. Not tested here; OW-5 measured it in the browser preview (notes/OW-5.md, "Journal facts"): a journal at the stored revision with other writing is now passed over and removed without a choice.
- Corrected by OW-5 (T1048, 2026-12-16): restoring the kept version was not refused. The whole-version restore applied the broken table, its save then failed with a red "RangeError: Table is not valid: spans, widths or rows are out of range." until the next edit; a section or paragraph restore was refused with that same red line. Since OW-5 every one of those restores repairs the table first and says so (see notes/OW-5.md).
- If the save after a good snapshot fails, the project is not opened (today's refusal); the snapshot stays, and the next opening uses it again (no second snapshot; unit case).
- Other readers of what is left behind: `projectArchive.ts` validates only the current project, not snapshots or history; `backup.rs` copies files and validates nothing; `health.rs` reads only a snapshot's `created_at`. So the kept snapshot and history revision (which hold the bad table) block no export, backup or health check.
- `plancheck.py --checks OW-2` prints "unknown card OW-2" (the card is board-only), so the commands follow the Decision 10 forms from the launch message.

## Mac-only check (not run: no Mac app opened)
1. In a copy of a project folder, change one section's table in `project.sqlite3` so a row is short; open the app and the project: the notice above appears, the table shows with an empty cell added; History > Snapshots lists "Before repairing a table" and opening it shows the old table.
2. Quit and open the project again: no notice, no second snapshot.

## Specs found
None edited. Related specs run: tests/p07-hs-recovery.spec.ts, tests/st-storage.spec.ts, tests/import.spec.ts, tests/import-cancel.spec.ts, tests/rich-import.spec.ts, tests/my-tables.spec.ts, tests/tables-context.spec.ts, tests/rp-tables.spec.ts, tests/my-history.spec.ts.

## New cases
- src/tableRepair.test.ts (16): a missing cell; a span too wide; a span out of range (0 and 60); a rowspan past the last row; widths that do not fit; ragged rows (3, 1 and 2 cells); an empty table refuses as today; a nested table refuses as today; a second fault refuses with today's message; a valid project is left alone; comments stay on their words (inside and after, both repairs); the notice sentence; storage.open in the preview (one snapshot of the untouched original, one save, nothing on the 2nd and 3rd opening, strict load/snapshot/save unchanged); storage.open on the Mac (call order, snapshot name, base revision, only the repaired section sent); original cannot be kept (snapshot fails / differs: no save, today's message); any other refusal keeps nothing.
- src-tauri store.rs: `a_malformed_table_opens_and_snapshots_but_nothing_else_is_relaxed`.
- src/tableRepair.test.ts, added after review by the advisor: "desktop: a save that keeps failing reuses the first snapshot instead of keeping one per opening" (now 17 cases). Fail-first, run in a scratchpad copy holding the earlier storage.ts (src untouched):
```
     × desktop: snapshot, read back, compare, then save the next revision with only the repaired section 9ms
     × desktop: a save that keeps failing reuses the first snapshot instead of keeping one per opening 5ms
AssertionError: expected [ 'load_project', …(3) ] to deeply equal [ 'load_project', …(4) ]
AssertionError: expected [ { id: 'snap-0', …(3) }, …(1) ] to have a length of 1 but got 2
      Tests  2 failed | 15 passed (17)
```
- The cargo test also checks: a tolerated load keeps the previous-session backup byte for byte and queues no mirror pass; the kept snapshot equals the whole loaded project; the repair goes in through `save_changes` with only the repaired entry and `base_revision`, and queues the mirror. (Not shown failing on the earlier Rust: building a second target would take the slot for many minutes. Before the change `load` always rewrote the backup, so the byte-for-byte check could not have held.)
- tests/ow-table-open.spec.ts (4): a ragged table opens repaired after a snapshot, with one notice, and the original can be looked at; opening it again repairs nothing and keeps no new snapshot; a bad table beside another fault refuses as today and changes nothing; when the original cannot be kept the project is refused as today and left untouched.

## Fail-first output
Unit (stubs returning null / plain load):
```
× a missing cell: the row is completed and merges elsewhere are kept 18ms
     × a span too wide for the table 1ms
     × a span out of range (0 and 60) goes back to 1 1ms
     × a rowspan running past the last row 1ms
     × widths that do not fit are dropped 1ms
     × ragged rows (3, 1 and 2 cells) are completed to a rectangle 1ms
     × comments stay on their words: inside a repaired table and after it, by either repair 1ms
     × the notice is one plain sentence naming the section and where the earlier version is 2ms
     × browser preview: snapshot of the untouched original, one repair save, nothing on the next opening 3ms
     × desktop: snapshot, read back, compare, then save the next revision with only the repaired section 1ms
⎯⎯⎯⎯⎯⎯ Failed Tests 10 ⎯⎯⎯⎯⎯⎯⎯
      Tests  10 failed | 6 passed (16)
```
Rust (before the store.rs change):
```
running 1 test
test store::tests::a_malformed_table_opens_and_snapshots_but_nothing_else_is_relaxed ... FAILED

failures:

---- store::tests::a_malformed_table_opens_and_snapshots_but_nothing_else_is_relaxed stdout ----

thread 'store::tests::a_malformed_table_opens_and_snapshots_but_nothing_else_is_relaxed' (5930544) panicked at src/store.rs:2217:44:
called `Result::unwrap()` on an `Err` value: "Table rows must all have the same number of cells"
note: run with `RUST_BACKTRACE=1` environment variable to display a backtrace
```
Browser (build of the same tree with App.tsx's pre-change copy, made in the scratchpad and served with PW_OUTDIR pointing at it; src untouched):
```
  ✘  1 tests/ow-table-open.spec.ts:57:1 › a ragged table opens repaired after a snapshot, with one notice, and the original can be looked at (6.3s)
  ✘  2 tests/ow-table-open.spec.ts:95:1 › opening it again repairs nothing and keeps no new snapshot (6.2s)
  ✓  3 tests/ow-table-open.spec.ts:110:1 › a bad table beside another fault refuses as today and changes nothing (1.2s)
  ✓  4 tests/ow-table-open.spec.ts:129:1 › when the original cannot be kept the project is refused as today and left untouched (1.1s)
    Error: expect(locator).toBeVisible() failed
    Error: expect(locator).toHaveText(expected) failed
  2 failed
  2 passed (18.6s)
```
The two refusal cases pass before and after: they pin today's behaviour.

## Check output
All on the final code, 2026-12-16 (second round, after the advisor's review fixes: Rust load keeps the backup and queues no mirror for a tolerated table fault; a kept snapshot is reused). Logs in node_modules/.cache/personal-word-beta/v7/OW-2-logs/.
- TSC `npx tsc -b`: no errors (exit 0).
- Test-file type check (brief's tsc line) on tests/ow-table-open.spec.ts: no output (no errors).
- UNIT `npm test -- src/tableRepair.test.ts src/model.test.ts src/storage.test.ts src/save-queue.test.ts src/projectArchive.test.ts src/editor/tables.test.ts src/editor/commentAnchors.test.ts src/import`:
  ` Test Files  22 passed (22)` / `      Tests  616 passed (616)` (tableRepair.test.ts alone: `Tests  17 passed (17)`; the total moves because commentAnchors.test.ts belongs to T1044, in progress)
- GUARDS + BUDGET + RATCHET in one run (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/layoutPrimitives.test.ts src/fileSize.test.ts`): ` Test Files  5 passed (5)` / `      Tests  38 passed (38)` (separately: GUARDS 33/33, BUDGET 3/3, RATCHET 2/2; App.tsx 2335 lines, budget 2394; no number touched)
- CARGO `scripts/test-slot.sh --slot1 "OW-2" -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1`:
  `test store::tests::a_malformed_table_opens_and_snapshots_but_nothing_else_is_relaxed ... ok`
  `test result: ok. 283 passed; 0 failed; 3 ignored; 0 measured; 0 filtered out; finished in 151.07s`
  `test-slot: 15:20:52 slot 1 released (OW-2) status=0`
- E2E `scripts/test-slot.sh "OW-2" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/ow-table-open.spec.ts tests/p07-hs-recovery.spec.ts tests/st-storage.spec.ts tests/import.spec.ts tests/import-cancel.spec.ts tests/rich-import.spec.ts tests/my-tables.spec.ts tests/tables-context.spec.ts tests/rp-tables.spec.ts tests/my-history.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/OW-2'` (Chromium):
  `  77 passed (4.3m)` (none skipped, none failed) / `test-slot: 15:23:14 slot 2 released (OW-2) status=0`
  The four new cases ran: `ow-table-open.spec.ts:58 a ragged table opens repaired ...`, `:97 opening it again repairs nothing ...`, `:112 a bad table beside another fault ...`, `:131 when the original cannot be kept ...`.
- The final E2E build (slot 2, 15:18:24) came after w2-opus-i's last doctored SC-8 build was restored (15:09:54, msg #5575); an earlier run of mine (15:04) overlapped their doctored builds and is not counted.
- `git diff --check` on my files: clean.
- WebKit not run (not asked for this card); the Mac app not run.

## Pictures (testInfo.outputPath, run output folder node_modules/.cache/personal-word-beta/v7/OW-2)
- ow2-repaired-notice-2560.png, -1240.png, -862.png, -850.png: window 2560 x 1415 / 1240 x 840 / 862 x 682 / 850 x 600; start: a Blank project whose section holds a ragged table, reloaded; action: none (opening); question: is the one-sentence notice shown, readable, with "--", and is the table shown complete?
- ow2-kept-version-2560.png: 2560 x 1415; action: History > Snapshots > "Before repairing a table"; question: can the writer see the original table text?

## Document lines
- docs (limitations or recovery): "A project whose table does not fit its grid opens with the table completed; the earlier version is kept in History under Snapshots as 'Before repairing a table'." Not written by this card (no docs path registered).

## For the owner
- On the Mac, a table fault the repair still refuses (with a second fault only the front end checks, or when the original cannot be kept) now shows the front end's sentence "Table is not valid: spans, widths or rows are out of range." instead of Rust's table sentence.
- The kept version can be read (its page and the compare) and, since OW-5, restored whole, by section or by paragraph: the restore repairs its table again (this line used to say restoring was refused; it was not -- see the correction above).
- Wording to confirm: the snapshot name "Before repairing a table" and the notice sentence.
