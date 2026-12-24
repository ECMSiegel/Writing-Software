import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { Entry, Project } from "../model";
import { bundleFingerprint, type StoredBundle } from "./bundle";
import { fingerprint } from "./fingerprint";
import { AT, F, GONE, P, S1, S2, S3, sample } from "./fixtures";
import { mapIds, REFERENCE_FIELDS } from "./idmap";
import { packCarryFile } from "./pack";
import { unpackCarryFile } from "./unpack";

let base: StoredBundle;
let before: string;
beforeAll(async () => {
  base = await sample();
  before = await bundleFingerprint(base);
});

/** The fingerprint of the sample after `change`. */
async function after(change: (bundle: StoredBundle) => void): Promise<string> {
  const bundle = structuredClone(base);
  change(bundle);
  return bundleFingerprint(bundle);
}
const older = (b: StoredBundle) => b.versions[0].project;
const note = (b: StoredBundle) => b.project.research!.notes[0];
/** Another file in place of one, as the store would hold it: a new id, named where the old one was. */
const swap = (b: StoredBundle, at: number) => {
  const from = b.files[at].id;
  const to = from.replace(/^./, from[0] === "0" ? "1" : "0");
  b.files[at] = { ...b.files[at], id: to };
  const rename = (p: Project) => JSON.parse(JSON.stringify(p).replaceAll(from, to)) as Project;
  b.project = rename(b.project);
  b.versions = b.versions.map((v) => ({ ...v, project: rename(v.project) }));
};

describe("what does not count", () => {
  const ids: [string, (p: Project) => void][] = [
    // The project's own id is also named by a fragment's use of one of its sections.
    ["the project id", (p) => void (p.id = p.entries[1].uses![0].projectId = "99999999-9999-4999-8999-999999999999")],
    ["the originId", (p) => void (p.originId = "somewhere-else")],
    ["the revision", (p) => void (p.revision = 40)],
    ["the project's updatedAt", (p) => void (p.updatedAt = "2026-05-05T00:00:00.000Z")],
    ["an entry's contentRevision", (p) => void (p.entries[0].contentRevision = 9)],
    ["an entry's updatedAt", (p) => void (p.entries[0].updatedAt = "2026-05-05T00:00:00.000Z")],
  ];
  it.each(ids)("does not change when only %s changes", async (_name, change) => {
    expect(await after((b) => change(b.project))).toBe(before);
  });

  it("does not change when an empty origin is left out, as a browser may, or written null, as the Mac does", async () => {
    expect(await after((b) => void delete (b.project.entries[0] as Partial<Entry>).origin)).toBe(before);
  });

  it("does not change when only a comment's entryRevision changes", async () => {
    expect(await after((b) => void (b.project.annotations![0].anchor!.entryRevision = 30))).toBe(before);
  });

  it("does not change when the versions are listed in another order", async () => {
    const two = structuredClone(base);
    two.versions.push({ ...structuredClone(two.versions[0]), key: "v2", name: "Earlier" });
    const turned = structuredClone(two);
    turned.versions.reverse();
    expect(await bundleFingerprint(turned)).toBe(await bundleFingerprint(two));
  });
});

describe("new ids", () => {
  /** Packed, opened and given new ids: the fingerprint of the result, and the result. */
  async function renewed(bundle: StoredBundle) {
    const file = await unpackCarryFile(await packCarryFile(bundle, {}));
    const mapped = mapIds(file, { mode: "both", title: bundle.project.title });
    const found = await fingerprint(mapped.project, file.files.map((f) => [f.id, f.id] as const), mapped.versions);
    return { file, mapped, found };
  }

  it("does not change after every entry gets a new id", async () => {
    const { file, mapped, found } = await renewed(base);
    expect(found).toBe(file.fingerprint);
    const text = JSON.stringify([mapped.project, mapped.versions]);
    for (const old of [P, S1, S2, S3, F]) expect(text).not.toContain(`"sectionId":"${old}"`);
    expect(mapped.project.entries.map((e) => e.id)).not.toContain(S1);
    expect(mapped.project.annotations![0].entryId).toBe(mapped.project.entries[0].id);
  });

  it("does not change for a fragment whose section was deleted and lives on in a saved version", async () => {
    const bundle = structuredClone(base);
    bundle.project.entries[1].origin!.sectionId = S3;
    bundle.project.entries[1].uses![0].sectionId = S3;
    const { file, mapped, found } = await renewed(bundle);
    expect(found).toBe(file.fingerprint);
    // The version's section and the fragment's reference to it got the same new id.
    const inVersion = mapped.versions[0].project.entries.find((e) => e.title === "Dropped")!.id;
    expect(inVersion).not.toBe(S3);
    expect(mapped.project.entries[1].origin!.sectionId).toBe(inVersion);
    expect(mapped.project.entries[1].uses![0]).toMatchObject({ projectId: mapped.project.id, sectionId: inVersion });
  });

  it("does not change for a fragment whose section no version holds", async () => {
    const bundle = structuredClone(base);
    bundle.project.entries[1].origin!.sectionId = GONE;
    bundle.project.entries[1].uses![0].sectionId = GONE;
    const { file, mapped, found } = await renewed(bundle);
    expect(found).toBe(file.fingerprint);
    expect(mapped.project.entries[1].uses![0]).toMatchObject({ projectId: mapped.project.id, sectionId: GONE });
  });
});

