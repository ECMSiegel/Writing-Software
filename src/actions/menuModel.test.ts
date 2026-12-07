import { describe, expect, it, vi } from "vitest";
import { buildMenuModel, createMenuSender, observeMenuEditor } from "./menuModel";
import { getShortcutOverrides, setShortcutOverrides } from "../shortcuts/store";
import { allActions } from "./registry";
import type { ActionDef } from "./core";
import type { AppContext } from "./context";
import { formatChord } from "../shortcuts/chords";

const action = (overrides: Partial<ActionDef> = {}): ActionDef => ({
  id: "a",
  label: "A",
  group: "File",
  where: "app",
  run: () => {},
  ...overrides,
});
const ctx = {
  project: null,
  activeEntryId: null,
  editor: null,
  onProjects: true,
} as AppContext;

describe("buildMenuModel", () => {
  it("refreshes the native menu after editor state changes and detaches cleanly", () => {
    const listeners = new Set<() => void>();
    const editor = {
      on: (_event: string, listener: () => void) => listeners.add(listener),
      off: (_event: string, listener: () => void) => listeners.delete(listener),
    } as never;
    const refresh = vi.fn();
    const stop = observeMenuEditor(editor, refresh);

    expect(listeners.size).toBe(1);
    [...listeners][0]();
    expect(refresh).toHaveBeenCalledOnce();
    stop();
    expect(listeners.size).toBe(0);
  });

  it("builds the application menus and includes each action once under its group", () => {
    const model = buildMenuModel(
      [
        action({ id: "save", label: "Save", group: "File" }),
        action({
          id: "bold",
          label: "Bold",
          group: "Format",
          defaultChord: { key: "b", meta: true },
        }),
      ],
      ctx,
    );
    expect(model.map((group) => group.title)).toEqual([
      "Writing Software",
      "File",
      "Edit",
      "View",
      "Insert",
      "Format",
      "Go",
      "Window",
      "Help",
    ]);
    expect(model[1].items.map((item) => item.id)).toContain("save");
    expect(model[5].items.find((item) => item.id === "bold")).toMatchObject({
      label: "Bold",
      accelerator: "Cmd+B",
      enabled: true,
    });
    const ids = model.flatMap((group) => group.items.map((item) => item.id));
    expect(ids.filter((id) => id === "bold")).toHaveLength(1);
  });

  it("uses current accelerators and reflects enabled actions", () => {
    const previous = getShortcutOverrides();
    setShortcutOverrides({ find: { key: "f", meta: true, shift: true } });
    const model = buildMenuModel(
      [
        action({
          id: "find",
          label: "Find",
          group: "Go",
          defaultChord: { key: "k", meta: true },
          enabled: () => false,
        }),
      ],
      ctx,
    );
    expect(model.find((group) => group.title === "Go")?.items).toContainEqual(
      expect.objectContaining({
        id: "find",
        accelerator: "Shift+Cmd+F",
        enabled: false,
      }),
    );
    setShortcutOverrides(previous);
  });

  it("includes standard edit roles and the required app destinations", () => {
    const model = buildMenuModel(
      [
        action({ id: "findInProject", label: "Find in project", group: "Go" }),
        action({ id: "openSettings", label: "Go to Settings", group: "Go" }),
      ],
      ctx,
    );
    expect(model[0].items.map((item) => item.id)).toEqual(
      expect.arrayContaining(["about", "openSettings", "quit"]),
    );
    expect(
      model
        .find((group) => group.title === "Edit")
        ?.items.map((item) => item.id),
    ).toEqual(
      expect.arrayContaining([
        "system.undo",
        "system.cut",
        "system.copy",
        "system.paste",
        "system.selectAll",
        "findInProject",
      ]),
    );
  });

  it("keeps Settings available from the Projects page", () => {
    const settings = allActions().find(
      (candidate) => candidate.id === "openSettings",
    );
    expect(settings).toBeDefined();
    expect(settings?.enabled?.(ctx)).not.toBe(false);
    expect(
      buildMenuModel(allActions(), ctx)[0].items.find(
        (item) => item.id === "openSettings",
      ),
    ).toMatchObject({ enabled: true, accelerator: "Cmd+," });
  });
  it("lists the standard Mac items in the app and Window menus", () => {
    const model = buildMenuModel([], ctx);
    const ids = (title: string) =>
      model.find((group) => group.title === title)!.items.map((item) => item.id);
    expect(ids("Writing Software")).toEqual(
      expect.arrayContaining([
        "system.services",
        "system.hide",
        "system.hideOthers",
        "system.showAll",
        "quit",
      ]),
    );
    expect(ids("Window")).toEqual(
      expect.arrayContaining([
        "system.minimize",
        "system.zoom",
        "system.closeWindow",
        "system.fullscreen",
      ]),
    );
  });

  it("takes the Settings label and key from the action, not from the menu code", () => {
    const model = buildMenuModel(
      [
        action({
          id: "openSettings",
          label: "Go to Settings",
          menuLabel: "Preferences",
          group: "Go",
          defaultChord: { key: "p", meta: true, alt: true },
        }),
      ],
      ctx,
    );
    expect(model[0].items.find((i) => i.id === "openSettings")).toMatchObject({
      label: "Preferences",
      accelerator: "Alt+Cmd+P",
    });
    expect(
      allActions().find((candidate) => candidate.id === "openSettings"),
    ).toMatchObject({
      appMenuLabel: "Settings...",
      defaultChord: { key: ",", meta: true },
    });
    const real = allActions().find((candidate) => candidate.id === "openSettings")!;
    // The app menu says "Settings..."; the palette (menuLabel ?? label) says "Go to Settings".
    expect(buildMenuModel([real], ctx)[0].items.find((i) => i.id === "openSettings")).toMatchObject({ label: "Settings..." });
    expect(real.menuLabel ?? real.label).toBe("Go to Settings");
  });

  it("gives a key without Command or Control no menu accelerator (the page keeps it)", () => {
    const model = buildMenuModel(
      [
        action({ id: "pb", label: "Break", defaultChord: { key: "Enter", shift: true } }),
        action({ id: "plain", label: "Plain", defaultChord: { key: "k" } }),
        action({ id: "opt", label: "Opt", defaultChord: { key: "k", alt: true } }),
        action({ id: "cmd", label: "Cmd", defaultChord: { key: "Enter", meta: true } }),
        action({ id: "ctl", label: "Ctl", defaultChord: { key: "k", ctrl: true } }),
      ],
      ctx,
    );
    const file = model.find((group) => group.title === "File")!.items;
    const get = (id: string) => file.find((i) => i.id === id)!;
    expect(get("pb")).not.toHaveProperty("accelerator");
    expect(get("plain")).not.toHaveProperty("accelerator");
    expect(get("opt")).not.toHaveProperty("accelerator");
    expect(get("cmd").accelerator).toBe("Cmd+Enter");
    expect(get("ctl").accelerator).toBe("Ctrl+K");
  });

  it("writes the Space key as Space, not as a bare space", () => {
    const model = buildMenuModel(
      [
        action({ id: "sp", label: "Sp", defaultChord: { key: " ", meta: true } }),
        action({ id: "up", label: "Up", defaultChord: { key: "ArrowUp", meta: true } }),
        action({ id: "esc", label: "Esc", defaultChord: { key: "Escape", meta: true } }),
      ],
      ctx,
    );
    const file = model.find((group) => group.title === "File")!.items;
    expect(file.find((i) => i.id === "sp")!.accelerator).toBe("Cmd+Space");
    expect(file.find((i) => i.id === "up")!.accelerator).toBe("Cmd+ArrowUp");
    expect(file.find((i) => i.id === "esc")!.accelerator).toBe("Cmd+Escape");
  });

  it("gives a key the native menu cannot read no accelerator (shifted punctuation, odd names)", () => {
    const model = buildMenuModel(
      [
        action({ id: "q", label: "Q", defaultChord: { key: "?", meta: true, shift: true } }),
        action({ id: "p", label: "P", defaultChord: { key: "+", meta: true, shift: true } }),
        action({ id: "c", label: "C", defaultChord: { key: ":", meta: true, shift: true } }),
        action({ id: "f", label: "F", defaultChord: { key: "F12", meta: true } }),
        action({ id: "s", label: "S", defaultChord: { key: "/", meta: true } }),
        action({ id: "d", label: "D", defaultChord: { key: "7", meta: true } }),
        action({ id: "x", label: "X", defaultChord: { key: "Dead", meta: true } }),
      ],
      ctx,
    );
    const file = model.find((group) => group.title === "File")!.items;
    const get = (id: string) => file.find((i) => i.id === id)!;
    for (const id of ["q", "p", "c", "x"]) expect(get(id)).not.toHaveProperty("accelerator");
    expect(get("f").accelerator).toBe("Cmd+F12");
    expect(get("s").accelerator).toBe("Cmd+/");
    expect(get("d").accelerator).toBe("Cmd+7");
    // A key the menu cannot use is shown in the label instead; a native key never is.
    expect(get("q").label).toBe("Q  ⇧⌘?");
    expect(get("p").label).toBe("P  ⇧⌘+");
    expect(get("c").label).toBe("C  ⇧⌘:");
    expect(get("x").label).toBe("X  ⌘Dead");
    expect(get("f").label).toBe("F");
    expect(get("s").label).toBe("S");
    expect(get("d").label).toBe("D");
  });

  it("leaves the Settings item out when its action is missing", () => {
    expect(buildMenuModel([], ctx)[0].items.map((i) => i.id)).not.toContain("openSettings");
  });

  it("shows the page-break key in its label, never as a native menu key", () => {
    const model = buildMenuModel(
      [
        action({
          id: "insertPageBreak",
          label: "Insert page break",
          group: "Insert",
          defaultChord: { key: "Enter", shift: true },
          fixedChord: true,
        }),
      ],
      ctx,
    );
    const pb = model.find((g) => g.title === "Insert")!.items.find((i) => i.id === "insertPageBreak")!;
    expect(pb).not.toHaveProperty("accelerator");
    expect(pb.label).toBe("Insert page break  ⇧↩");
  });

  it("puts a key without Command or Control in the label, after the menu label", () => {
    const model = buildMenuModel(
      [
        action({ id: "m", label: "Long name", menuLabel: "Short", defaultChord: { key: "k", alt: true } }),
        action({ id: "none", label: "No key" }),
      ],
      ctx,
    );
    const file = model.find((group) => group.title === "File")!.items;
    expect(file.find((i) => i.id === "m")!.label).toBe("Short  ⌥K");
    expect(file.find((i) => i.id === "none")!.label).toBe("No key");
  });

  it("never shows a key both as a native key and in the label (real actions)", () => {
    const model = buildMenuModel(allActions(), ctx);
    const byId = new Map(allActions().map((a) => [a.id, a]));
    for (const menuItem of model.flatMap((group) => group.items)) {
      const def = byId.get(menuItem.id);
      if (!def) continue;
      const chord = getShortcutOverrides()[def.id] ?? def.defaultChord;
      const base = def.appMenuLabel ?? def.menuLabel ?? def.label;
      if (menuItem.accelerator) expect(menuItem.label).toBe(base);
      else if (chord) expect(menuItem.label).toBe(`${base}  ${formatChord(chord)}`);
      else expect(menuItem.label).toBe(base);
    }
  });
});

