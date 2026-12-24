import { describe, expect, it } from "vitest";
import { mapIds } from "../carry/idmap";
import type { Unpacked } from "../carry/unpack";
import { newProject, validateProject, type Annotation, type Project } from "../model";
import { readProjectArchive } from "../projectArchive";
import { deleteComment, editComment } from "./commentOps";
import { recoveredProject } from "./duplicate";

/** A file that is valid and yet gives the whole-section comment of each of two sections the same id. */
function archive(ids: [string, string]) {
  const base = newProject("T");
  const two = { ...base.entries[0], id: crypto.randomUUID(), title: "Two" };
  const comment = (entryId: string, id: string, text: string): Annotation => ({
    id, entryId, text, quote: "", kind: "comment", resolved: false, createdAt: "2026-01-02T03:04:05.000Z",
  });
  const project: Project = {
    ...base,
    entries: [base.entries[0], two],
    order: [base.entries[0].id, two.id],
    annotations: [comment(base.entries[0].id, ids[0], "Keep one"), comment(two.id, ids[1], "Keep two")],
  };
  return JSON.stringify(project);
}
const imported = async (ids: [string, string]) => {
  const project = recoveredProject((await readProjectArchive(archive(ids))).project);
  validateProject(project);
  return project;
};
const texts = (p: Project) => p.annotations!.map((a) => a.text);

describe("an imported file with two comments of one id", () => {
  const same = crypto.randomUUID();

  it("keeps both, the second under an id of its own", async () => {
    const project = await imported([same, same]);
    const [one, two] = project.annotations!;
    expect(one.id).toBe(same);
    expect(two.id).not.toBe(same);
    expect(texts(editComment(project, one.id, "Changed"))).toEqual(["Changed", "Keep two"]);
    expect(texts(deleteComment(project, one.id))).toEqual(["Keep two"]);
    expect(texts(deleteComment(project, two.id))).toEqual(["Keep one"]);
    expect(project.annotations!.map((a) => a.entryId)).toEqual(project.order);
  });

  it("does so for a complete copy brought in too", () => {
    const file = { project: JSON.parse(archive([same, same])) as Project, versions: [], manifest: {}, files: [], missing: [] };
    const ids = mapIds(file as unknown as Unpacked, { mode: "both", title: "T" }).project.annotations!.map((a) => a.id);
    expect(ids[0]).toBe(same);
    expect(ids[1]).not.toBe(same);
  });

  it("leaves the ids of a healthy file as they are", async () => {
    const ids: [string, string] = [crypto.randomUUID(), crypto.randomUUID()];
    expect((await imported(ids)).annotations!.map((a) => a.id)).toEqual(ids);
  });
});
