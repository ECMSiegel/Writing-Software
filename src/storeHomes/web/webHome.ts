import { type Entry, type Project, type Version, validateProject, words } from "../../model";
import { type Change, type Header, headerOf } from "../../save-queue";
import { isAssetId, sha256Hex, verifyPendingAsset } from "../../assets/assets";
import { type PendingPdf, verifyPendingPdf } from "../../assets/pdf";
import { projectAssetRefs } from "../../assets/refs";
import type { AssetId, PendingAsset } from "../../assets/types";
import { checkCount } from "../../carry/manifest";
import { lacking, neededFiles } from "../../carry/neededFiles";
import type { CompleteBundle, FoundSection, RecoveryCopy, StoreHome, StoredMeta } from "../types";
import { type StoreName, ask, openWebDb, tx, within } from "./idb";
import { readLibrary, writeLibrary } from "./library";
import { requestPersistence } from "../../web/persist";
import { ALREADY_EXISTS_MSG, checkSave, planBlobs, retained } from "./rules";
import { MACHINE } from "../../machineWord";

// The web version: every project lives in this browser's own database. The record layout is in idb.ts.

/** One entry as the project row lists it, in the header's order; its text is in `entries`. */
type EntryLine = {
  id: string;
  kind: Entry["kind"];
  /** The sha-256 of its text. */
  blob: string;
  words: number;
  /** True once `blobs` holds this text too. */
  archived: boolean;
};
type ProjectRow = {
  id: string;
  revision: number;
  savedAt: number;
  writeId: string;
  header: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  wordCount: number;
  sectionCount: number;
  entries: EntryLine[];
  /** When it went to Recently deleted; absent for a live project. Nothing else of it moves. */
  asideAt?: string;
};
type EntryRow = { projectId: string; id: string; data: string };
type BlobRow = { projectId: string; key: string; data: string };
type HistoryRow = { projectId: string; revision: number; savedAt: number; header: string; blobs: string[] };
type SnapshotRow = { projectId: string; id: string; name: string; createdAt: string; header: string; blobs: string[] };
type AssetRow = { projectId: string; id: AssetId; meta: StoredMeta; bytes: Uint8Array };
type KeptRow = { id: string; projectId: string; keptAt: string; text: string };

/** Everything one project owns. Kept recovery copies are not among it: they outlive the project. */
const PROJECT_STORES: StoreName[] = ["projects", "entries", "blobs", "history", "snapshots", "assets"];

const NOT_HERE = "This project is not stored in this browser.";
const INCOMPLETE = "Part of this project's writing is missing from this browser's storage; nothing was changed.";
const UNREADABLE = "Part of this project's writing cannot be read from this browser's storage; nothing was changed.";
const ASIDE =
  "This project is in Recently deleted, so nothing was saved to it. Your writing is kept in the recovery journal. Restore the project to save it.";

/**
 * What this tab is editing from, per project, and its writes since the last one it saw land.
 * Only adoptBase, a committed save and createProject move a base; no read does.
 */
const editingBase = new Map<string, number>();
const attempts = new Map<string, { writeId: string; revision: number }[]>();
const forgetBase = (id: string) => {
  editingBase.delete(id);
  attempts.delete(id);
};

type OnStored = (id: string, made: boolean) => void;
const listeners: OnStored[] = [];
/** Told of every committed save; `made` when it made a project. A listener can never fail a save. */
export const onStored = (tell: OnStored): void => void listeners.push(tell);
const stored = (id: string, made = false): void => {
  for (const tell of listeners)
    try {
      tell(id, made);
    } catch {
      // the writing is stored either way
    }
};

const run = async <T>(stores: StoreName[], mode: "readonly" | "readwrite", fn: (t: IDBTransaction) => Promise<T>) =>
  tx(await openWebDb(), stores, mode, fn);

const rowOf = (t: IDBTransaction, id: string): Promise<ProjectRow | undefined> =>
  ask(t.objectStore("projects").get(id));

/** A stored text; a damaged one is said in plain words and not the browser's. */
function parsed<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch (cause) {
    throw new Error(UNREADABLE, { cause });
  }
}

/** Where a project came from; undefined where its header cannot be read. Only a header that names an origin is parsed. */
function originOf(id: string, headerText: string): string | undefined {
  if (!headerText.includes('"originId"')) return id;
  try {
    return parsed<Header>(headerText).originId ?? id;
  } catch {
    return undefined;
  }
}

