import { beforeAll, describe, expect, it } from "vitest";
import { duplicateProject } from "../organization/duplicate";
import { AT, F, GONE, P, S1, S2, sample } from "./fixtures";
import { mapIds, mapReferences } from "./idmap";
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
  mapIds(file, { mode: "replace", title: "Book", localId: LOCAL, expectRevision: 7, localVersions });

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
