# MY21g-scope / T482 -- new section ids for duplicated and imported projects

Read-only scoping by agent-cbea (Opus), 2026-12-02. This note is the plan for T483. Line numbers are from the tree at d73ceb9 plus uncommitted work, read on 2026-12-02. Re-find each one with grep before editing.

## 0. Summary

Today two paths make a second project that keeps the original's entry ids:
- `duplicateProject` in src/organization/duplicate.ts (93-113). It is reached through `duplicateProjectWithAssets` (133-193), which the action `project.duplicate` calls (src/actions/defs/duplicate.ts:55).
- `importProject` in src/App.tsx (1711-1725), which reads the file with `readProjectArchive` (src/projectArchive.ts:48-93).

Every other way of making a project already mints new ids:
- create and templates: `entry()` (model.ts:95/107);
- docx, html and markdown import (`confirmImport`, App.tsx 1756);
- `duplicateEntry` (duplicate.ts:13).

**Everything to remap is inside the Project JSON, in TypeScript, before the project is created.** There are 6 kinds of reference, listed in section 1A. Every store, journal, history table and UI-state key below the Project JSON is scoped by project id (1B and 1C), so a project with a new project id starts with none of them, and nothing there needs remapping. No Rust change is needed.

"Section id" in this note means **entry id**. Fragments are entries too and share ids in the same way; FragmentLibrary cards are keyed `p.id + e.id`, and an annotation can sit on a fragment. **Renew the id of every entry, sections and fragments alike, with one map.**

## 1. Every place a section id is stored or referred to

### 1A. Saved data inside the Project JSON -- REMAP these (6 kinds)

| # | Field | Type / file:line | Rule |
|---|---|---|---|
| 1 | `entries[i].id` | model.ts:12 | Give each entry a new `crypto.randomUUID()`. Build `map: Map<oldId, newId>` over ALL `project.entries` (sections and fragments). Entries keep their array position. |
| 2 | `order[]` | model.ts:41 (section ids in sidebar order; validateProject 363-368 requires order == the set of section ids) | `order.map((id) => map.get(id) ?? id)`. Keep the sequence. (After validateProject every id is in the map; `?? id` is just the shared rule.) |
| 3 | `annotations[k].entryId` | model.ts:72-74 (`Annotation`) | `entryId: map.get(a.entryId) ?? a.entryId`. Keep `id`, `anchor` (no entry id inside: `CommentAnchor` model.ts:63-71, `entryRevision` is a number), `quote`, `text` and everything else unchanged. |
| 4 | `entries[i].origin.sectionId` (fragments) | model.ts:26-33. Written by extract (App.tsx about 1447) and repointed by merge (splitMerge.ts:196-198). Only `sectionTitle` is shown (App.tsx 2268-2271, 3338-3373) | If `origin` is not null: `{...origin, sectionId: map.get(origin.sectionId) ?? origin.sectionId}`. A deleted section's id is not in the map and stays as it is. |
| 5 | `entries[i].uses[j]` = `{projectId, sectionId, date}` | model.ts:25. Written at App.tsx 1507, 1525, 1562 with `projectId: p.id`; counted at FragmentLibrary.tsx:196; deduped by `projectId+sectionId+date` (splitMerge.ts:186-192) | **Rule: if `map.has(use.sectionId)`, return `{...use, projectId: newProjectId, sectionId: map.get(use.sectionId)}`. Otherwise return `use` unchanged.** Never change one of projectId and sectionId without the other. Do not test `projectId === oldId`: a copy made before this fix holds uses that name its grandparent's id. |
| 6 | `documentSettings.frontMatterEnd` | research/types.ts:110-111; read by export/frontMatter.ts:14-19, export/pageLabel.ts:19, settings/defs/pageNumbers.ts:88-103 | Only if `documentSettings?.frontMatterEnd` is a string: `map.get(v) ?? v`. **If it is missed, export numbering of the copy changes silently** (`indexOf` gives -1, so front matter becomes 0 pages). AGENTS.md forbids silent export changes, so this one must be tested. |

### 1B. Saved data that must NOT be touched (the Haiku traps)

