import { describe, expect, it, vi } from "vitest";
import { newProject } from "../model";
import type { AppContext } from "./context";
import { getAction, runAction, chordFor, hintFor } from "./registry";
import { setShortcutOverrides } from "../shortcuts/store";

describe("duplicate actions", () => {
  it("uses the saved-shortcut chord policy when showing action hints", () => {
    setShortcutOverrides({ focusMode: { key: "8", meta: true, shift: true } });
    try {
      expect(chordFor("bulletList")).toBeUndefined();
      expect(hintFor("bulletList")).toBe("");
    } finally {
      setShortcutOverrides({});
    }
  });

  it("labels a duplicated fragment as a fragment", () => {
    expect(getAction("fragment.duplicate")?.label).toBe("Duplicate fragment");
  });

  it("requires a target on global surfaces and accepts the row-menu target", () => {
    const projectAction = getAction("project.duplicate")!;
    const sectionAction = getAction("section.duplicate")!;
    const project = newProject("Draft");
    const entry = project.entries[0];
    const ctx = { project, onProjects: true, activeEntryId: entry.id } as AppContext;

    expect(projectAction.enabled?.(ctx)).toBe(false);
    expect(projectAction.enabled?.(ctx, { id: project.id })).toBe(true);
    expect(sectionAction.enabled?.(ctx)).toBe(false);
    expect(sectionAction.enabled?.(ctx, { id: entry.id })).toBe(true);
  });

  it("does not run a section duplicate without a row target", () => {
    const project = newProject("Draft");
    let current = project;
    const ctx = {
      project,
      onProjects: false,
      activeEntryId: project.entries[0].id,
      mutate: vi.fn((change: (p: typeof project) => typeof project) => { current = change(current); }),
    } as unknown as AppContext;

    expect(runAction("section.duplicate", ctx)).toBe(false);
    expect(ctx.mutate).not.toHaveBeenCalled();
    expect(runAction("section.duplicate", ctx, { id: project.entries[0].id })).toBe(true);
    expect(current.entries).toHaveLength(2);
  });
});

describe("copy link labels", () => {
  it("both link actions read Copy link in menus", () => {
    expect(getAction("project.copyLink")?.menuLabel).toBe("Copy link");
    expect(getAction("section.copyLink")?.menuLabel).toBe("Copy link");
  });
});
