import { describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import { takeSafetySnapshot } from "./useProjectActions";

const CHANGING = "The project kept changing while the safety snapshot was taken. Nothing was restored.";
const next = (p: Project): Project => ({ ...p, title: p.title + "!", revision: p.revision + 1 });

/** A store whose `version` answers only after `whileRead`; `snapshots` holds what each snapshot copied. */
function store(whileRead: (attempt: number) => void = () => {}, spoil: (copy: Project) => Project = (copy) => copy) {
  const open = { current: newProject("Book") as Project | null };
  const snapshots: Project[] = [];
  const deps = {
    flush: async () => {},
    live: () => open.current,
    snapshot: async () => String(snapshots.push(structuredClone(open.current!)) - 1),
    version: async (_id: string, key: string) => {
      whileRead(Number(key));
      return spoil(snapshots[Number(key)]);
    },
  };
  return { open, snapshots, deps };
}

describe("the safety snapshot before a restore holds what is replaced", () => {
  it("answers with the project it copied", async () => {
    const { open, snapshots, deps } = store();
    await expect(takeSafetySnapshot(deps, "Before")).resolves.toBe(open.current);
    expect(snapshots).toHaveLength(1);
  });
  it("copies again when the project changes while the copy is read back, and answers the newer one", async () => {
    const { open, snapshots, deps } = store((attempt) => { if (!attempt) open.current = next(open.current!); });
    const seen = await takeSafetySnapshot(deps, "Before");
    expect(seen).toBe(open.current);
    expect(snapshots.at(-1)).toEqual(seen);
  });
  it("gives up when it changes every time", async () => {
    const { open, snapshots, deps } = store(() => { open.current = next(open.current!); });
    await expect(takeSafetySnapshot(deps, "Before")).rejects.toThrow(CHANGING);
    expect(snapshots).toHaveLength(3);
  });
  it("refuses a copy that differs", async () => {
    const { deps } = store(undefined, (copy) => ({ ...copy, title: "Corrupted" }));
    await expect(takeSafetySnapshot(deps, "Before")).rejects.toThrow("The safety snapshot did not match");
  });
  it("refuses when another project has taken its place, and copies nothing of that one", async () => {
    const { open, snapshots, deps } = store(() => { open.current = newProject("Other"); });
    await expect(takeSafetySnapshot(deps, "Before")).rejects.toThrow("another project");
    expect(snapshots).toHaveLength(1);
  });
});
