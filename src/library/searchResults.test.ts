import { afterEach, describe, expect, it } from "vitest";
import { setDesktopForTesting } from "../storage";
import { searchProjects, seedPreviewSearch } from "../native/search";
import { groupSearchResults } from "./SearchResults";

describe("project search preview", () => {
  afterEach(() => {
    seedPreviewSearch([]);
    setDesktopForTesting(false);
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
    expect(hit.snippet).toBe(Array.from(text).slice(12, 92 + "find the phrase".length + 80).join(""));
  });

  it("returns no hits when the limit is zero", async () => {
    setDesktopForTesting(false);
    seedPreviewSearch([
      { projectId: "p1", projectTitle: "One", entryId: "e1", entryTitle: "Opening", text: "find me" },
    ]);

    await expect(searchProjects("find", 0)).resolves.toEqual([]);
  });

  it("floors a fractional limit instead of exceeding it", async () => {
    setDesktopForTesting(false);
    seedPreviewSearch([
      { projectId: "p1", projectTitle: "One", entryId: "e1", entryTitle: "First", text: "find me" },
      { projectId: "p2", projectTitle: "Two", entryId: "e2", entryTitle: "Second", text: "find me" },
    ]);

    await expect(searchProjects("find", 1.5)).resolves.toHaveLength(1);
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
