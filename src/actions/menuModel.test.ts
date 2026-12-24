import { describe, expect, it, vi } from "vitest";
import { buildMenuModel, createMenuSender, observeMenuEditor } from "./menuModel";
import { getShortcutOverrides, setShortcutOverrides } from "../shortcuts/store";
import { allActions } from "./registry";
import { runAction } from "./core";
import type { ActionDef } from "./core";
import type { AppContext } from "./context";
import { formatChord } from "../shortcuts/chords";
import { bindProject } from "../settings/store";
import "../settings/registry";
import type { Project } from "../model";
import { setCommentView, setShowResolved } from "../comments/commentViewStore";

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
        ...allActions().filter(({ id }) => id === "edit.undo" || id === "redo"),
        action({ id: "findInProject", label: "Find in project", group: "Go" }),
        action({ id: "openSettings", label: "Go to Settings", group: "Go" }),
      ],
      ctx,
    );
    expect(model.find(group => group.title === "Edit")?.items.slice(0, 2)).toMatchObject([
      { id: "edit.undo", accelerator: "Cmd+Z" },
      { id: "redo", accelerator: "Shift+Cmd+Z" },
    ]);
    expect(model[0].items.map((item) => item.id)).toEqual(
      expect.arrayContaining(["about", "openSettings", "quit"]),
    );
    expect(
      model
        .find((group) => group.title === "Edit")
        ?.items.map((item) => item.id),
    ).toEqual(
      expect.arrayContaining([
        "edit.undo",
        "redo",
        "system.cut",
        "system.copy",
        "system.paste",
        "system.selectAll",
        "findInProject",
      ]),
    );
  });

  it("lists Paste without formatting once, directly under Paste, with its key and no tick", () => {
    const rows = buildMenuModel(allActions(), ctx).find((group) => group.title === "Edit")!.items;
    const under = rows[rows.findIndex((i) => i.id === "system.paste") + 1];
    expect(under).toEqual({ id: "pasteWithoutFormatting", label: "Paste without formatting", accelerator: "Shift+Cmd+V", enabled: false });
    expect(rows.filter((i) => i.id === "pasteWithoutFormatting")).toHaveLength(1);
    const own = allActions().filter((a) => a.id === "pasteWithoutFormatting");
    const withEditor = buildMenuModel(own, { ...ctx, editor: {} as AppContext["editor"] });
    expect(withEditor.find((group) => group.title === "Edit")!.items.find((i) => i.id === "pasteWithoutFormatting")!.enabled).toBe(true);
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
      const base = (def.appMenuLabel ?? def.menuLabel ?? def.label).replaceAll("&", "&&");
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

describe("The Mac menu's words and doubles (MN-9)", () => {
  it("doubles an & in a label so the Mac menu shows it", () => {
    const model = buildMenuModel([action({ id: "amp", label: "A & B", group: "File" })], ctx);
    const file = model.find((group) => group.title === "File")!.items;
    expect(file.find((i) => i.id === "amp")!.label).toBe("A && B");
  });

  it("leaves out the actions that only work on a target, and shows no label twice in a group", () => {
    const model = buildMenuModel(allActions(), ctx);
    const ids = model.flatMap((group) => group.items.map((i) => i.id));
    for (const id of ["project.copyLink", "section.copyLink", "section.duplicate", "fragment.duplicate", "project.duplicate", "project.delete"])
      expect(ids).not.toContain(id);
    for (const group of model) {
      const labels = group.items.filter((i) => !i.separator && i.label).map((i) => i.label);
      expect(labels.filter((label, at) => labels.indexOf(label) !== at)).toEqual([]);
    }
  });

  it("puts the Find items together in Edit, after a separator, in one order", () => {
    const edit = buildMenuModel(allActions(), ctx).find((group) => group.title === "Edit")!.items;
    const order = ["edit.find", "edit.findNext", "edit.findPrevious", "edit.replace", "edit.replaceInProject", "findInProject"];
    const first = edit.findIndex((i) => i.id === order[0]);
    expect(edit.slice(first, first + order.length).map((i) => i.id)).toEqual(order);
    expect(edit[first - 1].separator).toBe(true);
  });
});

describe("The View menu's check marks (MN-10)", () => {
  const no = () => {};
  const writerCtx = (pageView: boolean, focus: boolean) =>
    ({
      ...ctx,
      onProjects: false,
      writer: {
        focusMode: no, focusToolbar: no, keepAsFragment: no, canKeepAsFragment: () => false, canComment: () => false,
        link: no, comment: no, zoomStep: no, togglePageView: no, editImageAlt: no,
        isPageView: () => pageView, isFocusMode: () => focus,
      },
    }) as unknown as AppContext;
  const viewItem = (c: AppContext, id: string) =>
    buildMenuModel(allActions(), c).find((group) => group.title === "View")!.items.find((i) => i.id === id)!;

  it("ticks Page view and Focus mode from the writer's own state", () => {
    expect(viewItem(writerCtx(true, false), "view.pageView").checked).toBe(true);
    expect(viewItem(writerCtx(true, false), "focusMode").checked).toBe(false);
    expect(viewItem(writerCtx(false, true), "view.pageView").checked).toBe(false);
    expect(viewItem(writerCtx(false, true), "focusMode").checked).toBe(true);
  });

  it("shows both unticked with no writer on screen", () => {
    expect(viewItem(ctx, "view.pageView").checked).toBe(false);
    expect(viewItem(ctx, "focusMode").checked).toBe(false);
  });

  it("names the toolbar's focus action \"Go to formatting bar\", with its key", () => {
    const item = viewItem(writerCtx(false, false), "focusToolbar");
    expect(item.label).toBe("Go to formatting bar");
    expect(item.accelerator).toBeTruthy();
  });
});

// SC-18: the View item "Scroll through sections" (master Decision 4, SCD-9). A build with VITE_SC_DISABLED=1 has no item at all.
describe("The View menu's Scroll through sections item (SC-18)", () => {
  const withdrawn = import.meta.env.VITE_SC_DISABLED === "1";
  const SCROLL_KEY = "writing.scrollThroughSections";
  const proj = (settings?: Record<string, unknown>) =>
    ({ id: "P", title: "P", entries: [], order: [], ...(settings ? { settings } : {}) }) as unknown as Project;
  const viewItem = (c: AppContext) =>
    buildMenuModel(allActions().filter((a) => a.group === "View"), c).find((group) => group.title === "View")!.items.find((i) => i.id === "view.scrollThroughSections");
  const withProject = (p: Project | null) => ({ ...ctx, project: p }) as AppContext;

  it("is in the View group, labelled, with no key, ticked only for a stored true (a withdrawn build has no item)", () => {
    if (withdrawn) return expect(viewItem(withProject(proj({ [SCROLL_KEY]: true })))).toBeUndefined();
    const item = viewItem(withProject(proj({ [SCROLL_KEY]: true })))!;
    expect(item.label).toBe("Scroll through sections");
    expect(item.checked).toBe(true);
    expect(item.accelerator).toBeUndefined();
    expect(item.enabled).toBe(true);
    expect(viewItem(withProject(proj({ [SCROLL_KEY]: false })))!.checked).toBe(false);
    expect(viewItem(withProject(proj()))!.checked).toBe(false);
  });
  it("is dimmed and unticked with no project (a withdrawn build has no item)", () => {
    if (withdrawn) return expect(viewItem(withProject(null))).toBeUndefined();
    const item = viewItem(withProject(null))!;
    expect(item.enabled).toBe(false);
    expect(item.checked).toBe(false);
  });
  it("sits after Page view and before Toggle sidebar, and runs by flipping the project's setting (a withdrawn build has no action)", () => {
    if (withdrawn) return expect(allActions().some((a) => a.id === "view.scrollThroughSections")).toBe(false);
    const ids = buildMenuModel(allActions().filter((a) => a.group === "View"), withProject(proj())).find((group) => group.title === "View")!.items.map((i) => i.id);
    expect(ids.indexOf("view.scrollThroughSections")).toBe(ids.indexOf("view.pageView") + 1);
    expect(ids.indexOf("toggleSidebar")).toBe(ids.indexOf("view.scrollThroughSections") + 1);
    let current = proj({ other: 1 });
    bindProject(current, (change) => { current = change(current); return null; });
    const refreshed = vi.fn();
    const fakeDocument = new EventTarget(); // vitest runs in node: there is no document
    vi.stubGlobal("document", fakeDocument);
    fakeDocument.addEventListener("personal-word:menu-refresh", refreshed);
    runAction("view.scrollThroughSections", withProject(current));
    expect(current.settings).toEqual({ other: 1, [SCROLL_KEY]: true });
    runAction("view.scrollThroughSections", withProject(current));
    expect(current.settings).toEqual({ other: 1, [SCROLL_KEY]: false });
    expect(refreshed).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
    bindProject(null, null);
  });
});

describe("The View menu's comment rows (C13)", () => {
  const project = (resolved: boolean) =>
    ({ id: "P", title: "P", entries: [{ id: "s" }], order: ["s"], annotations: [{ id: "c", entryId: "s", resolved }] }) as unknown as Project;
  const items = (p: Project | null) =>
    buildMenuModel(allActions().filter((a) => a.group === "View"), { ...ctx, project: p } as AppContext).find((group) => group.title === "View")!.items;

  it("are Comment view with its key, then Show resolved, after Toggle sidebar", () => {
    const list = items(project(true));
    const at = list.findIndex((i) => i.id === "toggleCommentView");
    expect(list.slice(at - 1, at + 3).map((i) => i.id)).toEqual(["toggleSidebar", "toggleCommentView", "toggleShowResolved", "toggleAppearance"]);
    expect(list[at]).toMatchObject({ label: "Comment view", accelerator: "Alt+Shift+Cmd+M", enabled: true, checked: false });
    expect(list[at + 1]).toMatchObject({ label: "Show resolved", enabled: true, checked: false });
  });
  it("are ticked from the view's own state, and Show resolved is dimmed with no ticked comment", () => {
    setCommentView(true);
    setShowResolved(true);
    expect(items(project(true)).find((i) => i.id === "toggleCommentView")!.checked).toBe(true);
    expect(items(project(true)).find((i) => i.id === "toggleShowResolved")!.checked).toBe(true);
    setCommentView(false);
    setShowResolved(false);
    expect(items(project(false)).find((i) => i.id === "toggleShowResolved")!.enabled).toBe(false);
    expect(items(null).find((i) => i.id === "toggleCommentView")!.enabled).toBe(false);
  });
  it("keep next, previous and edit off the menu bar", () => {
    const three = ["nextComment", "previousComment", "editComment"];
    const all = buildMenuModel(allActions().filter((a) => three.includes(a.id)), { ...ctx, project: project(false) } as AppContext).flatMap((g) => g.items).map((i) => i.id);
    expect(all.filter((id) => three.includes(id))).toEqual([]);
  });
});

describe("The Insert menu (MN-11)", () => {
  const labels = (title: string) =>
    buildMenuModel(allActions(), ctx).find((group) => group.title === title)!.items.filter((i) => !i.separator).map((i) => i.label);

  it("holds Add link, Insert table and Insert page break in that order, Edit alt text, and Comment on selection last", () => {
    const insert = labels("Insert");
    // A key with no Command (Insert page break: Shift+Return) is shown after the label, so match the start.
    const at = (label: string) => insert.findIndex((l) => l === label || l.startsWith(`${label}  `));
    expect(at("Add link")).toBeGreaterThanOrEqual(0);
    expect(at("Add link")).toBeLessThan(at("Insert table"));
    expect(at("Insert table")).toBeLessThan(at("Insert page break"));
    expect(insert).toContain("Edit alt text...");
    expect(insert[insert.length - 1]).toBe("Comment on selection");
  });

  it("no longer holds Comment on selection in Edit; the action itself stays in Edit for the palette and Settings", () => {
    expect(labels("Edit")).not.toContain("Comment on selection");
    expect(allActions().find((a) => a.id === "commentOnSelection")!.group).toBe("Edit");
  });
});

describe("The Format menu in groups (MN-12)", () => {
  const format = () => buildMenuModel(allActions(), ctx).find((group) => group.title === "Format")!.items;

  it("shows the marks, lists, blocks, alignment and two colour submenus in blocks, not one flat list of 36", () => {
    const items = format();
    // Card says "at most 14 top-level items"; the registry holds 6 marks + 2 lists + 4 blocks + 4 alignments + 2 page rows (F8) + 2 submenus = 20.
    expect(items.filter((i) => !i.separator)).toHaveLength(20);
    expect(items.filter((i) => i.separator).map((i) => i.id)).toEqual([1, 2, 3, 4, 5].map((n) => `separator.format.${n}`));
    const labelAt = (n: number) => items[n].label;
    expect(labelAt(0)).toMatch(/^Bold/);
    const separators = items.map((i, n) => (i.separator ? n : -1)).filter((n) => n >= 0);
    // Blocks of 6, 2, 4, 4, 2 and 2 items between the separators.
    expect(separators).toEqual([6, 9, 14, 19, 22]);
    expect(items.slice(20, 22).map((i) => i.id)).toEqual(["page.editHeader", "page.editFooter"]);
    expect(items[items.length - 2].id).toBe("format.textColour");
    expect(items[items.length - 1].id).toBe("format.highlight");
  });

  it("holds Raised text and Lowered text after Strikethrough, without a key, ticked only while the mark is on (D10)", () => {
    const rows = (on?: string) => {
      const editor = on === undefined ? null : { getAttributes: () => ({}), isActive: (name: string) => name === on };
      const model = buildMenuModel(allActions().filter((a) => a.group === "Format"), { ...ctx, editor } as unknown as AppContext);
      return model.find((group) => group.title === "Format")!.items.slice(3, 6)
        .map(({ id, label, enabled, checked, accelerator }) => ({ id, label, enabled, checked, accelerator }));
    };
    const row = (id: string, label: string, enabled: boolean, checked: boolean) => ({ id, label, enabled, checked, accelerator: undefined });
    expect(rows()[0].id).toBe("strikethrough");
    expect(rows().slice(1)).toEqual([row("superscript", "Raised text", false, false), row("subscript", "Lowered text", false, false)]);
    expect(rows("superscript").slice(1)).toEqual([row("superscript", "Raised text", true, true), row("subscript", "Lowered text", true, false)]);
    expect(rows("subscript").slice(1)).toEqual([row("superscript", "Raised text", true, false), row("subscript", "Lowered text", true, true)]);
  });

  it("holds Text colour and Highlight as submenus of nine, each child keeping its id and check mark", () => {
    const items = format();
    const colour = items.find((i) => i.id === "format.textColour")!;
    const highlight = items.find((i) => i.id === "format.highlight")!;
    expect(colour.label).toBe("Text colour");
    expect(highlight.label).toBe("Highlight");
    expect(colour.children).toHaveLength(9);
    expect(highlight.children).toHaveLength(9);
    expect(colour.children!.map((c) => c.id)).toEqual([
      ...["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"].map((n) => `format.colour.${n}`),
      "format.clearColour",
    ]);
    expect(highlight.children!.map((c) => c.id).slice(-1)).toEqual(["format.clearHighlight"]);
    for (const child of [...colour.children!, ...highlight.children!]) expect(child.accelerator).toBeUndefined();
    expect(colour.children!.find((c) => c.id === "format.colour.red")).toHaveProperty("enabled");
    // A colour in use shows its check mark inside the submenu; the other seven do not.
    const editorCtx = {
      ...ctx,
      editor: { chain: () => ({}), getAttributes: () => ({ color: "red", highlight: "blue" }), isActive: () => false },
    } as unknown as AppContext;
    const marked = buildMenuModel(allActions().filter((a) => a.group === "Format"), editorCtx).find((group) => group.title === "Format")!.items;
    const colours = marked.find((i) => i.id === "format.textColour")!.children!;
    const highlights = marked.find((i) => i.id === "format.highlight")!.children!;
    const checkedIds = (rows: typeof colours) => rows.filter((c) => c.checked === true).map((c) => c.id);
    expect(checkedIds(colours)).toEqual(["format.colour.red"]);
    expect(colours.filter((c) => c.id.startsWith("format.colour.") && c.id !== "format.colour.red").every((c) => c.checked === false)).toBe(true);
    expect(checkedIds(highlights)).toEqual(["format.highlight.blue"]);
    expect(highlights.filter((c) => c.id.startsWith("format.highlight.") && c.id !== "format.highlight.blue").every((c) => c.checked === false)).toBe(true);
    expect(items.some((i) => i.id.startsWith("format.colour.") || i.id === "format.clearColour")).toBe(false);
  });

  it("a choice in a submenu runs the same command the flat row did", () => {
    const setMark = vi.fn();
    const chain: Record<string, unknown> = {};
    chain.focus = () => chain;
    chain.setMark = (...args: unknown[]) => { setMark(...args); return chain; };
    chain.run = () => true;
    const editorCtx = { ...ctx, editor: { chain: () => chain, getAttributes: () => ({}), isActive: () => false } } as unknown as AppContext;
    expect(runAction("format.colour.red", editorCtx)).toBe(true);
    expect(setMark).toHaveBeenLastCalledWith("textFormat", { color: "red" });
    expect(runAction("format.clearColour", editorCtx)).toBe(true);
    expect(setMark).toHaveBeenLastCalledWith("textFormat", { color: null });
    expect(runAction("format.highlight.blue", editorCtx)).toBe(true);
    expect(setMark).toHaveBeenLastCalledWith("textFormat", { highlight: "blue" });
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
