import { beforeAll, describe, expect, it } from "vitest";
import { duplicateProject } from "../organization/duplicate";
import type { StoredBundle } from "./bundle";
import { versionFingerprint } from "./fingerprint";
import { AT, F, GONE, P, S1, S2, sample } from "./fixtures";
import { derivedId, type Here, mapIds, mapReferences, pairIds } from "./idmap";
import { packCarryFile } from "./pack";
import { type Unpacked, unpackCarryFile } from "./unpack";

const LOCAL = "99999999-9999-4999-8999-999999999999";
let file: Unpacked;
beforeAll(async () => {
  const bundle = await sample();
  bundle.project.originId = "the-first-one";
  file = await unpackCarryFile(await packCarryFile(bundle, {}));
});

const replace = (localVersions: { name: string; createdAt: string; fingerprint: string }[] = []) =>
  mapIds(file, { mode: "replace", title: "Book", localId: LOCAL, expectRevision: 7, localVersions, pairs: new Map() });

describe("a file made ready to keep beside what is here", () => {
  it("is a new project of the same origin at revision 1, with new version keys", () => {
    const made = mapIds(file, { mode: "both", title: "Book copy" });
    expect(made.mode).toEqual({ kind: "create" });
    expect(made.project.id).not.toBe(P);
    expect(made.project).toMatchObject({ originId: "the-first-one", title: "Book copy", revision: 1 });
    expect(made.versions[0].key).not.toBe("v1");
    expect(made.versions[0].project).toMatchObject({ id: made.project.id, originId: "the-first-one" });
    expect(made.files).toEqual(file.files);
    expect(made.allowedMissing).toEqual([]);
  });

  it("gives an entry the same new id in the project and in every version", () => {
    const made = mapIds(file, { mode: "both", title: "Book" });
    const now = made.project.entries.map((e) => e.id);
    expect(now).not.toContain(S1);
    expect(made.versions[0].project.entries.slice(0, 3).map((e) => e.id)).toEqual(now);
    expect(made.project.order).toEqual([now[0], now[2]]);
    expect(made.project.documentSettings!.frontMatterEnd).toBe(now[0]);
  });
});

describe("a file made ready to replace a project here", () => {
  it("takes that project's id, the next revision and the file's origin", () => {
    const made = replace();
    expect(made.mode).toEqual({ kind: "replace", expectRevision: 7 });
    expect(made.project).toMatchObject({ id: LOCAL, revision: 8, originId: "the-first-one" });
    expect(made.versions.map((v) => v.project.id)).toEqual([LOCAL]);
  });

  it("leaves out a version that is already here", () => {
    const [{ name, createdAt, fingerprint }] = file.versions;
    expect(replace([{ name, createdAt, fingerprint }]).versions).toEqual([]);
  });

  it("keeps a version that only shares a name and a time with one here", () => {
    const [{ name, createdAt }] = file.versions;
    expect(replace([{ name, createdAt, fingerprint: "fp1:other" }]).versions).toHaveLength(1);
  });
});

// Trips between machines, made with the same calls bringing a file back makes.
const opened = async (bundle: StoredBundle) => unpackCarryFile(await packCarryFile(bundle, {}));
/** What another machine holds after opening this one's file: a project of its own ids. */
async function taken(bundle: StoredBundle): Promise<StoredBundle> {
  const made = mapIds(await opened(bundle), { mode: "both", title: bundle.project.title });
  return { project: made.project, versions: made.versions, files: made.files, missing: bundle.missing };
}
const at = async (bundle: StoredBundle): Promise<Here> => ({
  project: bundle.project,
  versions: await Promise.all(bundle.versions.map(async (v) => ({ ...v, fingerprint: await versionFingerprint(v.project) }))),
});
const idsOf = (bundle: StoredBundle) => bundle.project.entries.map((e) => e.id);
/** Ids as a real project has them: random. The sample's own repeat one digit and lay over into each other. */
const own = async (bundle: StoredBundle) => taken(bundle);
/** The sample without its saved version and the PDF only that version uses. */
const noVersions = async () => {
  const bundle = await sample();
  return { ...bundle, versions: [], files: bundle.files.slice(0, 3) };
};
/** The project with its last section taken out, and with one written there. */
const without = (bundle: StoredBundle, id: string) => {
  bundle.project.entries = bundle.project.entries.filter((e) => e.id !== id);
  bundle.project.order = bundle.project.order.filter((each) => each !== id);
  return bundle;
};
const written = (bundle: StoredBundle, id: string) => {
  bundle.project.entries.push({ ...structuredClone(bundle.project.entries[0]), id, title: "Written there" });
  bundle.project.order.push(id);
  return bundle;
};
const NEW = "77777777-7777-4777-8777-777777777777";

/** The ids `here` is written under after taking `file`'s writing, or null when only Keep both is safe. */
async function back(there: StoredBundle, here: StoredBundle) {
  const file = await opened(there);
  const pairs = pairIds(file, await at(here));
  if (!pairs) return null;
  const made = mapIds(file, {
    mode: "replace", title: "Book", localId: here.project.id, expectRevision: here.project.revision,
    localVersions: (await at(here)).versions, pairs,
  });
  return made.project.entries.map((e) => e.id);
}

