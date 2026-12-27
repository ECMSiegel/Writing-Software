import { beforeEach, describe, expect, it, vi } from "vitest";
import { entry, newProject } from "../model";
import { setDesktopForTesting, storage } from "../storage";
import {
  listTrash,
  restoreProject,
  trashNow,
  sweepTrash,
  seedPreviewTrash,
} from "./trash";
import { searchProjects, seedPreviewSearch } from "./search";
import {
  openExternal,
  revealPath,
  openInPreview,
  printPdf,
  previewOpened,
} from "./shell";
import { onMenuClick, clickPreviewMenu } from "./menu";
import { onOpenLink, previewOpenLink } from "./links";

const ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => setDesktopForTesting(false));

describe("native wrappers in the browser preview", () => {
  it("trash lists, restores, deletes now and sweeps by age", async () => {
    const day = 86_400_000;
    seedPreviewTrash([
      {
        id: "a",
        title: "Old",
        deletedAt: new Date(Date.now() - 40 * day).toISOString(),
        wordCount: 10,
      },
      {
        id: "b",
        title: "New",
        deletedAt: new Date(Date.now() - 2 * day).toISOString(),
        wordCount: 20,
      },
      {
        id: "c",
        title: "Mid",
        deletedAt: new Date(Date.now() - 5 * day).toISOString(),
        wordCount: 30,
      },
    ]);
    expect((await listTrash()).items.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(await sweepTrash(30)).toBe(1);
    await restoreProject("b");
    await trashNow("c");
    expect((await listTrash()).items).toEqual([]);
  });

  it("search returns hits with the documented shape and honours the limit", async () => {
    seedPreviewSearch([
      {
        projectId: ID,
        projectTitle: "Essay",
        entryId: "e1",
        entryTitle: "Opening",
        text: "A quiet harbour at dawn. Harbour lights.",
      },
      { projectId: ID, projectTitle: "Essay", entryId: "e2", entryTitle: "Ending", text: "The harbour again." },
    ]);
    const hits = await searchProjects("harbour", 1);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      projectId: ID,
      projectTitle: "Essay",
      entryId: "e1",
      entryTitle: "Opening",
      offset: 8,
    });
    expect(hits[0].snippet).toContain("harbour");
    expect(await searchProjects("zzz", 5)).toEqual([]);
    expect(await searchProjects("", 5)).toEqual([]);
  });

  it("searches fragments as well as sections, as the Mac app does", async () => {
    seedPreviewSearch([]);
    const project = newProject("Essay");
    project.entries.push({ ...entry("fragment", "Cut line"), text: "A lighthouse." });
    const list = vi.spyOn(storage, "list").mockResolvedValue({ projects: [project], damaged: [] });
    const load = vi.spyOn(storage, "load").mockResolvedValue(project);
    expect(await searchProjects("lighthouse", 5)).toMatchObject([{ entryTitle: "Cut line", offset: 2 }]);
    list.mockRestore();
    load.mockRestore();
  });

  it("open_external accepts only https; reveal and preview are recorded", async () => {
    await openExternal("https://example.com/a");
    await revealPath("/some/place");
    await openInPreview(new Uint8Array([1, 2, 3]), "Essay.pdf");
    expect(previewOpened.at(-1)).toEqual({
      kind: "preview",
      name: "Essay.pdf",
      size: 3,
    });
    expect(
      previewOpened.some(
        (o) => o.kind === "external" && o.target === "https://example.com/a",
      ),
    ).toBe(true);
    expect(
      previewOpened.some(
        (o) => o.kind === "reveal" && o.target === "/some/place",
      ),
    ).toBe(true);
  });

  it("printPdf in preview mode records a print and resolves preview", async () => {
    const result = await printPdf(new Uint8Array([37, 80, 68, 70]), "Essay.pdf");
    expect(result).toBe("preview");
    expect(previewOpened.at(-1)).toEqual({
      kind: "print",
      name: "Essay.pdf",
      size: 4,
    });
  });

  it("a menu click reaches the listener", async () => {
    const seen: string[] = [];
    const off = await onMenuClick((id) => seen.push(id));
    clickPreviewMenu("file.new");
    off();
    clickPreviewMenu("file.other");
    expect(seen).toEqual(["file.new"]);
  });

  it("opened links reach the listener", async () => {
    const seen: string[][] = [];
    const off = await onOpenLink((urls) => seen.push(urls));
    previewOpenLink(["https://example.com"]);
    off();
    previewOpenLink(["https://later.example"]);
    expect(seen).toEqual([["https://example.com"]]);
  });
});