describe("Find in the Mac menu (T397)", () => {
  it("gives a key saved for another action to that action only, never also to a Find default", () => {
    const previous = getShortcutOverrides();
    setShortcutOverrides({ focusMode: { key: "g", meta: true } });
    try {
      const items = buildMenuModel(allActions(), ctx).flatMap((group) => group.items);
      expect(items.find((i) => i.id === "focusMode")!.accelerator).toBe("Cmd+G");
      expect(items.find((i) => i.id === "edit.findNext")).not.toHaveProperty("accelerator");
      expect(items.filter((i) => i.accelerator === "Cmd+G").map((i) => i.id)).toEqual(["focusMode"]);
    } finally {
      setShortcutOverrides(previous);
    }
  });

  it("lists only Find, Find next, Find previous, Find and replace and Replace in project in Edit (owner, 33 and 39)", () => {
    const edit = buildMenuModel(allActions(), ctx).find((group) => group.title === "Edit")!.items;
    const ids = edit.map((i) => i.id).filter((id) => id.startsWith("edit.find") || id.startsWith("edit.replace"));
    expect(ids).toEqual(["edit.find", "edit.findNext", "edit.findPrevious", "edit.replace", "edit.replaceInProject"]);
    const all = buildMenuModel(allActions(), ctx).flatMap((group) => group.items.map((i) => i.id));
    for (const id of ["edit.findMatchCase", "edit.findWholeWord", "edit.findShowReplace", "edit.replaceOne", "edit.replaceAll", "edit.findClose"])
      expect(all).not.toContain(id);
  });
});