| Field | Why it stays |
|---|---|
| `entries[i].group` (model.ts:22-24) | It is a **header (group) id** from `Project.groups[].id`, not an entry id. Leave it as it is. Same for `groups[]`, `sidebarOrder` (header ids, groups.ts:41-45), `bottomOrder` (bottom-row ids), `groupTitles` and `headerColours`. |
| Footnote ids: `research.footnotes[].id` and the `footnoteReference` node attr `id` (editor/formatting.ts:196-205) | They are not section ids. They are project-scoped, and the T478 project-id guards cover shared footnote ids. Renewing them is a separate, optional task (section 4, item 3). |
| Annotation ids, research source, note and pdf ids, asset ids (sha-256), `templateId`, `settings` (only `prose.projectIgnore`, a word list) | Not entry ids. Source ids also key page copies (duplicate.ts:175) and must stay. |
| Entry `content` (all nodes) | No node attribute holds an entry id. The attrs I checked are textFormat, paragraphFormat, footnoteReference.id, image.assetId and table spans. A `link` mark can hold a pasted `personalword://open?project=<P>&section=<S>` (native/links.ts:11-17). It names the ORIGINAL project id, which the copy does not rewrite either, so it keeps opening the original, as it does today. **Do not rewrite document text or hrefs.** |
| `entries[i].contentRevision`, `updatedAt`, `title`, `text` | Copied as is. Comment anchors compare against `contentRevision`. |
| Unknown or additive fields anywhere (Rust keeps them in `#[serde(flatten)] extra`: store.rs 41-42 on Entry, 54-55 on Project, 68-69 on Header) | They survive as long as the remap **starts from `structuredClone(project)` and only reassigns the 6 fields above**. Never rebuild an Entry, Project or Annotation from a list of named fields. LIMIT: if a future additive field stores an entry id, this remap will not know about it, and it will keep the old id. Whoever adds such a field must add it to `renewEntryIds`. Put that in the function's doc comment. |

### 1C. Stores and UI state -- nothing to remap (scoped by project id; the new project has none)

| Place | Key | Kind | Why it is safe |
|---|---|---|---|
| Native project DB: tables `entries`, `history_blobs.entry_id`, `history_entries(revision, entry_id)` (store.rs:22-26) and `snapshots` (store.rs:209) | One `project.sqlite3` per project folder (`root.join(id)`, store.rs:163) | saved | `create_project_with_assets` (store.rs:394-400) refuses an existing folder and commits with `baseRevision: null` (storage.ts:288-306). No history or snapshots are carried over, and the archive holds only `project` + `assets` (projectArchive.ts:13-18). |
| search.rs (entry_id, entryIds), trash.rs:175-184 (entryIds), peek.rs:41 (order) | Read from one project's DB | derived | Per project. No change. |
| Browser preview store `folio.preview.project.<id>` and the asset store (storage.ts:288-320) | project id | saved | Per project. |
| Recovery journal / SaveQueue (`journalKey(p.id)`, `entryKey(p.id, e.id)`, save-queue.ts) | project id | saved (temporary) | New id, so no journal. `importProject` calls `queue.open(imported.id, imported)`. |
| Split state `splitKey(projectId)` (split.ts:26-53; sessionState.ts:46-48) | project id | UI | New id, so none. `enter()` prunes to existing entry ids anyway (App.tsx 779-783). |
| Open tabs `personal-word.tabs` (sessionState.ts:29-30) | `{id: projectId, title}` | UI | No entry ids. |
| Resume location `locations.current[p.id]` (App.tsx 777) | project id | UI | New id, so the first section opens. |
| Sidebar views `personal-word.views.<projectId>` (ProjectSidebar.tsx:307-324) | project id | UI | Per project. |
| Goal baselines, `library.json` (`p:<projectId>` keys), pins | project id | saved | No entry ids. |
| Entry-id-only caches: undo `editorAt` (undo/stack.ts), find `requestFind` (editor/find.ts:185-193), prose worker cache (derived/prose.worker.ts:41-48), writingAids context | entry id alone | UI, display only | Fresh ids remove the cross-project collisions MY21e listed. No change needed. |
| Derived maps: footnoteLocations.ts, noteForms.ts `sectionId`, citationCheck.ts, export/document/notes.ts | computed from the project | derived | Rebuilt from the remapped project. |

