import { describe, expect, it, vi } from "vitest";
import { groupCommands, type PaletteCommand } from "./CommandPalette";

// Three commands with the everyday words they will carry (K8, F5, K9, K10); the list is a fake, not the app's.
const cmd = (id: string, label: string, group: string, words: string[] = []): PaletteCommand =>
  ({ id, label, group, words, run: () => {} });

const COMMANDS: PaletteCommand[] = [
  cmd("documentSetup", "Document setup", "File", ["page setup", "margin", "margins", "double space", "paper", "line spacing"]),
  cmd("footnote.insert", "Insert footnote", "Insert", ["footnote", "note", "endnote"]),
  cmd("help.userGuide", "User guide", "Help", ["help", "guide", "manual", "how do i", "shortcuts"]),
  cmd("entry:a", "Go to Ch03", "Sections"),
  cmd("entry:b", "Go to 第一章引言", "Sections"),
  cmd("entry:c", "Go to המבוא", "Sections"),
];

const labelsFor = (query: string) => groupCommands(COMMANDS, query).flatMap((g) => g.items.map((c) => c.label));

describe("groupCommands: the palette finds a command by its name or its everyday words", () => {
  it("finds Document setup by its words, not only its name", () => {
    expect(labelsFor("margin")).toEqual(["Document setup"]);
    expect(labelsFor("double space")).toEqual(["Document setup"]);
    expect(labelsFor("doub spac")).toEqual(["Document setup"]);
  });
  it("finds Insert footnote and User guide by their words", () => {
    expect(labelsFor("footnote")).toEqual(["Insert footnote"]);
    expect(labelsFor("note")).toEqual(["Insert footnote"]);
    expect(labelsFor("manual")).toEqual(["User guide"]);
  });
  it("keeps every command for an empty search, and none for a word no command has", () => {
    expect(labelsFor("")).toHaveLength(COMMANDS.length);
    expect(labelsFor("   ")).toHaveLength(COMMANDS.length);
    expect(labelsFor("zzzz")).toEqual([]);
    expect(groupCommands(COMMANDS, "zzzz")).toEqual([]);
  });
  it("finds a go-to row inside its title where the words are glued or unspaced", () => {
    expect(labelsFor("03")).toEqual(["Go to Ch03"]);
    expect(labelsFor("ch 03")).toEqual(["Go to Ch03"]);
    expect(labelsFor("引言")).toEqual(["Go to 第一章引言"]);
    expect(labelsFor("מבוא")).toEqual(["Go to המבוא"]);
  });
  it("finds a go-to row by several words, each anywhere in its title and in any order", () => {
    const titles = ["הפרק הראשון", "الفصل الأول", "المقدمة", "第一章：背景与引言", "Ch03", "L'école d'été", "The art of war"];
    const rows = titles.map((title) => cmd("entry:" + title, "Go to " + title, "Sections"));
    const found = (query: string) => groupCommands(rows, query).flatMap((g) => g.items.map((c) => c.label.slice(6)));
    expect(found("פרק ראשון")).toEqual(["הפרק הראשון"]);
    expect(found("ראשון פרק")).toEqual(["הפרק הראשון"]);
    expect(found("فصل اول")).toEqual(["الفصل الأول"]);
    expect(found("مقدمة")).toEqual(["المقدمة"]);
    expect(found("第一章 引言")).toEqual(["第一章：背景与引言"]);
    expect(found("go to 引言")).toEqual(["第一章：背景与引言"]);
    expect(found("go to 03")).toEqual(["Ch03"]);
    expect(found("sections 03")).toEqual(["Ch03"]);
    expect(found("cole ete")).toEqual(["L'école d'été"]);
    // Every word is needed, a word never runs over a space, and "Go to" itself is matched from its start.
    expect(found("פרק שני")).toEqual([]);
    expect(found("heart")).toEqual([]);
    expect(found("o")).toEqual(["L'école d'été", "The art of war"]);
  });
  it("finds no go-to row for a search without a word", () => {
    for (const query of ["?", "---", "'", "："]) expect(labelsFor(query), query).toEqual([]);
  });
  it("still finds a command only from the start of a word", () => {
    expect(labelsFor("argin")).toEqual([]);
    expect(labelsFor("anual")).toEqual([]);
  });
  it("reads the search once, not once for each of a thousand sections", () => {
    const rows = Array.from({ length: 1000 }, (_, i) => cmd("entry:" + i, "Go to Part " + i, "Sections"));
    const query = "a long pasted passage";
    const folds = vi.spyOn(String.prototype, "normalize");
    groupCommands(rows, query);
    const reads = folds.mock.contexts.filter((text) => String(text) === query).length;
    folds.mockRestore();
    expect(reads).toBeLessThanOrEqual(2);
  });
});