describe("createMenuSender", () => {
  it("sends the menu once when two refreshes build the same model", () => {
    const send = vi.fn(() => Promise.resolve());
    const push = createMenuSender(send);
    push(buildMenuModel([action()], ctx));
    push(buildMenuModel([action()], ctx));
    expect(send).toHaveBeenCalledTimes(1);
    push(buildMenuModel([action({ label: "Changed" })], ctx));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("sends again after a failed send", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("no")).mockResolvedValue(undefined);
    const push = createMenuSender(send);
    const model = buildMenuModel([action()], ctx);
    push(model);
    await Promise.resolve();
    await Promise.resolve();
    push(model);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("File > Open Recent", () => {
  const withApp = { ...ctx, app: { openProjectLink: async () => {} } } as unknown as AppContext;
  const recentOf = (model: ReturnType<typeof buildMenuModel>) =>
    model.find((g) => g.title === "File")!.items.find((i) => i.id === "recent")!;

  it("lists the recent projects, then a separator and Clear Menu", () => {
    const model = buildMenuModel([action({ id: "save", label: "Save" })], withApp, [
      { id: "b", title: "Beta" },
      { id: "a", title: "Alpha" },
    ]);
    const open = recentOf(model);
    expect(open.label).toBe("Open Recent");
    expect(open.children!.map((c) => [c.id, c.label, c.enabled])).toEqual([
      ["recent:b", "Beta", true],
      ["recent:a", "Alpha", true],
      ["recent.separator", "", true],
      ["recent.clear", "Clear Menu", true],
    ]);
  });

  it("with nothing recent shows a dimmed line and a dimmed Clear Menu", () => {
    const open = recentOf(buildMenuModel([], withApp, []));
    expect(open.children!.map((c) => [c.label, c.enabled])).toEqual([
      ["No Recent Projects", false],
      ["", true],
      ["Clear Menu", false],
    ]);
  });

  it("dims the project rows while the app cannot open a link yet, and doubles & so the Mac menu shows it", () => {
    const open = recentOf(buildMenuModel([], ctx, [{ id: "a", title: "A  &  B" }]));
    expect(open.children![0]).toMatchObject({ id: "recent:a", label: "A  &&  B", enabled: false });
  });
});
