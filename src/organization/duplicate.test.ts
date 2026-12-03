import { describe, expect, it, vi } from "vitest";
import { emptyDoc, newProject, validateProject, type Entry } from "../model";
import {
  duplicateEntry,
  duplicateProject,
  duplicateProjectWithAssets,
} from "./duplicate";

const withEntry = (project = newProject("Draft"), item?: Partial<Entry>) => {
  const original = { ...project.entries[0], title: "Chapter", ...item };
  return {
    project: { ...project, entries: [original], order: [original.id] },
    original,
  };
};

describe("duplicateEntry", () => {
  it("copies a fragment right after the original and leaves a valid project", () => {
    const base = newProject("Draft");
    const frag = (title: string): Entry => ({
      ...base.entries[0],
      id: crypto.randomUUID(),
      title,
      kind: "fragment",
      content: emptyDoc(),
      text: "",
    });
    const one = frag("One");
    const two = frag("Two");
    const project = { ...base, entries: [...base.entries, one, two] };
    validateProject(project);

    const copy = duplicateEntry(project, one.id);

    expect(() => validateProject(copy)).not.toThrow();
    expect(copy.order).toEqual(project.order);
    expect(
      copy.entries.filter((e) => e.kind === "fragment").map((e) => e.title),
    ).toEqual(["One", "One copy", "Two"]);
  });

  it("copies a section after the original in its custom header with new ids", () => {
    const { project, original } = withEntry(newProject("Draft"), {
      group: "part-two",
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "footnoteReference", attrs: { id: "note-1" } }],
          },
        ],
      },
    });
    project.groups = [{ id: "part-two", title: "Part Two" }];
    project.research!.footnotes = [{ id: "note-1", text: "A note" }];
    project.annotations = [
      {
        id: "comment-1",
        entryId: original.id,
        quote: "quoted",
        text: "Comment",
        resolved: false,
        createdAt: "2026-01-01T00:00:00.000Z",
        kind: "comment",
        anchor: {
          version: 1,
          from: 1,
          to: 7,
          entryRevision: 1,
          prefix: "",
          suffix: ".",
          status: "attached",
        },
      },
    ];

    const copy = duplicateEntry(project, original.id);

    expect(copy.order).toEqual([original.id, copy.entries[1].id]);
    expect(copy.entries[1]).toMatchObject({
      kind: "section",
      title: "Chapter copy",
      group: "part-two",
    });
    expect(copy.entries[1].id).not.toBe(original.id);
    const newNoteId = (
      copy.entries[1].content.content?.[0].content?.[0].attrs as { id: string }
    ).id;
    expect(newNoteId).not.toBe("note-1");
    expect(
      copy.research?.footnotes.find((note) => note.id === newNoteId)?.text,
    ).toBe("A note");
    expect(copy.annotations).toHaveLength(2);
    expect(copy.annotations?.[1].id).not.toBe("comment-1");
    expect(copy.annotations?.[1].entryId).toBe(copy.entries[1].id);
    expect(copy.annotations?.[1].anchor).toEqual(
      project.annotations?.[0].anchor,
    );
    expect(copy.revision).toBe(project.revision + 1);
  });

  it("throws when the entry does not belong to the project", () => {
    expect(() => duplicateEntry(newProject("Draft"), "missing")).toThrow(
      /entry/i,
    );
  });
});

