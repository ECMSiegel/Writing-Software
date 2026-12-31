/**
 * A project saved by version 0.8.0 must open, save and open again with nothing lost, on every branch.
 *
 * tests/fixtures/saved-0.8.0.json was written once by 0.8.0's own code (tag v0.8.0: its save queue, its storage and the
 * browser preview's store), and is NEVER changed. The Mac store of 0.8.0 was given the same file and returned it whole.
 * When this test fails, the code is wrong, not the file. A new field needs a test of its own. All the text is made up.
 *
 * The file holds every field 0.8.0's types have: Project, Entry, Source, SourceCreator, ResearchNote, Footnote (ApaMove
 * too), ResearchPdf, PdfHighlight, ResearchData, DocumentSettings (each away from its default), PageLayout, goals, Annotation,
 * CommentAnchor; and every node and mark of its editor. Left out, because one project or field holds one value at a time:
 *  - the other values of a choice (Chicago style, notes at the foot, the continuous view, source kinds chapter, report,
 *    interview and other, comment status "ambiguous");
 *  - a missing optional field, which is what the older fixtures have.
 * Not in it, because 0.8.0 keeps them beside the project and not in it: folders and pins (library.json), snapshots and
 * history, the bytes of pictures and PDFs, and the settings of the app itself.
 *
 * What this does not prove: the Mac's SQLite store (its twin is `a_project_saved_by_0_8_0_survives_the_store` in
 * src-tauri/src/store.rs) and the website's store in the browser's database (storeHomes/web).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { getSchema } from "@tiptap/core";
import { createPendingPageCopy, fromBase64 } from "./assets/assets";
import { documentExtensions } from "./editor/extensions";
import { validateProject, type Project } from "./model";
import { SaveQueue } from "./save-queue";
import { setDesktopForTesting, storage } from "./storage";
import { fakeIndexedDB } from "./test/browserFakes";
import { memoryStorage } from "./test/memoryStorage";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false, invoke: vi.fn() }));

const read = (name: string) => JSON.parse(readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url), "utf8"));
/** A fresh copy each time: checking a project may clean it in place, and what it is compared with must be the file. */
const saved = (): Project => read("saved-0.8.0.json");

/** The two files the store asks for before it saves: the picture, and the page kept with a source. */
async function stageFiles(id: string) {
  const picture = read("beta-synthetic-project.json").assets[0];
  await storage.stageAssets(id, [
    { id: picture.id, meta: picture.meta, bytes: fromBase64(picture.data) },
    await createPendingPageCopy("<html><body><p>A saved page about lamps.</p></body></html>"),
  ]);
}
/** The app's own way to the disk and back: the save queue, then what an opening does. */
const newQueue = () => new SaveQueue((change) => storage.save(change), localStorage, () => {});
async function reopen(id: string): Promise<Project> {
  const { project, refusal } = await storage.open(id);
  expect(refusal).toBeUndefined();
  return newQueue().open(id, project)!;
}
async function saveAndReopen(project: Project): Promise<Project> {
  await stageFiles(project.id);
  const queue = newQueue();
  queue.open(project.id, null);
  queue.enqueue(project);
  await queue.flush();
  // The journal is gone, so what opens is what was saved.
  expect(Object.keys(localStorage).filter((key) => key.startsWith("folio.recovery"))).toEqual([]);
  return reopen(project.id);
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("indexedDB", fakeIndexedDB(new Map()));
  setDesktopForTesting(false);
});

describe("a project saved by 0.8.0", () => {
  it("is valid, and the check changes nothing in it", () => {
    const project = saved();
    expect(() => validateProject(project)).not.toThrow();
    expect(project).toEqual(saved());
  });

  it("is the same after it is saved and opened again", async () => {
    expect(await saveAndReopen(saved())).toEqual(saved());
  });

  it("changes only where the writer wrote", async () => {
    const before = await saveAndReopen(saved());
    const queue = newQueue();
    queue.open(before.id, before);
    const [first, ...others] = before.entries;
    queue.enqueue({ ...before, revision: before.revision + 1, entries: [{ ...first, title: "A new name" }, ...others] });
    await queue.flush();
    const expected = saved();
    expected.revision += 1;
    expected.entries[0].title = "A new name";
    expect(await reopen(before.id)).toEqual(expected);
  });

  it("is the same when it comes back from the recovery journal", () => {
    const queue = new SaveQueue(() => new Promise(() => {}), localStorage, () => {});
    queue.open(saved().id, null);
    queue.enqueue(saved());
    expect(newQueue().open(saved().id, null)).toEqual(saved());
  });

  it("keeps all its writing in the editor", () => {
    const schema = getSchema(documentExtensions());
    // An attribute the editor has gained since may be added; nothing that was there may be missing or different.
    for (const { title, content } of saved().entries)
      expect(schema.nodeFromJSON(content).toJSON(), title).toMatchObject(content);
  });

  it("keeps fields this version does not know, at every level", async () => {
    const later = () => {
      const project = saved();
      const { research, annotations, groups, documentSettings, pageLayout, goals } = project;
      const holders: object[] = [
        project, project.entries[0], project.entries[3].origin!, research!, research!.sources[0], research!.sources[0].creators![0],
        research!.notes[0], research!.footnotes[0], research!.pdfs![0], research!.highlights![0],
        annotations![0], annotations![0].anchor!, groups![0], documentSettings!, pageLayout!, goals!,
      ];
      holders.forEach((holder, i) => Object.assign(holder, { fromALaterVersion: { place: i, list: [1, null, "é"] } }));
      return project;
    };
    expect(JSON.stringify(later()).match(/fromALaterVersion/g)).toHaveLength(16);
    expect(await saveAndReopen(later())).toEqual(later());
  });
});