Duplicate does not open the copy (actions/defs/duplicate.ts). Import opens it with `enter(imported, false)` (App.tsx 1724), and `enter` calls `clearUndo()`.

## 2. The remap function

**Where:** src/organization/duplicate.ts (a T483 registered path), exported, placed just above `duplicateProject`. Tests go in src/organization/duplicate.test.ts. No new file.

```ts
/**
 * A deep copy of `project` under `newProjectId` in which every entry (section and fragment)
 * has a new id, and every reference to an old entry id is rewritten: order, annotation
 * entryId, fragment origin.sectionId, fragment uses (projectId + sectionId together, only when
 * the section is in this project), documentSettings.frontMatterEnd. An id that names no entry
 * here (a deleted section) is left as it is. Header ids (Entry.group), footnote ids,
 * annotation ids, content and every other field, unknown ones included, are copied unchanged.
 * Never changes its argument. A new field that stores an entry id must be added here.
 */
export function renewEntryIds(project: Project, newProjectId: string): Project
```

Body, in this order (match the existing style: plain functions, no classes):
1. `const copy = structuredClone(project);` From here on, only touch `copy`. Never touch `project`.
2. `const ids = new Map(copy.entries.map((e) => [e.id, crypto.randomUUID()] as const));`
   `const to = (id: string) => ids.get(id) ?? id;`
3. `copy.id = newProjectId;`
4. `copy.order = copy.order.map(to);`
5. For each `e` of `copy.entries`:
   - `e.id = ids.get(e.id)!` (every entry is in the map by construction).
   - If `e.origin`: `e.origin = { ...e.origin, sectionId: to(e.origin.sectionId) }`.
   - If `e.uses`: `e.uses = e.uses.map((u) => ids.has(u.sectionId) ? { ...u, projectId: newProjectId, sectionId: ids.get(u.sectionId)! } : u)`.
   - Do NOT touch `e.group`, `e.content` or any other field.
6. If `copy.annotations`: `copy.annotations = copy.annotations.map((a) => ({ ...a, entryId: to(a.entryId) }))`.
7. If `typeof copy.documentSettings?.frontMatterEnd === "string"`: `copy.documentSettings.frontMatterEnd = to(copy.documentSettings.frontMatterEnd)`.
8. `return copy;` Do NOT call `validateProject` inside: it changes its argument (model.ts:194-196, 304-307, 352) and the create path already validates (storage.ts:292).

Callers:

**A. `duplicateProject` (duplicate.ts:93-113)** becomes:
```ts
const timestamp = new Date().toISOString();
return {
  project: {
    ...renewEntryIds(project, crypto.randomUUID()),
    title: `${project.title} copy`,
    createdAt: timestamp,
    updatedAt: timestamp,
    revision: 1,
  },
  assets: /* unchanged */,
};
```
`duplicateProjectWithAssets` needs no change. **Keep `project.id` (the ORIGINAL) in `api.readPdf(project.id, ...)` and `api.readPageCopy(project.id, ...)`** (lines 161, 175): they read from the original's store. Do not switch them to `copy.project.id`.

**B. New pure helper for import, also in duplicate.ts** (so App.tsx changes by a few lines and the logic is unit-tested):
```ts
/** The project an imported archive becomes: new project and entry ids, " (recovered)" title, revision 1. */
export function recoveredProject(archived: Project): Project {
  return {
    ...renewEntryIds(archived, crypto.randomUUID()),
    revision: 1,
    title: archived.title + " (recovered)",
    updatedAt: new Date().toISOString(),
  };
}
```
It keeps `createdAt` from the archive, as today.

