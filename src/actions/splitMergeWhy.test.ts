import { describe, expect, it, vi } from "vitest";
import type { ActionDef } from "./core";
import "./defs/splitMerge";
import type { AppContext } from "./context";

// The registry itself pulls in the whole app; only what these two define is wanted.
const defined = vi.hoisted(() => new Map<string, ActionDef>());
vi.mock("./core", () => ({ defineAction: (def: ActionDef) => void defined.set(def.id, def) }));

describe("Split and Merge say why without a path", () => {
  it.each([
    ["section.split", "Nothing was split"],
    ["section.mergeNext", "Nothing was merged"],
  ])("%s", async (id, plain) => {
    const notify = vi.fn();
    const ctx = {
      project: { order: ["a", "b"], entries: [{ id: "a", kind: "section" }, { id: "b", kind: "section" }] },
      activeEntryId: "a",
      editor: { state: { selection: { from: 3 } } },
      snapshot: async () => { throw "unable to open database file: /Users/someone/project.sqlite"; },
      notify,
    } as unknown as AppContext;
    await defined.get(id)!.run(ctx);
    expect(notify).toHaveBeenCalledWith(`${plain}: unable to open database file.`);
  });
});
