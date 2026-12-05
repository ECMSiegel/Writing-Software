# MY21g (T483) -- fresh section ids for duplicates and imported archives

Worker: agent-045e (Haiku 5.5), plan: notes/MY21g-scope.md (agent-cbea, Opus).

## Fail-first evidence

### Run 1 -- only the assertion at duplicate.test.ts (duplicateProject test) changed

Old assertion `expect(copy.project.entries).toEqual(project.entries)` replaced by "ids differ entry by entry, title/content/text/kind equal".

    npx vitest run src/organization/duplicate.test.ts
     × creates a fresh project identity while preserving content and supplied assets
    AssertionError: expected '41d56c00-135b-4d27-b86b-6730c60eeabf' not to be '41d56c00-135b-4d27-b86b-6730c60eeabf' // Object.is equality
    Tests  1 failed | 11 passed (12)

### Run 2 -- the 14 new tests added (fixture richProject(), deepFreeze helper), code not yet written

    npx vitest run src/organization/duplicate.test.ts
    Tests  15 failed | 11 passed (26)
    - 11 of the renewEntryIds tests: TypeError: renewEntryIds is not a function
    - 2 recoveredProject tests: TypeError: recoveredProject is not a function
    - duplicateProject + duplicateProjectWithAssets fresh-ids test: AssertionError (old ids still present)
    - the Run 1 test: still failing (ids equal)

## Plan differences

- importProject is at src/App.tsx:1768 (scope note said 1711). Same function, lines moved.
- The scope note's import-time `updatedAt` came from `now()`; recoveredProject uses `new Date().toISOString()` (same value source, no App.tsx dependency).
- Test 12 (duplicate path) also checks readPdf receives the ORIGINAL project id.

## Results

- `npx vitest run src/organization/duplicate.test.ts`: 26 passed (26), after implementation.
- Six unit files from the scope note (duplicate, projectArchive, model, adversarial-wp3-fragments, storage, betaDurability): 192 passed (192), 6 files.
- Fail-first, spec (tests/my-duplicate-editor.spec.ts reseeded with two projects sharing section ids): with the onEdit guard in App.tsx (`if (current.current?.id !== project.id) return;`) removed and the built copy tested, case 3 FAILED (`not.toContain` on the late "LATE"/"ALPHA" text). Cases 1 and 2 passed. Guard restored by hand right after the build finished (9 guard lines present again).
- Real run, restored source, slot 1 (`npx vite build` then playwright): 108 passed (2.1m). Specs: my-duplicate-editor, my-duplicate, my-projects-extras, projects-screen, import, import-cancel, rich-import, comments, fragments-panel, split-view, my-split-merge, writing.
- `npx tsc -b`: clean (no output, exit 0).

## Changes

- src/organization/duplicate.ts: new `renewEntryIds(project, newProjectId)` (all entries renewed with one map; order, annotation entryId, fragment origin.sectionId, fragment uses, documentSettings.frontMatterEnd remapped; header ids, footnote ids, content and unknown fields untouched) and `recoveredProject(archived)`. `duplicateProject` now uses `renewEntryIds`. `duplicateProjectWithAssets` unchanged (reads the original's attachments by the original id).
- src/App.tsx: one import line (`recoveredProject`) and `importProject` now builds `imported` with `recoveredProject(p)`. Nothing else touched.
- src/organization/duplicate.test.ts: the duplicateProject identity assertion changed to per-entry "id differs, content equal"; 14 new tests (renewEntryIds x11, duplicate and import original-unchanged x3). Original-unchanged checks use a deep-frozen project and a JSON comparison.
- tests/my-duplicate-editor.spec.ts: shared-id pair seeded in the preview store instead of made by Duplicate; header comment updated.

## Plan differences

- importProject is at src/App.tsx:1768 (scope said 1711).
- `updatedAt` in recoveredProject comes from `new Date().toISOString()` (scope used `now()` in App.tsx).
- The Writer key (`project.id + ":" + entry.id + ":" + editorEpoch`) lives in App.tsx line ~2148, not Writer.tsx; not changed.
- Not run: the Writer-key fail-first (skipped; the guard fail-first covers the same property) and tests/my-fresh-ids.spec.ts (not written; import path covered by unit tests of recoveredProject plus the one-line call site).

## Notes

- Browser results do not prove native persistence. No Rust change, no native run.
- No visible UI change, so no screenshots.
- Copies made before this change keep shared ids (owner answer 37); no migration.
- personalword:// links in copies are not rewritten (owner answer 38).

## Opus review, 2026-12-03 (agent-7132)

APPROVED. Diff against d73ceb9 read for src/organization/duplicate.ts, duplicate.test.ts, the two T483 regions of src/App.tsx (line 63 import, importProject 1769-1777) and tests/my-duplicate-editor.spec.ts. No Rust change needed: store.rs keeps unknown fields through `#[serde(flatten)] extra`, and renewEntryIds starts from structuredClone and reassigns only the six fields.

1. References: all six kinds in the scope are remapped (entry id, order, annotation entryId, fragment origin.sectionId, uses projectId+sectionId together, documentSettings.frontMatterEnd). I looked for others and found none in the Project JSON: Entry.group/groups/sidebarOrder hold header ids; footnote, annotation, source and asset ids are not entry ids; project-reach settings (src/settings/defs) store no entry id; every localStorage key built from an id (journal, entry journal, split, sidebar views, resume) is scoped by project id; native tables, history, snapshots and trash live in the per-project database and are not copied.
2. Original unchanged: deep-frozen fixture plus JSON byte comparison for renewEntryIds, duplicateProject, duplicateProjectWithAssets and recoveredProject. A write to the frozen original throws, so this is stronger than a deep-equal.
3. importProject: recoveredProject(p) keeps the old shape (new project id, revision 1, " (recovered)", createdAt kept) and adds fresh entry ids. "Recover from a project.json file" is the same #import-project-json path, so it changes the same way. The same object goes to createProjectWithAssets, queue.open and enter.
4. Fail-first, re-run by the reviewer on a scratch copy of src outside the repo: renewEntryIds as a no-op (today's behaviour) fails 7 of 26; mutating the argument fails 7 (including the frozen-original test); dropping frontMatterEnd fails 2; uses without projectId fails 1; origin with `!` fails 1; remapping Entry.group fails 1; rebuilding entries from named fields fails 1 (unknown fields). Restored: 26/26. The worker's own Run 1/Run 2 output above agrees.
5. Writer-key fail-first: not required. T478 recorded it (MY21e.md, T478-fail.log), the reseeded pair has the same shape, and the onEdit-guard fail-first shows the reseeded spec still catches a removed guard. tests/my-fresh-ids.spec.ts: not required (owner answer 38 says "may"); the call site is one line and recoveredProject is unit-tested.
Runs: vitest six-file set 192/192; npx tsc -b clean; slot 2 my-duplicate-editor + my-duplicate 8 passed (log node_modules/.cache/personal-word-beta/T483-review/run.log).
Plan differences: all four accepted (line 1768; new Date().toISOString() equals now(); Writer key lives in App.tsx; extra readPdf original-id check).
Notes, not blocking: (a) tests/native-reliability.js:748 says "What App.importProject does" but still builds the old import (same entry ids); src/storage.test.ts:533 likewise. Both stay valid tests but no longer mirror the app: update them in a later task. (b) This notes file has two "Plan differences" sections. (c) The scope's unrelated template frontMatterEnd issue (templates/templateFile.ts:54) is still open. Browser runs do not prove native persistence; no native run was made.
