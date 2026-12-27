import { readFileSync, writeFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { editsHeld, registerSaveSource, setGateDomForTesting } from "../app/saveGate";
import { createPendingAsset, createPendingPageCopy } from "../assets/assets";
import { headerOf, journalKey, entryKey, SaveQueue } from "../save-queue";
import { importBody } from "../storeHomes/macHome";
import type { CompleteBundle, StoreHome } from "../storeHomes/types";
import { bringBack, type Question, SAFETY } from "./bringBack";
import { bundleFingerprint, readStoredBundle, type StoredBundle } from "./bundle";
import { AT, P, S1, png, sample } from "./fixtures";
import { mapIds } from "./idmap";
import { packCarryFile } from "./pack";
import { saveCompleteCopy } from "./saveCopy";
import { readSync, writeSync } from "./sync";
import { unpackCarryFile } from "./unpack";

const at = vi.hoisted(() => ({ home: null as unknown }));
vi.mock("../storeHomes/home", () => ({ home: () => at.home }));

/** A small project with a picture, a saved page and a PDF its source lacked, the same every time. */
async function fixed(): Promise<CompleteBundle> {
  const picture = await createPendingAsset(png(8, 20));
  const page = await createPendingPageCopy("<html><body>A saved page</body></html>");
  const project = {
    id: P, title: "Carried", createdAt: AT, updatedAt: AT, revision: 1, order: [S1], originId: "where-it-began",
    entries: [{
      id: S1, kind: "section" as const, title: "One", text: "Words — and “quotes”", updatedAt: AT, origin: null,
      content: { type: "doc", content: [
        { type: "paragraph", content: [{ type: "text", text: "Words — and “quotes”" }] },
        { type: "image", attrs: { assetId: picture.id, alt: "", title: null, width: null, height: null } },
      ] },
    }],
    research: {
      sources: [{ id: "s", kind: "website" as const, title: "A page", authors: [],
        pdf: { assetId: "a".repeat(64), name: "lost.pdf", byteLength: 3 }, snapshot: { assetId: page.id, fetchedAt: AT } }],
      notes: [], footnotes: [],
    },
  };
  return {
    mode: { kind: "create" },
    project,
    versions: [{ key: "55555555-5555-4555-8555-555555555555", name: "First draft", createdAt: AT, project }],
    files: [picture, page],
    allowedMissing: ["a".repeat(64)],
  };
}

describe("the bytes the Mac is sent", () => {
  it("are the ones the Rust test reads", async () => {
    const body = importBody(await fixed());
    if (process.env.WRITE_FIXTURE) writeFileSync("tests/fixtures/import-body.bin", body);
    expect(Buffer.from(body).equals(readFileSync("tests/fixtures/import-body.bin"))).toBe(true);
  });
});

// ---- what the writer is asked, and what Replace checks again before it writes ----

/** A home in memory that holds whole projects, as far as bringing a file back looks. */
function memoryHome(kind: StoreHome["kind"], projects: Map<string, StoredBundle>) {
  const of = (id: string) => projects.get(id)!;
  return {
    kind,
    list: vi.fn(async () => ({
      projects: [...projects.values()].map(({ project }) => ({ id: project.id, title: project.title, updatedAt: AT })),
      damaged: [],
    })),
    loadRaw: vi.fn(async (id: string) => structuredClone(projects.get(id)?.project ?? null)),
    versions: vi.fn(async (id: string) => of(id).versions.map((v) => ({ id: v.key, name: v.name, createdAt: v.createdAt }))),
    version: vi.fn(async (id: string, key: string) => structuredClone(of(id).versions.find((v) => v.key === key)!.project)),
    readAsset: vi.fn(async (id: string, file: string) => of(id).files.find((f) => f.id === file) ?? null),
    snapshot: vi.fn(async (id: string, name: string) => {
      const key = crypto.randomUUID();
      of(id).versions.unshift({ key, name, createdAt: new Date().toISOString(), project: structuredClone(of(id).project) });
      return key;
    }),
    importComplete: vi.fn(async (bundle: CompleteBundle) => ({ revision: bundle.project.revision })),
  };
}

describe("bringing a file back", () => {
  // Not the fixtures' P: its repeated digit lays one of their entry ids over into another.
  const HERE = "5f0c2b8e-9a41-4d7e-8b12-c3d4e5f60718";
  let mine: StoredBundle;
  let fromThere: Uint8Array;
  let kept: Map<string, string>;
  let here: ReturnType<typeof memoryHome>;
  let question: Question | null;
  const told: string[] = [];
  const open = vi.fn(async (_id: string) => {});
  const ui = { ask: (q: Question) => void (question = q), tell: (text: string) => void told.push(text) };
  const bring = (bytes = fromThere) => bringBack(new File([bytes.slice()], "Book.pwproject"), open, ui);
  const offered = () => question?.actions.map((a) => a.label);
  /** The app with this project in a tab, on screen or not. What was stored of the tabs is an older list. */
  const openInTab = () => void (closeTabs = registerSaveSource({
    queue: { settled: async () => ({ ok: true, revisions: {} }) }, open: () => [{ id: HERE, title: "Book" }],
  }));
  let closeTabs = () => {};
  const press = (label: string) => question!.actions.find((a) => a.label === label)!.run();
  const writes = () => here.importComplete.mock.calls.length;
  /** A file another machine made from `base`'s file, after a letter was typed there. */
  async function typedThere(base: StoredBundle, more: (b: StoredBundle) => void = () => {}) {
    const file = await unpackCarryFile(await packCarryFile(base, {}));
    const made = mapIds(file, { mode: "both", title: "Book" });
    const there: StoredBundle = { project: made.project, versions: made.versions, files: made.files, missing: file.missing };
    there.project.entries[0].text += "x";
    more(there);
    return packCarryFile(there, { basedOn: file.fingerprint });
  }

  beforeAll(async () => {
    const bundle = await sample();
    // Ids as a real project has them: the sample's own repeat one digit and lay over into each other.
    const made = mapIds(await unpackCarryFile(await packCarryFile(bundle, {})), { mode: "both", title: "Book" });
    mine = { project: { ...made.project, id: HERE, originId: HERE }, versions: made.versions.map((v) => ({ ...v, project: { ...v.project, id: HERE, originId: HERE } })), files: made.files, missing: [] };
    for (const each of [mine.project, mine.versions[0].project])
      for (const use of each.entries.flatMap((e) => e.uses ?? []))
        if (use.projectId === made.project.id) use.projectId = HERE;
  });
  beforeEach(async () => {
    kept = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
      keys: () => [...kept.keys()],
    });
    setGateDomForTesting({ root: () => null, active: () => null, selection: () => () => {}, listen: () => () => {} });
    here = memoryHome("web", new Map([[HERE, structuredClone(mine)]]));
    at.home = here;
    question = null;
    told.length = 0;
    open.mockClear();
    writeSync(HERE, { originId: HERE, revision: mine.project.revision });
    fromThere = await typedThere(mine);
  });
  afterEach(() => {
    closeTabs();
    setGateDomForTesting(null);
    vi.unstubAllGlobals();
  });

  // The order after Cancel: the filled button stands last.
  it("offers Replace and Keep both for the newer writing", async () => {
    await bring();
    expect(question!.title).toBe("Book");
    expect(offered()).toEqual(["Replace", "Keep both"]);
    expect(question!.body).toContain("Replace puts it in place of what is here, which stays in History.");
    expect(writes()).toBe(0);
  });

  it("replaces after the safety copy, under this project's ids, and remembers the file", async () => {
    await bring();
    await press("Replace");
    const [bundle] = here.importComplete.mock.calls[0];
    expect(bundle.mode).toEqual({ kind: "replace", expectRevision: mine.project.revision });
    expect(bundle.project.id).toBe(HERE);
    expect(bundle.project.entries.map((e) => e.id)).toEqual(mine.project.entries.map((e) => e.id));
    expect(here.snapshot.mock.invocationCallOrder[0]).toBeLessThan(here.importComplete.mock.invocationCallOrder[0]);
    expect(here.snapshot).toHaveBeenCalledWith(HERE, SAFETY);
    // The file's version is here already, so it is not written a second time.
    expect(bundle.versions).toEqual([]);
    expect(readSync(HERE)).toEqual({ originId: HERE, revision: mine.project.revision + 1, receivedFp: (await unpackCarryFile(fromThere)).fingerprint, asReceived: mine.project.revision + 1 });
    expect(open).toHaveBeenCalledWith(HERE);
    expect(told).toEqual([`Replaced Book with the newer copy. What was here is kept in History as “${SAFETY}”.`]);
  });

  const stored = () => here.loadRaw.getMockImplementation()!;
  const moveOn = () => {
    const read = stored();
    here.loadRaw.mockImplementation(async (id) => ({ ...(await read(id))!, revision: mine.project.revision + 1 }));
  };
  it.each<[string, () => void]>([
    ["it was saved since", moveOn],
    ["a journal was left", () => kept.set(journalKey(HERE), "{}")],
    ["a journaled section was left without a header", () => kept.set(entryKey(HERE, S1), "{}")],
    ["a journaled section was left with an empty header", () => void kept.set(journalKey(HERE), "").set(entryKey(HERE, S1), "{}")],
    ["it was opened in a tab", openInTab],
  ])("stops before the safety copy when %s", async (_why, happen) => {
    await bring();
    happen();
    await expect(press("Replace")).rejects.toThrow("The project here changed, so it was not replaced.");
    expect(here.snapshot).not.toHaveBeenCalled();
    expect(writes()).toBe(0);
  });

  it.each<[string, () => void]>([
    ["it was saved", moveOn],
    ["a journal was left", () => kept.set(journalKey(HERE), "{}")],
    ["it was opened in a tab", openInTab],
  ])("stops before the write when %s after the safety copy", async (_why, happen) => {
    await bring();
    const read = stored();
    // The first read after the safety copy is the one it is compared with; this happens right after it.
    let reads = 0;
    here.loadRaw.mockImplementation(async (id) => {
      const found = await read(id);
      if (here.snapshot.mock.calls.length && ++reads === 1) happen();
      return found;
    });
    await expect(press("Replace")).rejects.toThrow("The project here changed, so it was not replaced.");
    expect(here.snapshot).toHaveBeenCalled();
    expect(writes()).toBe(0);
    expect(readSync(HERE)).toEqual({ originId: HERE, revision: mine.project.revision });
  });

  it("leaves a journal alone that the queue would take for an old one of its own", async () => {
    const queue = new SaveQueue(async () => {}, localStorage, () => {});
    queue.open(HERE, structuredClone(mine.project));
    const stop = registerSaveSource({ queue, open: () => [] });
    await bring();
    const other = structuredClone(mine.project);
    other.entries[0].text = "Words of another window";
    kept.set(entryKey(HERE, other.entries[0].id) + ".a", JSON.stringify(other.entries[0]));
    kept.set(journalKey(HERE), JSON.stringify({ ...headerOf(other), bodies: { [other.entries[0].id]: "a" } }));
    const left = new Map(kept);
    await expect(press("Replace")).rejects.toThrow("The project here changed, so it was not replaced.");
    stop();
    expect(kept).toEqual(left);
    expect(writes()).toBe(0);
  });

  it("stops when it was saved between the comparison and the safety copy", async () => {
    await bring();
    const snapshot = here.snapshot.getMockImplementation()!;
    here.snapshot.mockImplementation(async (id, name) => {
      const project = await stored()(id);
      moveOn();
      const key = await snapshot(id, name);
      const copy = here.version.getMockImplementation()!;
      here.version.mockImplementation(async (at, k) => (k === key ? { ...project!, revision: project!.revision + 1 } : copy(at, k)));
      return key;
    });
    await expect(press("Replace")).rejects.toThrow("The project here changed, so it was not replaced.");
    expect(writes()).toBe(0);
  });

  it("stops while a letter is being composed", async () => {
    let compose = () => {};
    setGateDomForTesting({ root: () => null, active: () => null, selection: () => () => {},
      listen: (type, heard) => {
        if (type === "compositionstart") compose = () => heard({ isConnected: true }, { key: "", metaKey: false, ctrlKey: false });
        return () => {};
      } });
    await bring();
    compose();
    await expect(press("Replace")).rejects.toThrow("Finish the letter you are typing, then try again.");
    expect(here.snapshot).not.toHaveBeenCalled();
    expect(writes()).toBe(0);
  });

  it("stops while an open project cannot be saved, and lets the page go again", async () => {
    const stop = registerSaveSource({
      queue: { settled: async () => ({ ok: false, problems: [{ id: "x", reason: "pending", title: "Other" }] }) },
      open: () => [],
    });
    await bring();
    await expect(press("Replace")).rejects.toThrow("Nothing was replaced. “Other” has changes that are not saved yet. Open that project's tab, then try again.");
    stop();
    expect(editsHeld()).toBe(false);
    expect(here.snapshot).not.toHaveBeenCalled();
    expect(writes()).toBe(0);
  });

  it.each(["Replace", "Keep both"])("does not offer %s again when it is done and only the opening failed", async (label) => {
    await bring();
    open.mockRejectedValueOnce(new Error("The disk is full."));
    await press(label); // answers, so the dialog closes
    expect(writes()).toBe(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toContain("is among your projects, but it could not be opened: The disk is full.");
    expect(told[0].includes("What was here is kept in History")).toBe(label === "Replace");
  });

  it("stops when the safety copy reads back differently", async () => {
    await bring();
    const copy = here.version.getMockImplementation()!;
    here.version.mockImplementation(async (id, key) => {
      const old = await copy(id, key);
      return here.snapshot.mock.calls.length ? { ...old, title: "Cut short" } : old;
    });
    await expect(press("Replace")).rejects.toThrow("did not read back the same");
    expect(writes()).toBe(0);
  });

  it("says what failed, remembers nothing, and can try again", async () => {
    await bring();
    here.importComplete.mockRejectedValueOnce(new Error("This browser has no room left to save."));
    await expect(press("Replace")).rejects.toThrow("Nothing was replaced. This browser has no room left to save.");
    expect(readSync(HERE)).toEqual({ originId: HERE, revision: mine.project.revision });
    expect(open).not.toHaveBeenCalled();
    // The safety copy stayed. It adds nothing to the writing, so the same file is still offered as newer.
    question = null;
    await bring();
    expect(offered()).toEqual(["Replace", "Keep both"]);
  });

  it("keeps both, as a copy that remembers the file", async () => {
    await bring();
    await press("Keep both");
    const [bundle] = here.importComplete.mock.calls[0];
    expect(bundle.mode).toEqual({ kind: "create" });
    expect(bundle.project.title).toBe("Book copy");
    expect(bundle.project.id).not.toBe(HERE);
    expect(readSync(bundle.project.id)).toEqual({ originId: HERE, revision: 1, receivedFp: (await unpackCarryFile(fromThere)).fingerprint, asReceived: 1 });
    expect(open).toHaveBeenCalledWith(bundle.project.id);
  });

  it("takes a file of no project here as it is, remembers it, opens it and names what it lacked", async () => {
    here = memoryHome("web", new Map());
    at.home = here;
    const lost = mine.files.find((f) => f.meta.mime === "application/pdf")!.id;
    await bring(await packCarryFile({ ...mine, files: mine.files.filter((f) => f.id !== lost),
      missing: [{ assetId: lost, kind: "pdf", name: "paper.pdf" }] }, {}));
    expect(question).toBeNull();
    const [bundle] = here.importComplete.mock.calls[0];
    expect(bundle.project.title).toBe("Book");
    expect(bundle.allowedMissing).toEqual([lost]);
    expect(readSync(bundle.project.id)!.receivedFp).toMatch(/^fp1:/);
    expect(open).toHaveBeenCalledWith(bundle.project.id);
    expect(told).toEqual(["The project itself lacked: paper.pdf."]);
  });

  it("says so where this is what is here, and offers nothing", async () => {
    const same = await packCarryFile(mine, {});
    await bring(same);
    expect(question).toMatchObject({ body: "You already have this.", actions: [] });
  });

  it.each(["web"] as const)("names every file that the file and the project here both lack, though the two match (%s)", async (kind) => {
    const lost = mine.files.filter((f) => !f.meta.mime.startsWith("image/")).map((f) => f.id);
    const without: StoredBundle = { ...mine, files: mine.files.filter((f) => !lost.includes(f.id)),
      missing: mine.files.filter((f) => lost.includes(f.id)).map((f) => ({ assetId: f.id, kind: f.meta.mime === "text/html" ? "pageCopy" : "pdf", name: "" })) };
    at.home = memoryHome(kind, new Map([[HERE, structuredClone(without)]]));
    await bring(await packCarryFile(without, {}));
    expect(question).toMatchObject({ body: "You already have this.", actions: [] });
    expect(lost.length).toBeGreaterThan(2);
    expect(question!.missing.map((m) => m.assetId).sort()).toEqual([...lost].sort());
    expect(question!.missing.every((m) => m.name)).toBe(true);
  });

  it("says an open tab is in the way, and keeps both only", async () => {
    openInTab();
    await bring();
    expect(offered()).toEqual(["Keep both"]);
    expect(question!.body).toContain("“Book” is open in a tab. Close the tab and open this file again to replace it.");
  });

  it("offers Replace for a tab closed since the list of tabs could last be stored", async () => {
    kept.set("personal-word.tabs", JSON.stringify([{ id: HERE, title: "Book" }]));
    await bring();
    expect(offered()).toEqual(["Replace", "Keep both"]);
  });

  it("keeps both only on the browser preview", async () => {
    at.home = memoryHome("preview", new Map([[HERE, structuredClone(mine)]]));
    await bring();
    expect(offered()).toEqual(["Keep both"]);
  });

  it("keeps both only where History could not be kept joined", async () => {
    await bring(await typedThere(mine, (there) => {
      const gone = there.project.entries[2].id;
      there.project.entries[2] = { ...there.project.entries[2], id: crypto.randomUUID() };
      there.project.order = there.project.order.map((id) => (id === gone ? there.project.entries[2].id : id));
      there.versions = [];
      there.files = there.files.slice(0, 3);
    }));
    expect(offered()).toEqual(["Keep both"]);
  });

  it.each(["Replace", "Keep both"])("says it has the file when it is opened again after %s, until the writing moves on", async (label) => {
    const projects = new Map([[HERE, structuredClone(mine)]]);
    at.home = here = memoryHome("web", projects);
    here.importComplete.mockImplementation(async ({ project, versions, files }: CompleteBundle) => {
      const was = projects.get(project.id);
      projects.set(project.id, { project, versions: [...versions, ...(was?.versions ?? [])], files: [...files, ...(was?.files ?? [])], missing: [] });
      return { revision: project.revision };
    });
    await bring();
    await press(label);
    const [{ project: brought }] = here.importComplete.mock.calls[0];
    question = null;
    await bring();
    expect(question).toMatchObject({ body: "You already have this.", actions: [] });
    // More writing, and a copy of it saved: the record keeps the file's fingerprint, but this is no longer that file.
    const now = projects.get(brought.id)!.project;
    now.entries[0].text += " and more";
    now.revision += 1;
    await saveCompleteCopy({ id: brought.id, title: now.title, record: true },
      { read: readStoredBundle, pack: packCarryFile, save: async () => ({ outcome: "handed" as const }) });
    question = null;
    await bring();
    expect(offered()).toEqual(["Keep both"]);
  });

  it("shows why a file is refused and writes nothing", async () => {
    await bring(new TextEncoder().encode("PK not a zip"));
    expect(told).toHaveLength(1);
    expect(question).toBeNull();
    expect(writes()).toBe(0);
  });

  it("fingerprints what is here as the export does", async () => {
    // The base of every case above: without this, "newer" would never be what they test.
    expect((await unpackCarryFile(fromThere)).manifest.basedOn).toBe(await bundleFingerprint(await readStoredBundle(HERE)));
  });
});
