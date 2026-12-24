import { describe, expect, it, vi } from "vitest";
// The settings and the commands the app really has.
import "./registry";
import { BLOCKS } from "./pageConfig";
import { rankSettings, type Result } from "./search";
import { allSettings, type SettingDef } from "./store";

// Which commands exist is the test's to say: Document setup's arrive with another card.
const registered = vi.hoisted(() => new Set<string>());
vi.mock("../actions/registry", async (original) => ({
  ...(await original<typeof import("../actions/registry")>()),
  getAction: (id: string) => (registered.has(id) ? { id } : undefined),
}));

const name = (r: Result) => ("def" in r ? r.def.id : "block" in r ? r.block.label : `${r.pointer.label} -- in ${r.pointer.where}`);
const rank = (needle: string, defs: SettingDef<unknown>[] = allSettings(), blocks = BLOCKS) => {
  const { answers, mentioned } = rankSettings(defs, blocks, needle);
  return { answers: answers.map(name), mentioned: mentioned.map(name) };
};

describe("rankSettings", () => {
  it("lists Floating sidebar for \"margin\" only as a mention: the word is in its explanation", () => {
    expect(rank("margin").answers).not.toContain("sidebar.floating");
    expect(rank("margin").mentioned).toContain("sidebar.floating");
  });

  it("does not find the Sidebar rows by \"comment\", and does by \"show contents\"", () => {
    const { answers, mentioned } = rank("comment");
    expect([...answers, ...mentioned]).not.toContain("Sidebar rows");
    expect(rank("history").answers).toContain("Sidebar rows");
    expect(rank("show contents").answers).toContain("Sidebar rows");
  });

  it("answers \"word count\" with Hide the footer first", () => {
    expect(rank("word count").answers[0]).toBe("focus.hideFooter");
  });

  it("matches \"doub spac\" by the start of each word", () => {
    const spaced = { ...allSettings()[0], id: "fixture.spacing", label: "Lines", keywords: ["double space"] };
    expect(rank("doub spac", [spaced], []).answers).toEqual(["fixture.spacing"]);
    expect(rank("oub pac", [spaced], [])).toEqual({ answers: [], mentioned: [] });
  });

  it("puts what only an explanation says below the answers", () => {
    expect(rank("throughout")).toEqual({ answers: [], mentioned: ["Theme"] });
  });

  it("returns a pointer only while its command exists", () => {
    registered.clear();
    expect(rank("margin").answers).not.toContain("Margins -- in Document setup");
    expect(rank("citation").answers).not.toContain("Citation style -- in Research");
    registered.add("documentSetup.paper").add("documentSetup.text").add("go:research");
    expect(rank("margin").answers).toContain("Margins -- in Document setup");
    expect(rank("citation").answers).toContain("Citation style -- in Research");
    expect(rank("doub spac").answers).toContain("Line spacing -- in Document setup");
    // Page header's command is still not there.
    expect(rank("header").answers).not.toContain("Page header -- in Document setup");
  });

  // The rows that left Settings (F10): each is still found by its old name and by the words that found it there.
  it.each([
    ["Table of contents", "Contents -- in Export"],
    ["toc", "Contents -- in Export"],
    ["Document typeface", "Typeface -- in Document setup"],
    ["On-screen typeface", "Typeface -- in Document setup"],
    ["Paragraph look", "Paragraphs -- in Document setup"],
    ["first-line indent", "Paragraphs -- in Document setup"],
    ["hyphenation", "Hyphenate words -- in Document setup"],
    ["Page header text", "Page header -- in Document setup"],
    ["Page footer text", "Page footer -- in Document setup"],
    ["page x of y", "Page number style -- in Document setup"],
    ["front matter", "Body starts at -- in Document setup"],
    ["roman", "Body starts at -- in Document setup"],
    ["characters", "Line length -- in Document setup"],
    ["side ruler", "Rulers -- in Document setup"],
    ["all sections", "Scroll through sections -- in Document setup"],
    ["APA", "Citation style -- in Research"],
    ["bibliography", "Citation style -- in Research"],
    ["endnotes", "Note placement -- in Research"],
    ["restart", "Note numbering -- in Research"],
  ])("points from \"%s\" to %s", (needle, pointer) => {
    for (const id of ["paper", "text", "header-footer", "page-numbers", "writing-view"]) registered.add(`documentSetup.${id}`);
    registered.add("go:research").add("exportDocument");
    expect(rank(needle).answers).toContain(pointer);
  });

  it("points at nothing a build has withdrawn", async () => {
    registered.add("documentSetup.writing-view");
    expect(rank("scroll", [], []).answers).toContain("Scroll through sections -- in Document setup");
    vi.stubEnv("VITE_SC_DISABLED", "1");
    vi.resetModules();
    expect((await import("./search")).rankSettings([], [], "scroll").answers).toEqual([]);
    vi.unstubAllEnvs();
  });
});