**C. `importProject` (App.tsx 1711-1725).** Replace only the object literal (lines 1715-1721) with `const imported: Project = recoveredProject(p);` and add one new import line next to the other `./organization/...` imports (App.tsx about 62-63): `import { recoveredProject } from "./organization/duplicate";` (App.tsx does not import that module today). `now` is still used elsewhere in App.tsx; leave its import. Pass the same `imported` object to `storage.createProjectWithAssets`, `queue.open` and `enter`, as today. `readProjectArchive` stays unchanged; `src/projectArchive.ts` is not a T483 path. App.tsx is shared, so use small Edit-tool regions only.

Keep the Writer key `project.id + ":" + entry.id + ":" + editorEpoch` and every `current.current?.id !== project.id` guard from T478. They stay as defence in depth, and copies made before this fix still share ids.

## 3. Tests to write first (src/organization/duplicate.test.ts)

**Fail first:**
1. Change the existing assertion at duplicate.test.ts:132 (find it by its text) from `expect(copy.project.entries).toEqual(project.entries)` to: ids differ entry by entry, while `title`, `content`, `text` and `kind` are equal entry by entry. Run it on the current code and record the failure message (ids are equal today). That is the fail-first evidence. Change the assertion, not the code, to make it fail.
2. Then add the tests below, and only then the code.

**Fixture** (one builder in the test file): `newProject("Draft")` plus:
- a second section;
- a fragment whose `origin.sectionId` = section 1, plus a second fragment whose `origin.sectionId` = a random UUID that names no entry ("deleted");
- fragment `uses` = `[{projectId: project.id, sectionId: <section 2>, date}, {projectId: <other uuid>, sectionId: <uuid of no entry>, date}]`;
- one annotation on section 1 with an `anchor`, and one on the fragment;
- `documentSettings: { frontMatterEnd: <section 2 id> }`;
- `groups: [{id: "g1", title: "Notes"}]`, with section 2 `group: "g1"`;
- a footnote in `research.footnotes` referenced by a `footnoteReference` in section 1;
- unknown fields: `(project as any).futureField = { keep: 1 }` and `(entry as any).futureEntryField = "keep"`.

Exact literals so the copy passes `validateProject` (copy them from duplicate.test.ts 42-76, which already validates):
- Section 1 `content`: `{ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "quoted text" }, { type: "footnoteReference", attrs: { id: "note-1" } }] }] }`; `research.footnotes = [{ id: "note-1", text: "A note" }]`.
- Annotation: `{ id: "comment-1", entryId: <section 1 id>, quote: "quoted", text: "Comment", resolved: false, createdAt: "2026-01-01T00:00:00.000Z", kind: "comment", anchor: { version: 1, from: 1, to: 7, entryRevision: 1, prefix: "", suffix: ".", status: "attached" } }`. An attached anchor needs a non-empty `quote` and `to > from` (model.ts:271-276, 452-462). The fragment's annotation is the same with `id: "comment-2"`.
- Fragments: build as in duplicate.test.ts 19-28 (`{...base.entries[0], id: crypto.randomUUID(), title, kind: "fragment", content: emptyDoc(), text: ""}`), then set `origin: { sectionId: <id>, sectionTitle: "Chapter", from: 1, to: 5, context: "", removedAt: "2026-01-01T00:00:00.000Z" }` and `uses` as above with `date: "2026-01-01T00:00:00.000Z"`.
- Sections: section 2 is another `{...base.entries[0], id: crypto.randomUUID(), title: "Two", group: "g1"}`. Set `order = [section1.id, section2.id]` (fragments never go in `order`) and `entries = [section1, section2, fragment1, fragment2]`.

Do not put an entry id inside link hrefs or text in this fixture, so test 4 below stays exact.

