import { beforeEach, describe, expect, it } from "vitest";
import { setDesktopForTesting } from "../storage";
import {
  listTrash,
  restoreProject,
  trashNow,
  sweepTrash,
  seedPreviewTrash,
} from "./trash";
import { backupNow, listBackups } from "./backup";
import { searchProjects, seedPreviewSearch } from "./search";
import { peekProject, seedPreviewPeek } from "./peek";
import { projectHealth } from "./health";
import { folderSources, seedPreviewSources } from "./sources";
import {
  openExternal,
  revealPath,
  openInPreview,
  printPdf,
  previewOpened,
} from "./shell";
import { setAppMenu, onMenuClick, previewMenu, clickPreviewMenu } from "./menu";
import { setDockIcon, previewDockIcon } from "./appicon";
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
    expect((await listTrash()).map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(await sweepTrash(30)).toBe(1);
    await restoreProject("b");
    await trashNow("c");
    expect(await listTrash()).toEqual([]);
  });

  it("backup writes a path and lists it", async () => {
    const path = await backupNow(ID, "/Backups");
    expect(path.startsWith("/Backups/")).toBe(true);
    const items = await listBackups(ID, "/Backups");
    expect(items).toHaveLength(1);
    expect(items[0].path).toBe(path);
    expect(Number.isNaN(Date.parse(items[0].madeAt))).toBe(false);
    expect(await listBackups(ID, "/Elsewhere")).toEqual([]);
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

  it("peek, health and sources return their documented shapes", async () => {
    seedPreviewPeek(ID, {
      title: "Essay",
      sections: [{ title: "Opening", words: 3 }],
      opening: "Keep this.",
    });
    expect(await peekProject(ID)).toEqual({
      title: "Essay",
      sections: [{ title: "Opening", words: 3 }],
      opening: "Keep this.",
    });
    const health = await projectHealth(ID);
    expect(typeof health.savedAt).toBe("string");
    expect(typeof health.revision).toBe("number");
    expect(typeof health.check).toBe("string");
    expect(
      health.safetyCopyAt === null || typeof health.safetyCopyAt === "string",
    ).toBe(true);
    expect(typeof health.readableCopyCurrent).toBe("boolean");
    const source = {
      id: "s1",
      kind: "book" as const,
      title: "Book",
      authors: [],
    };
    seedPreviewSources([
      { projectId: ID, projectTitle: "Essay", sources: [source] },
    ]);
    expect(await folderSources([ID, "other"])).toEqual([
      { projectId: ID, projectTitle: "Essay", sources: [source] },
    ]);
  });

  it("open_external accepts only https; reveal and preview are recorded", async () => {
    await openExternal("https://example.com/a");
    await expect(openExternal("http://example.com")).rejects.toThrow();
    await expect(openExternal("file:///etc/passwd")).rejects.toThrow();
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

  it("menu model is kept and a click reaches the listener", async () => {
    const model = [
      {
        title: "File",
        items: [{ id: "file.new", label: "New", enabled: true }],
      },
    ];
    await setAppMenu(model);
    expect(previewMenu.model).toEqual(model);
    const seen: string[] = [];
    const off = await onMenuClick((id) => seen.push(id));
    clickPreviewMenu("file.new");
    off();
    clickPreviewMenu("file.other");
    expect(seen).toEqual(["file.new"]);
  });

  it("dock icon is recorded and opened links reach the listener", async () => {
    await setDockIcon(new Uint8Array([9]));
    expect(previewDockIcon.size).toBe(1);
    const seen: string[][] = [];
    const off = await onOpenLink((urls) => seen.push(urls));
    previewOpenLink(["https://example.com"]);
    off();
    previewOpenLink(["https://later.example"]);
    expect(seen).toEqual([["https://example.com"]]);
  });
});
