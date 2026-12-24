import { describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import type { AppContext } from "./context";
import { buildMenuModel } from "./menuModel";
import { allActions, getAction } from "./registry";

const insertMock = vi.hoisted(() => vi.fn(() => "fn-1"));
vi.mock("../research/footnoteInsert", () => ({ insertTextFootnote: insertMock }));

describe("footnote.insert action (K9)", () => {
  it("registers Insert footnote with no default key, off the menu bar, and searchable by everyday words", () => {
    const action = getAction("footnote.insert");
    expect(action).toBeDefined();
    expect(action!.label).toBe("Insert footnote");
    expect(action!.group).toBe("Insert");
    expect(action!.where).toBe("editor");
    expect(action!.defaultChord).toBeUndefined();
    expect(action!.menuBar).toBe(false);
    expect(action!.words).toEqual(expect.arrayContaining(["footnote", "note", "endnote"]));

    const ctx = { project: null, activeEntryId: null, editor: null, onProjects: true } as AppContext;
    const menuIds = buildMenuModel(allActions(), ctx).flatMap((group) => group.items.map((item) => item.id));
    expect(menuIds).not.toContain("footnote.insert");
  });

  it("is enabled only with an editor and an open project", () => {
    const enabled = getAction("footnote.insert")!.enabled!;
    const editor = {} as Editor;
    const project = {} as AppContext["project"];
    expect(enabled({ editor: null, project: null } as AppContext)).toBe(false);
    expect(enabled({ editor, project: null } as AppContext)).toBe(false);
    expect(enabled({ editor: null, project } as AppContext)).toBe(false);
    expect(enabled({ editor, project } as AppContext)).toBe(true);
  });

  it("delegates directly to insertTextFootnote and never calls ctx.mutate", () => {
    insertMock.mockClear();
    const editor = {} as Editor;
    const mutate = vi.fn();
    const ctx = { editor, mutate } as unknown as AppContext;
    getAction("footnote.insert")!.run(ctx);
    expect(insertMock).toHaveBeenCalledTimes(1);
    expect(insertMock).toHaveBeenCalledWith(editor);
    expect(mutate).not.toHaveBeenCalled();
  });
});