function assemble(headerText: string, texts: (string | undefined)[]): Project {
  const { entryIds, ...header } = parsed<Header>(headerText);
  if (texts.length !== entryIds.length || texts.some((text) => text === undefined)) throw new Error(INCOMPLETE);
  return { ...header, entries: texts.map((text) => parsed<Entry>(text!)) };
}

/** The projects that are not in Recently deleted, the latest edit first. */
async function liveRows(t: IDBTransaction): Promise<ProjectRow[]> {
  const rows: ProjectRow[] = await ask(t.objectStore("projects").getAll());
  return rows.filter((row) => !row.asideAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** The stored texts of a project's entries, in the row's order. */
async function entryTexts(t: IDBTransaction, row: ProjectRow): Promise<(string | undefined)[]> {
  const rows: EntryRow[] = await ask(t.objectStore("entries").getAll(within(row.id)));
  const byId = new Map(rows.map((e) => [e.id, e.data]));
  return row.entries.map((e) => byId.get(e.id));
}
/** A project's sections and fragments, the two the Mac searches, each with its words in small letters (ς as σ, the same letter); none where any part of the project cannot be read. */
async function sectionsOf(t: IDBTransaction, row: ProjectRow): Promise<{ id: string; low: string; section: Entry }[]> {
  const texts = await entryTexts(t, row);
  try {
    return assemble(row.header, texts).entries.flatMap((e) =>
      e.kind === "section" || e.kind === "fragment" ? [{ id: e.id, low: lowered(e.text), section: e }] : []);
  } catch {
    return [];
  }
}
const lowered = (text: string) => text.toLowerCase().replaceAll("ς", "σ");
async function blobTexts(t: IDBTransaction, projectId: string, keys: string[]): Promise<(string | undefined)[]> {
  const rows: (BlobRow | undefined)[] = await Promise.all(
    keys.map((key) => ask(t.objectStore("blobs").get([projectId, key]))),
  );
  return rows.map((row) => row?.data);
}

// ---- Before a transaction: checks and hashes, with every await they need ----

type Sent = { id: string; kind: Entry["kind"]; blob: string; words: number; data: string };
type Prepared = { header: Header; headerText: string; entries: Sent[]; images: Set<AssetId>; pageCopies: Set<AssetId> };

const hashed = async (e: Entry): Promise<Sent> => {
  const data = JSON.stringify(e);
  return { id: e.id, kind: e.kind, blob: await sha256Hex(new TextEncoder().encode(data)), words: words(e.text), data };
};

/**
 * Checks the header and the entries that were sent, and makes the texts that are stored. The entries that were not
 * sent passed this when they were; that all of them are there, in a right order, is checked in the transaction.
 */
async function prepare(change: Pick<Change, "header" | "entries">): Promise<Prepared> {
  // Validation cleans unsafe values in place, and the writer's own copy is not ours to change.
  const { header, entries } = structuredClone({ header: change.header, entries: change.entries });
  const { entryIds, order, ...rest } = header;
  if (new Set(entryIds).size !== entryIds.length || entries.some((e) => !entryIds.includes(e.id)))
    throw new Error("Invalid entry; nothing was saved");
  const sent: Project = { ...rest, order: entries.filter((e) => e.kind === "section").map((e) => e.id), entries };
  validateProject(sent);
  const { images, pageCopies } = projectAssetRefs(sent);
  const clean = { ...headerOf(sent), order, entryIds };
  return {
    header: clean,
    headerText: JSON.stringify(clean),
    entries: await Promise.all(sent.entries.map(hashed)),
    images,
    pageCopies,
  };
}

async function checkedFiles(projectId: string, files: (PendingAsset | PendingPdf)[]): Promise<AssetRow[]> {
  for (const file of files)
    if (file.meta?.mime === "application/pdf") await verifyPendingPdf(file as PendingPdf);
    else await verifyPendingAsset(file as PendingAsset);
  // slice: a view would take its whole buffer into the database with it.
  return files.map(({ id, meta, bytes }) => ({ projectId, id, meta, bytes: bytes.slice() }));
}

// ---- Inside a transaction: only database requests are awaited ----

/** A stored file's kind and size, without reading its bytes. */
async function metaOf(t: IDBTransaction, projectId: string, id: string): Promise<StoredMeta | null> {
  const found = await ask(t.objectStore("assets").index("meta").openKeyCursor(within(projectId, id)));
  if (!found) return null;
  const [, , mime, byteLength, width, height] = found.key as [string, string, string, number, number, number];
  return { mime, byteLength, width, height } as StoredMeta;
}

/**
 * Every picture must be there, as in the Mac's store. A saved source page may be missing, as there: a copy of a project
 * that had lost one could not be made, and one that came without it could never be saved. A file that says it has a
 * page and does not hold it is refused by its reader, before it gets here. `imported`: a new project or a file brought
 * in, which has no recovery journal to speak of.
 */
async function requireFiles(t: IDBTransaction, { header, images, pageCopies }: Prepared, imported: boolean): Promise<void> {
  const metas = (ids: Set<AssetId>) => Promise.all([...ids].map((id) => metaOf(t, header.id, id)));
  for (const meta of await metas(images)) {
    if (!meta)
      throw new Error(
        imported
          ? "Nothing was added: a picture this project uses did not come with it. Keep the file. If it came from a backup, use Restore from a backup in Settings > Storage and choose the dated folder it was in."
          : "An image in this edit is missing from the project's storage; nothing was saved. Your recovery journal has been kept.",
      );
    if (meta.mime === "text/html") throw new Error("A saved web page cannot be used as an image.");
    if (meta.mime === "application/pdf") throw new Error("Only PNG and JPEG images are supported");
  }
  for (const meta of await metas(pageCopies))
    if (meta && meta.mime !== "text/html") throw new Error("A source page copy must be stored as HTML.");
}

/** Puts the texts of these entries where history and versions find them. */
async function keepTexts(t: IDBTransaction, projectId: string, lines: EntryLine[]): Promise<void> {
  const rows: (EntryRow | undefined)[] = await Promise.all(
    lines.map((e) => ask(t.objectStore("entries").get([projectId, e.id]))),
  );
  rows.forEach((row, i) => {
    if (!row) throw new Error(INCOMPLETE);
    t.objectStore("blobs").put({ projectId, key: lines[i].blob, data: row.data } satisfies BlobRow);
  });
}

/**
 * Thins the history, then removes the texts that only the removed rows named. At most 50 rows a save, the oldest
 * first: the first save of a new day may have hundreds, and the next saves take the rest.
 */
async function prune(t: IDBTransaction, row: ProjectRow, keys: [string, number, number][]): Promise<void> {
  const keep = retained(keys.map(([, revision, savedAt]) => ({ revision, savedAt })), row.savedAt);
  const old = keys.filter(([, revision]) => !keep.has(revision)).slice(0, 50);
  if (!old.length) return;
  const history = t.objectStore("history");
  const removed: HistoryRow[] = await Promise.all(old.map((key) => ask(history.get(key))));
  for (const key of old) history.delete(key);
  const freed = [...new Set(removed.flatMap((h) => h.blobs))];
  // Asked after the rows above are gone. A name in another project's rows also counts, which only ever keeps more.
  const named = async (store: "history" | "snapshots") => {
    const index = t.objectStore(store).index("blobs");
    const found = await Promise.all(freed.map((blob) => ask(index.getKey(blob))));
    return freed.filter((_, i) => found[i] !== undefined);
  };
  const unused = planBlobs(freed, row.entries.map((e) => e.blob), await named("history"), await named("snapshots"));
  for (const blob of unused) t.objectStore("blobs").delete([row.id, blob]);
}

/**
 * Writes a project's new state over `old` (none: it is new): the old state goes to the history, then the entries, the
 * row and the thinning. Every way a project is written ends here.
 */
async function putState(t: IDBTransaction, old: ProjectRow | undefined, next: Prepared, writeId: string): Promise<void> {
  const { id, revision, entryIds, order, title, createdAt, updatedAt } = next.header;
  const history = t.objectStore("history");
  const keys = old ? ((await ask(history.getAllKeys(within(id)))) as [string, number, number][]) : [];
  let before = old?.entries ?? [];
  if (old && !keys.some(([, saved]) => saved === old.revision)) {
    await keepTexts(t, id, before.filter((e) => !e.archived));
    before = before.map((e) => ({ ...e, archived: true }));
    history.put({
      projectId: id, revision: old.revision, savedAt: old.savedAt, header: old.header, blobs: before.map((e) => e.blob),
    } satisfies HistoryRow);
    keys.push([id, old.revision, old.savedAt]);
  }

  const was = new Map(before.map((e) => [e.id, e]));
  const lines = new Map(was);
  for (const { data, ...line } of next.entries) {
    const same = was.get(line.id);
    lines.set(line.id, { ...line, archived: same?.blob === line.blob && same.archived });
    t.objectStore("entries").put({ projectId: id, id: line.id, data } satisfies EntryRow);
  }
  const entries = entryIds.flatMap((entryId) => lines.get(entryId) ?? []);
  if (entries.length !== entryIds.length)
    throw new Error("Project is missing sections or fragments; nothing was saved");
  const sections = entries.filter((e) => e.kind === "section");
  const ordered = new Set(order);
  if (ordered.size !== order.length || order.length !== sections.length || sections.some((e) => !ordered.has(e.id)))
    throw new Error("Section order is inconsistent; nothing was saved");
  const present = new Set(entryIds);
  for (const e of before) if (!present.has(e.id)) t.objectStore("entries").delete([id, e.id]);

  const row: ProjectRow = {
    id, revision, savedAt: Math.floor(Date.now() / 1000), writeId, header: next.headerText, title, createdAt, updatedAt,
    wordCount: sections.reduce((sum, e) => sum + e.words, 0), sectionCount: sections.length, entries,
    // A project stays where it is, whatever is written into it.
    ...(old?.asideAt && { asideAt: old.asideAt }),
  };
  t.objectStore("projects").put(row);
  await prune(t, row, keys);
}

/** One save, whole or not at all. */
async function commit(change: Change, files: AssetRow[], createOnly: boolean): Promise<void> {
  const next = await prepare(change);
  const { id, revision } = next.header;
  const attempt = { writeId: crypto.randomUUID(), revision };
  attempts.set(id, [...(attempts.get(id) ?? []), attempt]);
  await run(PROJECT_STORES, "readwrite", async (t) => {
    const old = await rowOf(t, id);
    const stored: (EntryRow | undefined)[] = old
      ? await Promise.all(next.entries.map((e) => ask(t.objectStore("entries").get([id, e.id]))))
      : [];
    const answer = checkSave({
      stored: old
        ? {
            revision: old.revision,
            headerText: old.header,
            entryTexts: Object.fromEntries(stored.flatMap((e) => (e ? [[e.id, e.data]] : []))),
            writeId: old.writeId,
          }
        : null,
      sent: { revision, headerText: next.headerText, entryTexts: Object.fromEntries(next.entries.map((e) => [e.id, e.data])) },
      baseRevision: change.baseRevision,
      editingBase: editingBase.get(id) ?? null,
      attempts: attempts.get(id) ?? [],
      createOnly,
    });
    // An earlier unclear save that did land stays true whatever becomes of this one.
    if (answer.editingBase !== null) editingBase.set(id, answer.editingBase);
    // Before the refusals below: the tab that set it aside has no base, and would be told something else.
    if (old?.asideAt && !createOnly) throw new Error(ASIDE);
    if (answer.action === "refuse") throw new Error(answer.message);
    if (answer.action === "noop") return;
    for (const file of files) t.objectStore("assets").put(file);
    await requireFiles(t, next, createOnly);
    await putState(t, old, next, attempt.writeId);
  });
  editingBase.set(id, revision);
  // One sent after this one is still unclear.
  const sent = attempts.get(id) ?? [];
  attempts.set(id, sent.slice(sent.indexOf(attempt) + 1));
  stored(id, createOnly);
}

/** Reads one project; it changes nothing, the editing base included. */
async function readProject(id: string): Promise<Project | null> {
  const found = await run(["projects", "entries"], "readonly", async (t) => {
    const row = await rowOf(t, id);
    return row && { header: row.header, texts: await entryTexts(t, row) };
  });
  return found ? assemble(found.header, found.texts) : null;
}

const newestFirst = <T extends { createdAt: string }>(rows: T[]): T[] =>
  rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

function browserName(): string {
  const agent = navigator.userAgent;
  if (/Edg\//.test(agent)) return "Microsoft Edge";
  if (/Firefox\//.test(agent)) return "Firefox";
  if (/Chrome\//.test(agent)) return "Chrome";
  if (/Safari\//.test(agent)) return "Safari";
  return "this browser";
}

/** Everything one project owns goes. */
function erase(t: IDBTransaction, id: string): void {
  t.objectStore("projects").delete(id);
  for (const store of PROJECT_STORES) if (store !== "projects") t.objectStore(store).delete(within(id));
}

/** Puts a project into Recently deleted or takes it out: only the mark changes. The first date stays. */
const setMark = (id: string, asideAt: string | null) =>
  run(["projects"], "readwrite", async (t) => {
    const row = await rowOf(t, id);
    if (!row) throw new Error(NOT_HERE);
    if (asideAt) row.asideAt ??= asideAt;
    else delete row.asideAt;
    t.objectStore("projects").put(row);
  });

// ---- import-complete: a complete project file, in one transaction ----
const MOVED = "This project changed while the file was being brought in. Nothing was replaced.";

async function importComplete(bundle: CompleteBundle): Promise<{ revision: number }> {
  const { mode, project, versions, files } = bundle;
  const needed = neededFiles(bundle);
  // Every check and hash first: a transaction waits for nothing but the database.
  const next = await prepare({ header: headerOf(project), entries: project.entries });
  const { id, revision } = next.header;
  const kept = await Promise.all(versions.map(async ({ key, name, createdAt, project: old }) => ({
    row: { projectId: id, id: key, name, createdAt, header: JSON.stringify(headerOf(old)) },
    texts: await Promise.all(old.entries.map(hashed)),
  })));
  const rows = await checkedFiles(id, files);
  await run(PROJECT_STORES, "readwrite", async (t) => {
    const old = await rowOf(t, id);
    if (mode.kind === "create") {
      if (old) throw new Error(ALREADY_EXISTS_MSG);
    } else if (!old || old.asideAt || old.revision !== mode.expectRevision || revision !== old.revision + 1)
      throw new Error(MOVED);
    // What is not brought must be here already, which for a new project nothing is.
    const here = await Promise.all(needed.map((file) => metaOf(t, id, file)));
    const absent = needed.filter((_, i) => !here[i]);
    if (absent.length) throw new Error(lacking(absent));
    for (const row of rows) t.objectStore("assets").put(row);
    await requireFiles(t, next, true);
    await putState(t, old, next, crypto.randomUUID());
    const put = new Set<string>(); // versions share most of their texts
    for (const { row, texts } of kept) {
      for (const { blob, data } of texts)
        if (!put.has(blob)) {
          put.add(blob);
          t.objectStore("blobs").put({ projectId: id, key: blob, data } satisfies BlobRow);
        }
      t.objectStore("snapshots").put({ ...row, blobs: texts.map((e) => e.blob) } satisfies SnapshotRow);
    }
  });
  stored(id, mode.kind === "create");
  // No editing base: opening the project takes one.
  return { revision };
}

export const webHome: StoreHome = {
  kind: "web",
  readLibrary,
  writeLibrary,
  async list() {
    const projects = (await run(["projects"], "readonly", liveRows))
      .map(({ id, title, createdAt, updatedAt, wordCount, sectionCount, revision, header }) =>
        ({ id, title, createdAt, updatedAt, wordCount, sectionCount, revision, originId: originOf(id, header) }));
    // Never a "damaged" one: that row's Set aside button calls delete, which erases here.
    return { projects, damaged: [] };
  },
  /** One transaction, so all of it is of one moment. Every save, from any tab, gives a project a new writeId. */
  findSections: (needle, limit, kept, stop) => run(["projects", "entries"], "readonly", async (t) => {
    const wordsIn = async (row: ProjectRow): Promise<{ id: string; low: string; section?: Entry }[]> => {
      const known = kept.get(row.id);
      if (known?.writeId === row.writeId) return known.sections;
      const sections = await sectionsOf(t, row);
      kept.set(row.id, { writeId: row.writeId, sections: sections.map(({ id, low }) => ({ id, low })) });
      return sections;
    };
    const textOf = async (projectId: string, id: string) => {
      const { data }: EntryRow = await ask(t.objectStore("entries").get([projectId, id]));
      return parsed<Entry>(data);
    };
    const found: FoundSection[] = [];
    const rows = await liveRows(t);
    // Ten at a time are asked for together: WebKit takes longer over each asking than over the reading.
    for (let at = 0; at < rows.length && found.length < limit && !stop(); at += 10) {
      const near = rows.slice(at, at + 10);
      const words = await Promise.all(near.map(wordsIn));
      for (const [i, { id: projectId, title: projectTitle }] of near.entries()) {
        const hits = words[i].filter(({ low }) => low.includes(lowered(needle))).slice(0, limit - found.length);
        for (const section of await Promise.all(hits.map((hit) => hit.section ?? textOf(projectId, hit.id))))
          found.push({ projectId, projectTitle, section });
      }
    }
    return found;
  }),
  loadRaw: readProject,
  rawProject: readProject,
  adoptBase(id, revision) {
    editingBase.set(id, revision);
    attempts.delete(id);
  },
  async save(change) {
    await commit(change, [], false);
    // Not awaited: the save is done, and the browser may take its time to answer.
    void requestPersistence();
  },
  /** Erases the project and everything it owns. Kept recovery copies stay. */
  async delete(id) {
    await run(PROJECT_STORES, "readwrite", async (t) => erase(t, id));
    forgetBase(id);
  },
  async snapshot(id, name) {
    if (!name.trim()) throw new Error("Give this snapshot a name.");
    const key = crypto.randomUUID();
    await run(["projects", "entries", "blobs", "snapshots"], "readwrite", async (t) => {
      const row = await rowOf(t, id);
      if (!row) throw new Error(NOT_HERE);
      validateProject(assemble(row.header, await entryTexts(t, row)));
      await keepTexts(t, id, row.entries.filter((e) => !e.archived));
      t.objectStore("snapshots").put({
        projectId: id, id: key, name, createdAt: new Date().toISOString(), header: row.header,
        blobs: row.entries.map((e) => e.blob),
      } satisfies SnapshotRow);
    });
    stored(id);
    return key;
  },
  async snapshotStored(id, name, old) {
    const key = crypto.randomUUID();
    const texts = await Promise.all(old.entries.map(hashed));
    await run(["projects", "blobs", "snapshots"], "readwrite", async (t) => {
      if (!(await rowOf(t, id))) throw new Error(NOT_HERE);
      for (const { blob, data } of texts)
        t.objectStore("blobs").put({ projectId: id, key: blob, data } satisfies BlobRow);
      t.objectStore("snapshots").put({
        projectId: id, id: key, name, createdAt: new Date().toISOString(), header: JSON.stringify(headerOf(old)),
        blobs: texts.map((e) => e.blob),
      } satisfies SnapshotRow);
    });
    stored(id);
    return key;
  },
  async versions(id, history) {
    if (history) {
      const keys = await run(["history"], "readonly", (t) => ask(t.objectStore("history").getAllKeys(within(id))));
      return (keys as [string, number, number][]).reverse().map(([, revision, savedAt]) => ({
        id: String(revision),
        name: "Automatic recovery",
        createdAt: new Date(savedAt * 1000).toISOString(),
      }));
    }
    const rows: SnapshotRow[] = await run(["snapshots"], "readonly", (t) =>
      ask(t.objectStore("snapshots").getAll(within(id))));
    return newestFirst(rows).map(({ id: key, name, createdAt }): Version => ({ id: key, name, createdAt }));
  },
  async version(id, key, history) {
    const found = await run(["history", "snapshots", "blobs"], "readonly", async (t) => {
      const row: HistoryRow | SnapshotRow | undefined = history
        ? await ask(t.objectStore("history").get(within(id, Number(key) || 0)))
        : await ask(t.objectStore("snapshots").get([id, key]));
      return row && { header: row.header, texts: await blobTexts(t, id, row.blobs) };
    });
    if (!found) throw new Error("Version not found");
    return assemble(found.header, found.texts);
  },
  async path() {
    return `Kept by ${browserName()}, on this ${MACHINE} only.`;
  },
  async flushMirrors() {},
  async stageAssets(projectId, assets) {
    const rows = await checkedFiles(projectId, assets);
    await run(["assets"], "readwrite", async (t) => {
      for (const row of rows) t.objectStore("assets").put(row);
    });
    return rows.map((row) => row.meta);
  },
  async readAsset(projectId, id) {
    if (!isAssetId(id)) throw new Error("Invalid image identifier");
    const row: AssetRow | undefined = await run(["assets"], "readonly", (t) =>
      ask(t.objectStore("assets").get([projectId, id])));
    return row ? { bytes: row.bytes, meta: row.meta, recorded: true } : null;
  },
  assetMeta: (projectId, id) => run(["assets"], "readonly", (t) => metaOf(t, projectId, id)),
  async createProject(project, assets) {
    const files = await checkedFiles(project.id, assets);
    await commit({ header: headerOf(project), entries: project.entries, baseRevision: null }, files, true);
  },
  importComplete,
  /** Never in localStorage, which a full journal may have filled. */
  async keepRecoveryCopy(copy) {
    const { projectId, keptAt } = copy;
    const row: KeptRow = { id: crypto.randomUUID(), projectId, keptAt, text: JSON.stringify(copy) };
    await run(["setAsideJournals"], "readwrite", (t) => ask(t.objectStore("setAsideJournals").add(row)));
    const back: KeptRow | undefined = await run(["setAsideJournals"], "readonly", (t) =>
      ask(t.objectStore("setAsideJournals").get(row.id)));
    if (back?.text !== row.text)
      throw new Error("The recovery copy did not read back the same as what was written.");
    return row.id;
  },
  async setAside(id) {
    await setMark(id, new Date().toISOString());
    forgetBase(id);
    return true;
  },
  /** The latest deletion first, as the Mac lists them. */
  async listAside() {
    const rows: ProjectRow[] = await run(["projects"], "readonly", (t) => ask(t.objectStore("projects").getAll()));
    const items = rows
      .flatMap(({ id, title, asideAt, wordCount, revision }) =>
        asideAt ? [{ id, title, deletedAt: asideAt, wordCount, revision }] : [])
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt) || a.title.localeCompare(b.title));
    return { items, unreadable: 0 };
  },
  async restoreAside(id) {
    await setMark(id, null);
    stored(id);
  },
  /** Erases, but only what is still in Recently deleted: a list in another tab may be out of date. */
  async purgeAside(id) {
    await run(PROJECT_STORES, "readwrite", async (t) => {
      const row = await rowOf(t, id);
      if (row && !row.asideAt)
        throw new Error("This project is no longer in Recently deleted, so it was not erased.");
      erase(t, id);
    });
    forgetBase(id);
  },
  /** There is no Trash to hand anything to, so nothing leaves on a timer. */
  async sweepAside() {
    return 0;
  },
  /** Newest first. */
  async listKeptCopies() {
    const rows: KeptRow[] = await run(["setAsideJournals"], "readonly", (t) =>
      ask(t.objectStore("setAsideJournals").getAll()));
    return rows
      .sort((a, b) => Date.parse(b.keptAt) - Date.parse(a.keptAt))
      .map((row) => JSON.parse(row.text) as RecoveryCopy);
  },
  /** One transaction, so the writing, the versions and the files belong to one moment. */
  async readWhole(id) {
    const found = await run(["projects", "entries", "blobs", "snapshots", "assets"], "readonly", async (t) => {
      const row = await rowOf(t, id);
      if (!row) return null;
      const snapshots: SnapshotRow[] = await ask(t.objectStore("snapshots").getAll(within(id)));
      checkCount(snapshots.length + 3); // too many for one file: stop before any version's text is read
      const keys = [...new Set(snapshots.flatMap((s) => s.blobs))];
      const texts = await blobTexts(t, id, keys);
      return {
        header: row.header,
        texts: await entryTexts(t, row),
        snapshots,
        blobs: new Map(keys.map((key, i) => [key, texts[i]])),
        files: (await ask(t.objectStore("assets").getAll(within(id)))) as AssetRow[],
      };
    });
    if (!found) return null;
    return {
      project: assemble(found.header, found.texts),
      versions: newestFirst(found.snapshots).map((s) => ({
        key: s.id,
        name: s.name,
        createdAt: s.createdAt,
        project: assemble(s.header, s.blobs.map((blob) => found.blobs.get(blob))),
      })),
      files: found.files.map(({ id: file, meta, bytes }) => ({ id: file, meta, bytes })),
    };
  },
};
