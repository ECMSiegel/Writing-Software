import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { newProject, textOf, type Project } from "../model";
import { emptyResearch } from "../research/types";
import { citationStyleOf } from "../research/citationStyle";
import { writingTemplates } from "../templates";
import { allSettings } from "./registry";
import { citationStyleSetting } from "./defs/citationStyle";
import { bindProject, resetSetting, writeSetting, type ProjectMutate } from "./store";

const withSources = (): Project => ({
  ...newProject("Sea"),
  research: {
    sources: [{ id: "s1", kind: "book", title: "Tides", authors: ["Ann Author"], year: "2020" }],
    notes: [],
    footnotes: [{ id: "f1", text: "", sourceId: "s1", locator: "4" }],
    autoShortNotes: true,
  },
});
const set = (project: Project, value: "chicago" | "apa") => citationStyleSetting.project!.set(project, value);

describe("the Citation style setting", () => {
  it("is a project setting that defaults to Chicago, offers Chicago and APA 7, and is found by search", () => {
    expect(citationStyleSetting.id).toBe("research.citationStyle");
    expect(citationStyleSetting.reach).toBe("project");
    expect(citationStyleSetting.default).toBe("chicago");
    expect(citationStyleSetting.label).toBe("Citation style");
    expect(citationStyleSetting.tab).toBe("writing");
    expect(citationStyleSetting.group).toBe("This document");
    expect(citationStyleSetting.keywords).toEqual(["APA", "Chicago", "references", "bibliography"]);
    expect(citationStyleSetting.control).toEqual({
      kind: "choice",
      options: [{ value: "chicago", label: "Chicago" }, { value: "apa", label: "APA 7" }],
    });
    expect(allSettings().map((d) => d.id)).toContain("research.citationStyle");
    expect(citationStyleSetting.parse("apa")).toBe("apa");
    expect(citationStyleSetting.parse("chicago")).toBe("chicago");
    expect(citationStyleSetting.parse("mla")).toBeUndefined();
  });

  it("reads the project's style, Chicago when it never chose one", () => {
    const get = citationStyleSetting.project!.get;
    expect(get(newProject("Plain"))).toBe("chicago");
    expect(get(set(newProject("Plain"), "apa"))).toBe("apa");
    expect(get({ ...newProject("Odd"), research: { ...newProject("x").research!, citationStyle: "mla" as never } })).toBe("chicago");
  });

  it("APA writes only research.citationStyle", () => {
    const before = withSources();
    const after = set(before, "apa");
    expect(after.research!.citationStyle).toBe("apa");
    expect({ ...after, research: { ...after.research!, citationStyle: undefined } }).toEqual({ ...before, research: { ...before.research!, citationStyle: undefined } });
    expect(citationStyleOf(after.research)).toBe("apa");
    expect(before.research!.citationStyle).toBeUndefined();
  });

  it("Chicago -> APA -> Chicago gives back exactly the same project, with no citationStyle key", () => {
    const original = withSources();
    const back = set(set(original, "apa"), "chicago");
    expect(back).toEqual(original);
    expect("citationStyle" in back.research!).toBe(false);
    expect(JSON.stringify(back)).toBe(JSON.stringify(original));
  });

  it("never touches the template, the page settings, the document or any note record", () => {
    const original: Project = {
      ...withSources(),
      templateId: "chicago",
      documentSettings: { bibliography: true, lineSpacing: 2 } as Project["documentSettings"],
    };
    original.research!.footnotes.push({ id: "f2", text: "See also", sourceId: "s1", form: "short", shortened: true } as never);
    const apa = set(original, "apa");
    expect(apa.templateId).toBe("chicago");
    expect(apa.documentSettings).toBe(original.documentSettings);
    expect(apa.entries).toBe(original.entries);
    expect(apa.research!.footnotes).toBe(original.research!.footnotes);
    expect(apa.research!.sources).toBe(original.research!.sources);
  });

  it("Chicago on a project that never chose is the same object; APA on one with no research record makes a bare one", () => {
    const plain = newProject("Plain");
    expect(set(plain, "chicago")).toBe(plain);
    const bare = { ...newProject("Bare"), research: undefined } as unknown as Project;
    expect(set(bare, "chicago")).toBe(bare);
    expect(set(bare, "apa").research).toEqual({ ...emptyResearch(), citationStyle: "apa" });
  });
});

