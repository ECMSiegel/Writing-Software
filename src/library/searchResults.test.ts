import { afterEach, describe, expect, it } from "vitest";
import { setDesktopForTesting } from "../storage";
import { newProject } from "../model";
import { searchProjects, seedPreviewSearch } from "../native/search";
import { memoryStorage } from "../test/memoryStorage";
import { splitMatches } from "./searchMarks";
import { groupSearchResults, searchPending } from "./SearchResults";

const localStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

describe("project search preview", () => {
  it("is pending only while the typed query differs from the searched one or its search is running", () => {
    // Typed a letter: pending until the debounce catches up.
    expect(searchPending("needles", "needle", false)).toBe(true);
    // Deleted it again before the debounce fired and the search for "needle" had finished: results show.
    expect(searchPending("needle", "needle", false)).toBe(false);
    expect(searchPending(" needle ", "needle", false)).toBe(false);
    // Back on a query whose search is still running: still pending.
    expect(searchPending("needle", "needle", true)).toBe(true);
  });

  afterEach(() => {
    seedPreviewSearch([]);
    setDesktopForTesting(false);
    if (localStorageDescriptor) Object.defineProperty(globalThis, "localStorage", localStorageDescriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });

  it("searches section text in the isolated browser project store", async () => {
    setDesktopForTesting(false);
    seedPreviewSearch([]);
    const browserStorage = memoryStorage();
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: browserStorage });
    const project = newProject("Title without the query");
    project.entries[0].text = "needle in the manuscript";
    project.entries[0].content = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: project.entries[0].text }] }],
    };
    browserStorage.setItem(`folio.preview.project.${project.id}`, JSON.stringify(project));

    await expect(searchProjects("needle", 10)).resolves.toMatchObject([
      { projectTitle: project.title, entryTitle: "Opening", offset: 0, snippet: "needle in the manuscript" },
    ]);
  });

  it("matches a whole phrase without case sensitivity and uses UTF-16 offsets", async () => {
    setDesktopForTesting(false);
    const prefix = "x".repeat(90);
    const text = `${prefix}🙂 FIND the phrase ${"y".repeat(90)}`;
    seedPreviewSearch([{
      projectId: "p1", projectTitle: "Essay", entryId: "e1", entryTitle: "Opening", text,
    }]);

    const [hit] = await searchProjects("find the phrase", 10);
    expect(hit.offset).toBe(prefix.length + 2 + 1);
    // The cut at 80 characters falls inside the long runs of letters: both ends move in to whole words
    // (here, the match edges), with an ellipsis on each side.
    expect(hit.snippet).toBe("…FIND the phrase…");
  });

  it("finds a Greek search that ends in a capital sigma inside a longer word, and marks it", async () => {
    setDesktopForTesting(false);
    seedPreviewSearch([
      { projectId: "p1", projectTitle: "Essay", entryId: "e1", entryTitle: "Opening", text: "ΟΔΟΣΤΡΩΜΑ" },
    ]);

    await expect(searchProjects("ΟΔΟΣ", 10)).resolves.toMatchObject([{ offset: 0 }]);
    expect(splitMatches("ΟΔΟΣΤΡΩΜΑ", "ΟΔΟΣ")).toEqual([{ text: "ΟΔΟΣ", hit: true }, { text: "ΤΡΩΜΑ", hit: false }]);
    // The word-ending small sigma, as written in the text, still counts as the same letter.
    expect(splitMatches("οδός", "ΟΔΌΣ")).toEqual([{ text: "οδός", hit: true }]);
  });

  it("groups search hits by project while retaining hit order", () => {
    const hits = [
      { projectId: "p1", projectTitle: "Essay", entryId: "e1", entryTitle: "Opening", snippet: "first", offset: 0 },
      { projectId: "p1", projectTitle: "Essay", entryId: "e2", entryTitle: "Ending", snippet: "last", offset: 5 },
      { projectId: "p2", projectTitle: "Notes", entryId: "e3", entryTitle: "Quote", snippet: "found", offset: 9 },
    ];
    expect(groupSearchResults(hits)).toEqual([
      { projectId: "p1", projectTitle: "Essay", hits: hits.slice(0, 2) },
      { projectId: "p2", projectTitle: "Notes", hits: hits.slice(2) },
    ]);
  });
});
