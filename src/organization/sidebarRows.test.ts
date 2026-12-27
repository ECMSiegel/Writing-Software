import { describe, expect, it } from "vitest";
import type { AppContext } from "../actions/context";
import { allActions, getAction } from "../actions/registry";
import { newProject, type Project } from "../model";
import { rowShown, withRowHidden, withRowShown } from "./sidebarRows";

const stored = (hidden: string[]): Project => ({ ...newProject("Rows"), sidebarHidden: hidden });

describe("the command palette, which lists every action", () => {
  // Without it, hiding the Fragments row removes the only way into the Fragment library (area 3, finding 7).
  it('opens the Fragment library by "Go to Fragments", listed before Research, also when its row is hidden', () => {
    const go = allActions().filter((a) => a.id.startsWith("go:"));
    expect(go.map((a) => a.label)).toEqual([
      "Go to Contents", "Go to Fragments", "Go to Research", "Go to Snapshots & history", "Go to Bibliography",
    ]);
    const fragments = getAction("go:fragments")!;
    const went: string[] = [];
    const ctx = { project: withRowHidden(newProject("Rows"), "fragments"), go: (to: string) => went.push(to) } as unknown as AppContext;
    expect(fragments.enabled!(ctx)).toBe(true);
    void fragments.run(ctx);
    expect(went).toEqual(["fragments"]);
    expect(fragments.enabled!({ ...ctx, project: null })).toBe(false);
  });
});

describe("hiding a row", () => {
  it("keeps stored ids it does not show or know, in order, without duplicates", () => {
    const p = stored(["fragments", "zzz"]);
    const hidden = withRowHidden(p, "comments");
    expect(hidden.sidebarHidden).toEqual(["fragments", "zzz", "comments"]);
    expect(withRowHidden(hidden, "comments").sidebarHidden).toEqual(["fragments", "zzz", "comments"]);
    expect(withRowShown(hidden, "comments").sidebarHidden).toEqual(["fragments", "zzz"]);
    expect(p.sidebarHidden).toEqual(["fragments", "zzz"]);
  });
  it("says whether a row is shown", () => {
    const p = newProject("Rows");
    expect(rowShown(p, "comments")).toBe(true);
    expect(rowShown(withRowHidden(p, "comments"), "comments")).toBe(false);
  });
});