**Tests for `renewEntryIds(project, newId)`:**
1. Every entry id is a new UUID matching `/^[0-9a-f-]{36}$/`, differs from its original, and the ids are unique. Entries keep their array position (`copy.entries[i]` is `project.entries[i]` renewed).
2. `order` equals `project.order` mapped through position (`oldId -> copy.entries[project.entries.findIndex(e => e.id === oldId)].id`).
3. Annotations: `entryId` is remapped. `id`, `anchor`, `quote` and `text` are unchanged.
4. **No leftover ids:** for every old entry id, `JSON.stringify(copy).includes(oldId)` is false.
5. Fragment `origin.sectionId` is remapped, and the "deleted" one is unchanged.
6. `uses`: the in-project use gets `projectId === newId` and the new section id, and the foreign use is byte-identical.
7. `documentSettings.frontMatterEnd` is the new id of section 2. Also, a project whose `frontMatterEnd` names no entry keeps it as is.
8. `entries[...].group === "g1"` and `groups` are unchanged. The footnote ids and every entry's `content` are `toEqual` the original's.
9. `futureField` and `futureEntryField` survive with equal values.
10. `copy.id === newId`. Then `validateProject(copy)` does not throw. Call it on the COPY only, never on the original (it changes its argument). Each test builds its own fixture, so order between tests does not matter. If test 10 fails, fix the fixture to the literals given above; never delete the test.
11. **Original unchanged, byte for byte:** `const before = JSON.stringify(project);` then deep-freeze `project` (a small recursive `Object.freeze` helper in the test file), call `renewEntryIds`, and `expect(JSON.stringify(project)).toBe(before)`. Vitest modules are strict mode, so a write to a frozen object throws.

**Tests for `duplicateProject` / `duplicateProjectWithAssets`:**
12. The same "original unchanged" check (freeze + JSON) through `duplicateProject`, and through `duplicateProjectWithAssets` with fake `api` functions. Capture the project handed to `createProjectWithAssets`: its entry ids are all new, and `readPdf` and `readPageCopy` were called with the ORIGINAL project id. The existing tests at 186-338 already fake this api; copy their shape.

**Tests for `recoveredProject`:**
13. New project id; title `X (recovered)`; `revision === 1`; `createdAt` kept; all entry ids new; the archived object is unchanged (freeze + JSON).
14. Calling it twice on the same archive gives two projects with disjoint entry-id sets. This is importing the same file twice.

**Commands** (the implementer runs these; this scoping task ran none):
- `npx vitest run src/organization/duplicate.test.ts src/projectArchive.test.ts src/model.test.ts src/adversarial-wp3-fragments.test.ts src/storage.test.ts src/betaDurability.test.ts`, then `npx tsc -b`. (I grepped them: none asserts shared ids through `duplicateProject` or `importProject`. betaDurability.test.ts:142 builds its own import object and is unaffected.)
- Browser specs for the batch run (not after every repair, per AGENTS.md): `tests/my-duplicate-editor.spec.ts`, `tests/my-duplicate.spec.ts`, `tests/projects-screen.spec.ts`, `tests/comments.spec.ts`, `tests/fragments-panel.spec.ts`, `tests/split-view.spec.ts`, `tests/my-split-merge.spec.ts`, `tests/writing.spec.ts`.
  - **COORDINATOR ACTION: register tests/my-duplicate-editor.spec.ts to T483.** All 3 of its cases get their shared-id pair through the Duplicate menu (`duplicateAndOpenCopy`). After T483 the copy has fresh ids, so the cases would pass even with the T478 Writer key and project-id guards removed: the spec stops guarding them. Those guards still protect copies already on disk (Owner Question 1 (a)). Change needed:
    - Make the shared-id pair by seeding, not by Duplicate. After `page.goto("/")`, write two projects with IDENTICAL entry ids into `localStorage["folio.preview.project.<id>"]` with `page.evaluate`, then reload, the way tests/my-duplicate.spec.ts:82-105 seeds projects. Use full valid entries with `order` = the section ids.
    - Then open both as tabs and run the same three cases.
    - Update the header comment (lines 4-6).
    - Fail-first: with one guard removed (for example the `current.current?.id !== project.id` line in onEdit) or the Writer key reverted to `entry.id + ":" + editorEpoch`, the reseeded case 1 or case 3 must fail. Record it, then restore.
- **Gap:** no browser spec drives `#import-project-json` end to end (projects-screen.spec.ts:296-306 only checks it is attached). If the coordinator wants one, register `tests/my-fresh-ids.spec.ts` to T483. The test would:
  1. make project Alpha with a comment on section 1;
  2. export it, or write an archive JSON straight into `setInputFiles`;
  3. import it while Alpha exists;
  4. read both projects from `folio.preview.project.*`, and expect the entry-id sets to be disjoint, the comment's entryId to be in the copy's order, and Alpha's stored JSON to be byte-identical to before.
  Without it, the import path is covered only by unit tests of `recoveredProject` plus the one-line call site.