describe("text is never taken for a reference", () => {
  it("tells a note holding the project's id from a note holding the word self", async () => {
    expect(await after((b) => void (note(b).text = P))).not.toBe(await after((b) => void (note(b).text = "self")));
  });

  it("tells a note holding an entry id from a note holding entry:0", async () => {
    expect(await after((b) => void (note(b).text = S1))).not.toBe(await after((b) => void (note(b).text = "entry:0")));
  });

  it("changes when an unknown field that holds an id changes", async () => {
    const field = (b: StoredBundle) => (b.project.entries[0] as unknown as { futureEntryField: { at: string } }).futureEntryField;
    expect(await after((b) => void (field(b).at = S1))).not.toBe(before);
  });
});

describe("the list of references", () => {
  it("has every field of the model that holds a reference, or says why not", () => {
    // Not references to an entry or to this project: they name templates, styles, files, sources and holders.
    const others = ["templateId", "originId", "cslId", "assetId", "sourceId", "holderId"];
    const source = ["src/model.ts", "src/research/types.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
    const fields = [...new Set([...source.matchAll(/\b(order|frontMatterEnd|\w*Ids?)\??:/g)].map((m) => m[1]))];
    expect(fields).toEqual(expect.arrayContaining(REFERENCE_FIELDS));
    expect(fields.filter((f) => !REFERENCE_FIELDS.includes(f) && !others.includes(f))).toEqual([]);
  });
});

describe("what counts", () => {
  const changes: [string, (b: StoredBundle) => void][] = [
    ["a footnote body changes", (b) => void (b.project.research!.footnotes[0].text = "Another footnote")],
    ["a research note changes", (b) => void (note(b).text = "Another line")],
    ["a source field changes", (b) => void (b.project.research!.sources[0].publisher = "A press")],
    ["a comment is ticked", (b) => void (b.project.annotations![0].resolved = true)],
    ["a tag is added", (b) => void b.project.entries[0].tags!.push("new")],
    ["a section is moved", (b) => void b.project.order.reverse()],
    ["a fragment is moved", (b) => void b.project.entries.push(...b.project.entries.splice(1, 1))],
    ["a header is renamed", (b) => void (b.project.groups![0].title = "Appendix")],
    ["a header's colour changes", (b) => void (b.project.groups![0].colour = "blue")],
    ["a picture changes", (b) => swap(b, 0)],
    ["a saved page changes", (b) => swap(b, 1)],
    ["a PDF used only by a saved version changes", (b) => swap(b, 3)],
    ["a saved version is added", (b) => void b.versions.push({ ...structuredClone(b.versions[0]), key: "v2", name: "Two" })],
    ["a saved version is renamed", (b) => void (b.versions[0].name = "Second draft")],
    ["a saved version's writing changes", (b) => void (older(b).entries[0].text = "Older words")],
    ["an unknown field is added", (b) => void Object.assign(b.project, { futureField: AT })],
  ];
  it.each(changes)("changes when %s", async (_name, change) => {
    expect(await after(change)).not.toBe(before);
  });

  it("changes when a comment's point is lost", async () => {
    // Only a detached point can be lost, so the two differ in nothing but the mark.
    const detach = (b: StoredBundle, lost?: true) =>
      Object.assign(b.project.annotations![0].anchor!, { status: "detached", to: 1, ...(lost ? { lost } : {}) });
    expect(await after((b) => detach(b, true))).not.toBe(await after((b) => detach(b)));
  });

  it("changes when a file is there in one and missing in the other", async () => {
    expect(await after((b) => {
      const [gone] = b.files.splice(2, 1);
      b.missing.push({ assetId: gone.id, kind: "pdf", name: "paper.pdf" });
    })).not.toBe(before);
  });
});