describe("the APA 7 student paper template", () => {
  const apa = writingTemplates.find((t) => t.id === "apa");
  it("is listed right after Chicago, shown in the pickers, and sets the style", () => {
    const ids = writingTemplates.map((t) => t.id);
    expect(ids.indexOf("apa")).toBe(ids.indexOf("chicago") + 1);
    expect(apa?.name).toBe("APA 7 student paper");
    expect(apa?.hidden).toBeUndefined();
    expect(apa?.citationStyle).toBe("apa");
    expect(writingTemplates.filter((t) => t.id !== "apa").every((t) => t.citationStyle === undefined)).toBe(true);
  });
  it("has the five sections, a centred title page and top-right page numbers", () => {
    expect(apa?.sections.map((s) => s.title)).toEqual(["Title page", "Introduction", "Method", "Results", "Discussion"]);
    const title = apa!.sections[0].content.content!;
    expect(title.map((p) => p.type)).toEqual(Array(7).fill("paragraph"));
    expect(title[0].attrs).toMatchObject({ textAlign: "center", spaceBefore: "72pt" });
    expect(title[0].content?.[0]).toMatchObject({ text: "Title of the paper", marks: [{ type: "bold" }] });
    expect(title[1].content).toBeUndefined();
    expect(title.slice(2).map((p) => p.content?.[0]?.text)).toEqual([
      "Your name", "Department, School", "Course number: Course name", "Instructor name", "Due date",
    ]);
    expect(title.every((p) => p.attrs?.textAlign === "center")).toBe(true);
    expect(apa?.settings.pageNumberPosition).toBe("top-right");
    expect(apa?.description).toBe(
      "12 pt serif, double spacing, one-inch margins, page number top right, in-text citations and References. Instructor requirements take precedence.",
    );
  });
});

