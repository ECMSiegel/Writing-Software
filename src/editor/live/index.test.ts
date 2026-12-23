import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { documentExtensions } from "../extensions";
import { createSectionEditor, type SectionPorts } from "../useSectionEditor";
import { collectLiveParts, liveExtensions, type LivePart } from "./index";

// The real module, with liveExtensions watched so one test can hand the section editor a part.
vi.mock("./index", async (original) => {
  const real = await original<typeof import("./index")>();
  return { ...real, liveExtensions: vi.fn(real.liveExtensions) };
});

const ports = () => ({}) as SectionPorts;
const doc = { type: "doc", content: [{ type: "paragraph" }] };

/** A part whose extension has one plugin, keyed by its name. */
const part = (order: number, name: string): { part: LivePart } => ({
  part: {
    order,
    build: () => Extension.create({ name, addProseMirrorPlugins: () => [new Plugin({ key: new PluginKey(name) })] }),
  },
});
const names = (list: Extension[]) => list.map((extension) => extension.name);

describe("collectLiveParts", () => {
  it("sorts by order, not by file name", () => {
    expect(names(collectLiveParts({ "./a.ts": part(2, "two"), "./b.ts": part(1, "one") }, ports))).toEqual(["one", "two"]);
  });

  it("puts parts of the same order in file name order, however they are listed", () => {
    expect(names(collectLiveParts({ "./b.ts": part(1, "b"), "./a.ts": part(1, "a") }, ports))).toEqual(["a", "b"]);
  });

  it("skips a null build and a module with no part", () => {
    const none: { part: LivePart } = { part: { order: 1, build: () => null } };
    expect(names(collectLiveParts({ "./a.ts": none, "./b.ts": {}, "./c.ts": part(2, "c") }, ports))).toEqual(["c"]);
  });

  it("hands each part the ports", () => {
    const build = vi.fn(() => null);
    collectLiveParts({ "./a.ts": { part: { order: 1, build } } }, ports);
    expect(build).toHaveBeenCalledWith(ports);
  });
});

describe("the live folder", () => {
  it("loads every file in it but the index and the tests", () => {
    const here = fileURLToPath(new URL(".", import.meta.url));
    const files = readdirSync(here).filter((name) => name !== "index.ts" && !name.endsWith(".test.ts"));
    // The same patterns as in index.ts.
    const loaded = Object.keys(import.meta.glob(["./*.ts", "!./index.ts", "!./*.test.ts"]));
    expect(loaded.sort()).toEqual(files.map((name) => `./${name}`).sort());
  });
});

describe("where the parts land", () => {
  // Tiptap runs a LATER extension's keys and rules first among equal priorities: a part at the default priority
  // comes before the editor's own default-priority plugins. A part that must not says so with `priority`.
  it("in the plugin order: order 2 before order 1, both before the editor's default ones", () => {
    const parts = collectLiveParts({ "./a.ts": part(1, "first"), "./b.ts": part(2, "second") }, ports);
    const editor = new Editor({ element: null, content: doc, extensions: [...documentExtensions(), ...parts] });
    const keys = editor.extensionManager.plugins.map((plugin) => (plugin as unknown as { key: string }).key);
    const at = (name: string) => keys.findIndex((key) => key.startsWith(`${name}$`));
    expect(at("second")).toBeGreaterThan(-1);
    expect(at("second")).toBeLessThan(at("first"));
    expect(at("first")).toBeLessThan(at("history")); // undo and redo, default priority
    editor.destroy();
  });

  it("the section editor lists them after all of its own extensions", () => {
    const marker = Extension.create({ name: "livePartMarker" });
    vi.mocked(liveExtensions).mockReturnValueOnce([marker]);
    const current = { onEdge: () => {} } as unknown as SectionPorts;
    const editor = createSectionEditor(doc, "x", () => current);
    const listed = editor.options.extensions!.map((extension) => extension.name);
    expect(listed.slice(-2)).toEqual(["sectionEdgeNavigation", "livePartMarker"]);
    editor.destroy();
  });
});
