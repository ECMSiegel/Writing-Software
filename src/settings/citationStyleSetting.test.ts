import { describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import { emptyResearch } from "../research/types";
import { citationStyleOf } from "../research/citationStyle";
import { writingTemplates } from "../templates";
import { allSettings } from "./registry";
import { citationStyleSetting } from "./defs/citationStyle";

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