// AP-24: every write of the setting goes through the switch, which moves citations (research/apa/switchMove).
describe("switching the citation style through the setting", () => {
  /** "Tides matter." with a citation after the full stop: one citation the switch to APA moves. */
  const movable = (): Project => {
    const p = withSources();
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Tides matter." }, { type: "footnoteReference", attrs: { id: "f1" } }] }] };
    return { ...p, entries: p.entries.map((e, i) => (i === 0 ? { ...e, content, text: textOf(content) } : e)) };
  };
  /** App in small: mutate works on the latest project, a change that throws leaves nothing behind, the binding follows a render. */
  function fakeApp(start: Project, snapshot: (name: string) => Promise<void> = async () => {}) {
    const app = {
      current: start,
      log: [] as string[],
      notices: [] as string[],
      notify: (text: string) => void app.notices.push(text),
      undo: [] as unknown[],
      rebind: true,
      mutate: ((change, _edit, undo) => {
        const p = app.current;
        const next = change(p);
        app.current = { ...next, revision: p.revision + 1 };
        if (undo?.undo) app.undo.push(undo);
        app.log.push(`mutate ${citationStyleOf(app.current.research)}`);
        if (app.rebind) bindProject(app.current, app.mutate, app.snapshot, app.notify);
        return null;
      }) as ProjectMutate,
      snapshot: async (name: string) => {
        app.log.push(`snapshot ${name}`);
        await snapshot(name);
      },
    };
    bindProject(start, app.mutate, app.snapshot, app.notify);
    return app;
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
  const firstText = (p: Project) => p.entries[0].text;
  beforeAll(() => import("../research/apa/switchMove")); // warm the lazy chunk so the first waitFor is not a cold load
  afterEach(() => bindProject(null, null));

  it("with no open project bound, a write changes nothing (no route around the move)", async () => {
    let calls = 0;
    bindProject(null, () => (calls++, null));
    writeSetting(citationStyleSetting, "apa");
    resetSetting(citationStyleSetting);
    await settle();
    expect(calls).toBe(0);
  });

  it("Chicago -> APA: a snapshot first, then one mutation and one undo step that move the text and set the style", async () => {
    const app = fakeApp(movable());
    writeSetting(citationStyleSetting, "apa");
    await vi.waitFor(() => expect(app.log).toEqual(["snapshot Before switching citation style", "mutate apa"]));
    expect(app.undo).toEqual([{ label: "Switch citation style", undo: true }]);
    expect(firstText(app.current)).toBe("Tides matter .");
    expect(app.current.research!.footnotes[0].apaMove).toEqual({ punctuation: ".", space: true, marks: 1 });
  });

  it("Reset (back to Chicago) moves back what was moved, after its own snapshot; the project is as before but the revisions", async () => {
    const original = movable();
    const app = fakeApp(original);
    writeSetting(citationStyleSetting, "apa");
    await vi.waitFor(() => expect(app.log).toHaveLength(2));
    resetSetting(citationStyleSetting);
    await vi.waitFor(() => expect(app.log).toHaveLength(4));
    expect(app.log.slice(2)).toEqual(["snapshot Before switching citation style", "mutate chicago"]);
    const { revision: _a, ...after } = app.current;
    const { revision: _b, ...before } = original;
    expect({ ...after, entries: after.entries.map(({ contentRevision: _c, ...e }) => e) }).toEqual({
      ...before,
      entries: before.entries.map(({ contentRevision: _c, ...e }) => e),
    });
  });

  it("nothing to move: no snapshot, one mutation that sets the style", async () => {
    const app = fakeApp(withSources());
    writeSetting(citationStyleSetting, "apa");
    await vi.waitFor(() => expect(app.log).toEqual(["mutate apa"]));
    expect(app.undo).toHaveLength(1);
  });

  it("the style the project already has: no snapshot and no mutation (Invariant 6)", async () => {
    const chicago = fakeApp(movable());
    writeSetting(citationStyleSetting, "chicago");
    resetSetting(citationStyleSetting);
    await settle();
    expect(chicago.log).toEqual([]);
    const apa = fakeApp(set(movable(), "apa"));
    writeSetting(citationStyleSetting, "apa");
    await settle();
    expect(apa.log).toEqual([]);
  });

  it("decides on the latest project: a citation that arrives before the switch runs still gets its snapshot first (ruling 59)", async () => {
    const app = fakeApp(withSources());
    app.rebind = false; // the binding lags a render behind, as App's can
    writeSetting(citationStyleSetting, "apa");
    app.current = { ...movable(), id: app.current.id }; // typed while the move code loads; the binding still shows the old project
    await vi.waitFor(() => expect(app.log).toEqual(["snapshot Before switching citation style", "mutate apa"]));
    expect(firstText(app.current)).toBe("Tides matter .");
  });

  it("another project opened while the snapshot is taken: nothing is changed", async () => {
    const other = { ...newProject("Other"), id: "other-project" };
    const app = fakeApp(movable(), async () => {
      app.current = other;
      bindProject(other, app.mutate, app.snapshot);
    });
    writeSetting(citationStyleSetting, "apa");
    await settle();
    expect(app.log).toEqual(["snapshot Before switching citation style"]);
    expect(app.current).toBe(other);
  });

  it("a snapshot that fails: no switch at all", async () => {
    const start = movable();
    const app = fakeApp(start, async () => {
      throw new Error("disk full");
    });
    writeSetting(citationStyleSetting, "apa");
    await settle();
    expect(app.log).toEqual(["snapshot Before switching citation style"]);
    expect(app.current).toBe(start);
  });

  it("a snapshot that fails: the notice is called once, with the plain text", async () => {
    const app = fakeApp(movable(), async () => {
      throw new Error("disk full");
    });
    writeSetting(citationStyleSetting, "apa");
    await settle();
    expect(app.notices).toEqual(["Could not save a snapshot -- the citation style was not changed."]);
  });

  it("no notice on the other returns: same style, nothing to move, another project opened, no snapshot route, a good snapshot", async () => {
    const same = fakeApp(movable());
    writeSetting(citationStyleSetting, "chicago");
    await settle();
    expect(same.notices).toEqual([]);
    const plain = fakeApp(withSources());
    writeSetting(citationStyleSetting, "apa");
    await settle();
    expect(plain.notices).toEqual([]);
    const moved = fakeApp(movable());
    writeSetting(citationStyleSetting, "chicago");
    writeSetting(citationStyleSetting, "apa");
    await settle();
    expect(moved.notices).toEqual([]);
    const other = fakeApp(movable(), async () => {
      bindProject({ ...withSources(), id: "other" }, other.mutate, other.snapshot, other.notify);
    });
    writeSetting(citationStyleSetting, "apa");
    await settle();
    expect(other.notices).toEqual([]);
    const notes: string[] = [];
    const app = fakeApp(movable());
    bindProject(app.current, app.mutate, null, (t) => void notes.push(t));
    writeSetting(citationStyleSetting, "apa");
    await settle();
    expect(notes).toEqual([]);
  });

  it("two quick choices end on the last one: APA then Chicago gives back the text", async () => {
    const original = movable();
    const app = fakeApp(original);
    writeSetting(citationStyleSetting, "apa");
    writeSetting(citationStyleSetting, "chicago");
    await vi.waitFor(() => expect(app.log).toHaveLength(4));
    expect(app.log).toEqual(["snapshot Before switching citation style", "mutate apa", "snapshot Before switching citation style", "mutate chicago"]);
    expect(app.current.entries[0].content).toEqual(original.entries[0].content);
  });

  it("the setting loads the move code only when the style really changes (Invariant 8)", () => {
    const source = readFileSync(new URL("./defs/citationStyle.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/^import[^;]*switchMove/m);
    expect(source).toContain('await import("../../research/apa/switchMove")');
  });
});
