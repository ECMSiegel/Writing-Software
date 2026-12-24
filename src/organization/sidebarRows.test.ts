import { describe, expect, it } from "vitest";
import { allActions } from "../actions/registry";
import { newProject, type Project } from "../model";
import { sidebarHidden } from "../settings/defs/sidebar";
import { rowShown, sidebarRows, withRowHidden, withRowShown } from "./sidebarRows";

const stored = (hidden: string[]): Project => ({ ...newProject("Rows"), sidebarHidden: hidden });

describe("sidebar rows", () => {
  it("declares each row once with today's labels and places", () => {
    expect(sidebarRows.map((r) => [r.id, r.place, r.label, r.goLabel])).toEqual([
      ["contents", "top", "Contents", "Contents"],
      ["fragments", "contents", "Fragments", "Fragments"],
      ["research", "contents", "Research", "Research"],
      ["bibliography", "contents", "Bibliography", "Bibliography"],
      ["comments", "bottom", "Comments", "Comments"],
      ["history", "bottom", "Snapshots & history", "Snapshots & history"],
      ["settings", "bottom", "Settings", "Settings"],
    ]);
    expect(sidebarRows.filter((r) => r.hideable).map((r) => r.id)).toEqual(["contents", "fragments", "research", "comments", "history"]);
  });
});

describe("the command palette, which lists every action", () => {
  it('has no "Go to Read"', () => {
    const go = allActions().filter((a) => a.id.startsWith("go:"));
    expect(go.map((a) => a.id)).toContain("go:history");
    expect(go.map((a) => a.label)).not.toContain("Go to Read");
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

describe("hidden filter of the sidebar.hidden setting", () => {
  it("keeps every stored id, also ones this version does not know", () => {
    const next = sidebarHidden.project!.set(newProject("Rows"), ["comments", "fragments", "zzz", "history"]);
    expect(next.sidebarHidden).toEqual(["comments", "fragments", "zzz", "history"]);
  });
});