describe("duplicateProject", () => {
  it("creates a fresh project identity while preserving content and supplied assets", () => {
    const project = newProject("Draft");
    project.entries[0].content = emptyDoc();
    const assets = [
      {
        id: "a".repeat(64),
        meta: {
          mime: "image/png" as const,
          byteLength: 1,
          width: 1,
          height: 1,
        },
        bytes: new Uint8Array([1]),
      },
    ];

    const copy = duplicateProject(project, assets);

    expect(copy.project.id).not.toBe(project.id);
    expect(copy.project.revision).toBe(1);
    expect(copy.project.title).toBe("Draft copy");
    expect(copy.project.entries).toEqual(project.entries);
    expect(copy.assets).toEqual(assets);
  });

  it("copies PDF and saved-page bytes into the new project's scoped attachments", async () => {
    const project = newProject("Research");
    project.research!.sources = [
      {
        id: "book-1",
        kind: "book",
        title: "A scanned book",
        authors: [],
        pdf: { assetId: "b".repeat(64), name: "book.pdf", byteLength: 8 },
      },
      {
        id: "web-1",
        kind: "website",
        title: "A saved page",
        authors: [],
        url: "https://example.test/",
        snapshot: {
          assetId: "c".repeat(64),
          fetchedAt: "2026-01-02T03:04:05.000Z",
        },
      },
    ];
    project.research!.pdfs = [
      {
        id: "pdf-2",
        name: "appendix.pdf",
        assetId: "d".repeat(64),
        byteLength: 8,
      },
    ];
    const pdf = {
      id: "b".repeat(64),
      meta: {
        mime: "application/pdf" as const,
        byteLength: 8,
        width: 0 as const,
        height: 0 as const,
      },
      bytes: new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]),
    };
    const pageCopy = {
      id: "c".repeat(64),
      meta: { mime: "text/html" as const, byteLength: 12, width: 0, height: 0 },
      bytes: new Uint8Array([
        60, 104, 116, 109, 108, 62, 60, 47, 104, 116, 109, 108,
      ]),
    };
    const extraPdf = { ...pdf, id: "d".repeat(64) };
    const createProjectWithAssets = vi.fn(async () => {});

    const { project: copy, missing } = await duplicateProjectWithAssets(project, [], {
      readPdf: vi.fn(async (projectId, id) => {
        expect(projectId).toBe(project.id);
        return id === pdf.id ? pdf : extraPdf;
      }),
      readPageCopy: vi.fn(async (projectId, sourceId, id) => {
        expect(projectId).toBe(project.id);
        expect(sourceId).toBe("web-1");
        expect(id).toBe(pageCopy.id);
        return pageCopy;
      }),
      createProjectWithAssets,
    });

    expect(copy.id).not.toBe(project.id);
    expect(missing).toEqual([]);
    // PDFs go in the same create step as the page copy, so the copy exists whole or not at all.
    expect(createProjectWithAssets).toHaveBeenCalledTimes(1);
    expect(createProjectWithAssets).toHaveBeenCalledWith(copy, [
      pageCopy,
      pdf,
      extraPdf,
    ]);
  });

  it("copies what exists and names a PDF that is missing from the store", async () => {
    const project = newProject("Old import");
    project.research!.sources = [
      {
        id: "book-1",
        kind: "book",
        title: "A book",
        authors: [],
        pdf: { assetId: "b".repeat(64), name: "book.pdf", byteLength: 8 },
      },
    ];
    project.research!.pdfs = [
      { id: "pdf-2", name: "appendix.pdf", assetId: "d".repeat(64), byteLength: 8 },
    ];
    const extraPdf = {
      id: "d".repeat(64),
      meta: { mime: "application/pdf" as const, byteLength: 8, width: 0 as const, height: 0 as const },
      bytes: new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]),
    };
    const createProjectWithAssets = vi.fn(async () => {});

    const { project: copy, missing } = await duplicateProjectWithAssets(project, [], {
      readPdf: vi.fn(async (_projectId, id) => {
        if (id === extraPdf.id) return extraPdf;
        throw new Error("This PDF is not stored in this project.");
      }),
      readPageCopy: vi.fn(),
      createProjectWithAssets,
    });

    expect(createProjectWithAssets).toHaveBeenCalledWith(copy, [extraPdf]);
    expect(copy.research!.sources[0].pdf).toEqual(project.research!.sources[0].pdf);
    expect(missing).toEqual(["book.pdf"]);
  });

  it("counts both not-stored messages (browser and native) as missing", async () => {
    const project = newProject("Old import");
    project.research!.pdfs = [
      { id: "pdf-1", name: "one.pdf", assetId: "d".repeat(64), byteLength: 8 },
      { id: "pdf-2", name: "two.pdf", assetId: "e".repeat(64), byteLength: 8 },
    ];
    const createProjectWithAssets = vi.fn(async () => {});

    const { missing } = await duplicateProjectWithAssets(project, [], {
      readPdf: vi.fn(async (_projectId, id) => {
        if (id === "d".repeat(64))
          throw new Error("This PDF is not stored in this project.");
        throw "This image is not stored in the project.";
      }),
      readPageCopy: vi.fn(),
      createProjectWithAssets,
    });

    expect(createProjectWithAssets).toHaveBeenCalledTimes(1);
    expect(missing).toEqual(["one.pdf", "two.pdf"]);
  });

  it("stops the copy when a PDF cannot be read for another reason", async () => {
    const project = newProject("Old import");
    project.research!.pdfs = [
      { id: "pdf-1", name: "one.pdf", assetId: "d".repeat(64), byteLength: 8 },
    ];
    const createProjectWithAssets = vi.fn(async () => {});

    await expect(
      duplicateProjectWithAssets(project, [], {
        readPdf: vi.fn(async () => {
          throw new Error("disk I/O error");
        }),
        readPageCopy: vi.fn(),
        createProjectWithAssets,
      }),
    ).rejects.toThrow("disk I/O error");
    expect(createProjectWithAssets).not.toHaveBeenCalled();
  });

  it("skips a saved page copy that is not stored and names it", async () => {
    const project = newProject("Old import");
    project.research!.sources = [
      {
        id: "web-1",
        kind: "website",
        title: "A saved page",
        authors: [],
        url: "https://example.test/",
        snapshot: { assetId: "c".repeat(64), fetchedAt: "2026-01-02T03:04:05.000Z" },
      },
    ];
    const createProjectWithAssets = vi.fn(async () => {});

    const { project: copy, missing } = await duplicateProjectWithAssets(project, [], {
      readPdf: vi.fn(),
      readPageCopy: vi.fn(async () => {
        throw new Error("This source page copy is not stored in the project.");
      }),
      createProjectWithAssets,
    });

    expect(createProjectWithAssets).toHaveBeenCalledTimes(1);
    expect(createProjectWithAssets).toHaveBeenCalledWith(copy, []);
    expect(copy.research!.sources[0].snapshot).toEqual(
      project.research!.sources[0].snapshot,
    );
    expect(missing).toEqual(["A saved page"]);
  });

  it("names a missing PDF and a missing page copy together", async () => {
    const project = newProject("Old import");
    project.research!.sources = [
      {
        id: "book-1",
        kind: "book",
        title: "A book",
        authors: [],
        pdf: { assetId: "b".repeat(64), name: "book.pdf", byteLength: 8 },
      },
      {
        id: "web-1",
        kind: "website",
        title: "A saved page",
        authors: [],
        url: "https://example.test/",
        snapshot: { assetId: "c".repeat(64), fetchedAt: "2026-01-02T03:04:05.000Z" },
      },
    ];
    const createProjectWithAssets = vi.fn(async () => {});

    const { missing } = await duplicateProjectWithAssets(project, [], {
      readPdf: vi.fn(async () => {
        throw new Error("This PDF is not stored in this project.");
      }),
      readPageCopy: vi.fn(async () => {
        throw new Error("This source page copy is not stored in the project.");
      }),
      createProjectWithAssets,
    });

    expect(createProjectWithAssets).toHaveBeenCalledTimes(1);
    expect(missing).toEqual(["book.pdf", "A saved page"]);
  });

  it("stops the copy when a page copy cannot be read for another reason", async () => {
    const project = newProject("Old import");
    project.research!.sources = [
      {
        id: "web-1",
        kind: "website",
        title: "A saved page",
        authors: [],
        url: "https://example.test/",
        snapshot: { assetId: "c".repeat(64), fetchedAt: "2026-01-02T03:04:05.000Z" },
      },
    ];
    const createProjectWithAssets = vi.fn(async () => {});

    await expect(
      duplicateProjectWithAssets(project, [], {
        readPdf: vi.fn(),
        readPageCopy: vi.fn(async () => {
          throw new Error("disk I/O error");
        }),
        createProjectWithAssets,
      }),
    ).rejects.toThrow("disk I/O error");
    expect(createProjectWithAssets).not.toHaveBeenCalled();
  });

  it("leaves no copy when the create step fails", async () => {
    const project = newProject("Draft");
    const createProjectWithAssets = vi.fn(async () => {
      throw new Error("disk full");
    });
    await expect(
      duplicateProjectWithAssets(project, [], {
        readPdf: vi.fn(),
        readPageCopy: vi.fn(),
        createProjectWithAssets,
      }),
    ).rejects.toThrow("disk full");
    expect(createProjectWithAssets).toHaveBeenCalledTimes(1);
  });
});