- No Rust change, so no cargo tests are needed. No native run is needed: the create path (`create_project_with_assets`) is unchanged and only the ids differ. Browser results do not prove native persistence; say so in MY21g.md.

## 4. Risk to saved writing, and owner questions

**Risk assessment.** Neither path ever writes to the original project. Duplicate reads it from storage and writes a NEW project; import writes a NEW project. The remap works on a `structuredClone`. Test 11 proves the original is unchanged, and the native create refuses an existing folder. The remaining risk is only in the NEW copy: a reference the remap misses would show a comment as on no section (CommentsPanel looks entries up by entryId), lose a fragment's use count, or, the worst case, silently change the copy's front-matter page numbering on export. Test 4 (no leftover ids) and test 7 cover these for every field known today. I see nothing that needs the owner before T483 starts.

**OWNER QUESTION 1 -- copies already on disk.** Duplicates made in wave 2, and archives imported before this fix, still share section ids with their originals.
- (a) Leave them. The T478 Writer key and project-id guards make shared ids safe. **Recommended:** no saved project is rewritten.
- (b) A one-time migration that renews ids in any project whose ids collide with another's. It rewrites saved writing, needs a safety snapshot per project, and must touch every project. I recommend against it unless a new shared-id bug appears.

**OWNER QUESTION 2 (low stakes) -- links inside a copy.** A `personalword://` link pasted into a section's text names the original project, so in the copy it opens the original. Today's behaviour is the same.
- (a) Leave as is. **Recommended:** document text and links are never rewritten.
- (b) Rewrite such links in the copy to point at the copy. That would change user text, which AGENTS.md is wary of.

Not a question, a follow-up: footnote ids (and annotation ids) also stay shared between a project and its copy. They are not section ids and are project-scoped. Renew them in a separate task only if a footnote bug that depends on shared ids appears. `duplicateEntry` (duplicate.ts:18-45) already shows how to renew footnote ids.

Unrelated issue I found (not this task): a custom template stores `documentSettings.frontMatterEnd` (templates/templateFile.ts:54) while new-from-template mints new entry ids. A project made from such a template may get a `frontMatterEnd` that names no section. Worth a separate check.

## 5. What a Haiku implementer will get wrong (checklist for the reviewer)

1. Remapping `Entry.group`, `groups[].id` or `sidebarOrder` as if they were section ids. They are header ids: leave them.
2. Renewing sections only. Renew every entry, fragments included, with ONE map.
3. Remapping `uses[].sectionId` without `projectId` (or the reverse), or testing `projectId === oldProjectId`. Use the rule in 1A row 5.
4. Using `map.get(x)!` on `origin.sectionId`, `annotations[].entryId` or `frontMatterEnd`. These may name a deleted section. Use `?? x`.
5. Rebuilding entries or the project with a list of named fields, which drops unknown fields. Start from `structuredClone` and reassign only the 6 fields.
6. Mutating the argument, for example `project.entries.forEach((e) => e.id = ...)` before cloning, or calling `validateProject(project)` on the original. Clone first. Validate only the copy, in tests.
7. Changing `readPdf(project.id, ...)` and `readPageCopy(project.id, ...)` in `duplicateProjectWithAssets` to the copy's id. They must read from the original.
8. Rewriting text or link hrefs in `content`, or renewing footnote ids. Both are out of scope.
9. "Fixing" the failing `toEqual(project.entries)` test by loosening it to nothing. Replace it with the per-field equality plus id-differs assertion from section 3.
10. Editing src/projectArchive.ts (not a T483 path), or tests/my-duplicate-editor.spec.ts unless the coordinator has registered it (section 3). The remap for import belongs in `recoveredProject` (duplicate.ts) and is called from App.tsx.
11. Removing the T478 guards or the Writer key "because ids are unique now". Keep them.