describe("an id derived from the project's", () => {
  it("is another id of the same kind that gives the entry's back", () => {
    const made = derivedId(LOCAL, S1);
    expect(made).not.toBe(S1);
    expect(made).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(derivedId(LOCAL, made)).toBe(S1);
  });

  it("is a new one for an id of another shape", () => {
    expect(derivedId(LOCAL, "g")).not.toBe(derivedId(LOCAL, "h"));
  });
});

describe("pairing a returning file with the project here", () => {
  it("finds this project's ids after a trip with a change", async () => {
    const mine = await own(await noVersions());
    const there = await taken(mine);
    there.project.entries[0].title = "Changed there";
    expect(await back(there, mine)).toEqual(idsOf(mine));
  });

  it("finds them when this project is the one that was made from the other's file", async () => {
    const theirs = await own(await noVersions());
    const mine = await taken(theirs);
    expect(await back(theirs, mine)).toEqual(idsOf(mine));
  });

  it("finds them between two projects made from the same one", async () => {
    const first = await own(await noVersions());
    const mine = await taken(first);
    const there = await taken(first);
    expect(await back(there, mine)).toEqual(idsOf(mine));
  });

  it("keeps the id of a section written there, and drops one deleted there", async () => {
    const mine = await own(await noVersions());
    expect(await back(written(await taken(mine), NEW), mine)).toEqual([...idsOf(mine), NEW]);
    const there = await taken(mine);
    expect(await back(without(there, there.project.entries[2].id), mine)).toEqual(idsOf(mine).slice(0, 2));
    // And home again: the section written there is now written here under the same id.
    mine.project = written(mine, NEW).project;
    expect(await back(await taken(mine), mine)).toEqual(idsOf(mine));
  });

  it("is not shown when one section was deleted there and another written: which is which is not known", async () => {
    const mine = await own(await noVersions());
    const there = await taken(mine);
    expect(await back(written(without(there, there.project.entries[2].id), NEW), mine)).toBeNull();
  });

  it("is not shown for a file that came by way of a third copy, though the writing reads the same", async () => {
    const mine = await own(await noVersions());
    const third = await taken(await taken(mine));
    expect(await back(third, mine)).toBeNull();
  });

  it("goes by a saved version both hold, a third copy or not, and keeps this project's ids in it", async () => {
    const mine = await own(await sample());
    const third = await taken(await taken(mine));
    expect(await back(third, mine)).toEqual(idsOf(mine));
    const pairs = pairIds(await opened(third), await at(mine))!;
    // The section only the version holds too.
    expect([...pairs.values()].sort()).toEqual(mine.versions[0].project.entries.map((e) => e.id).sort());
  });

  it("is not shown when the version and the ids disagree", async () => {
    const mine = await own(await sample());
    const there = await taken(mine);
    const here = await at(mine);
    const entries = here.versions[0].project.entries;
    [entries[0], entries[2]] = [entries[2], entries[0]];
    expect(pairIds(await opened(there), here)).toBeNull();
  });
});

describe("the references", () => {
  it("are rewritten and nothing else is", async () => {
    const { project } = await sample();
    project.research!.notes[0].text = S1;
    const made = mapReferences(project, (id) => `new ${id}`, "me");
    expect(made.order).toEqual([`new ${S1}`, `new ${S2}`]);
    expect(made.entries.map((e) => e.id)).toEqual([`new ${S1}`, `new ${F}`, `new ${S2}`]);
    expect(made.entries[1].origin!.sectionId).toBe(`new ${S1}`);
    expect(made.entries[1].uses).toEqual([
      { projectId: "me", sectionId: `new ${S2}`, date: AT },
      { projectId: "another-project", sectionId: GONE, date: AT },
    ]);
    expect(made.annotations![0].entryId).toBe(`new ${S1}`);
    expect(made.documentSettings!.frontMatterEnd).toBe(`new ${S1}`);
    expect(made.research!.notes[0].text).toBe(S1);
    expect((made.entries[0] as unknown as { futureEntryField: unknown }).futureEntryField).toEqual({ at: S2 });
    expect(made.id).toBe(P);
    expect(project.order).toEqual([S1, S2]);
  });

  it("move a use of this project's deleted section to the new project", async () => {
    const { project } = await sample();
    project.entries[1].uses = [{ projectId: P, sectionId: GONE, date: AT }];
    const [use] = duplicateProject(project, []).project.entries[1].uses!;
    expect(use.projectId).not.toBe(P);
    expect(use.sectionId).toBe(GONE);
  });

  it("start a new line in a duplicate, which keeps no origin", async () => {
    const { project } = await sample();
    project.originId = "the-first-one";
    expect("originId" in duplicateProject(project, []).project).toBe(false);
    expect(project.originId).toBe("the-first-one");
  });
});
