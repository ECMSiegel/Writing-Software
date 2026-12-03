import { describe, expect, it, vi } from "vitest";
import { emptyDoc, newProject, validateProject, type Entry } from "../model";
import {
  duplicateEntry,
  duplicateProject,
  duplicateProjectWithAssets,
  recoveredProject,
  renewEntryIds,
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
    expect(copy.project.entries).toHaveLength(project.entries.length);
    copy.project.entries.forEach((entry, i) => {
      const old = project.entries[i];
      expect(entry.id).not.toBe(old.id);
      expect(entry).toMatchObject({
        title: old.title,
        content: old.content,
        text: old.text,
        kind: old.kind,
      });
    });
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

const DATE = "2026-01-01T00:00:00.000Z";
const UUID_RE = /^[0-9a-f-]{36}$/;
/** Ids that name no entry in the fixture (a deleted section, a foreign project). */
const GONE_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_PROJECT_ID = "00000000-0000-4000-8000-000000000002";

/** Freezes a value and everything inside it, so any write to it throws in strict mode. */
const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === "object" && !ArrayBuffer.isView(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

/** A project holding every kind of reference to an entry id that the remap must handle. */
const richProject = () => {
  const base = newProject("Draft");
  const section1: Entry = {
    ...base.entries[0],
    id: crypto.randomUUID(),
    title: "One",
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "quoted text" },
            { type: "footnoteReference", attrs: { id: "note-1" } },
          ],
        },
      ],
    },
    text: "quoted text",
  };
  const section2: Entry = {
    ...base.entries[0],
    id: crypto.randomUUID(),
    title: "Two",
    group: "g1",
    content: emptyDoc(),
    text: "",
  };
  const fragment1: Entry = {
    ...base.entries[0],
    id: crypto.randomUUID(),
    title: "Frag one",
    kind: "fragment",
    content: emptyDoc(),
    text: "",
    origin: {
      sectionId: section1.id,
      sectionTitle: "One",
      from: 1,
      to: 5,
      context: "",
      removedAt: DATE,
    },
    uses: [
      { projectId: base.id, sectionId: section2.id, date: DATE },
      { projectId: OTHER_PROJECT_ID, sectionId: GONE_ID, date: DATE },
    ],
  };
  const fragment2: Entry = {
    ...base.entries[0],
    id: crypto.randomUUID(),
    title: "Frag two",
    kind: "fragment",
    content: emptyDoc(),
    text: "",
    origin: {
      sectionId: GONE_ID,
      sectionTitle: "Deleted",
      from: 1,
      to: 5,
      context: "",
      removedAt: DATE,
    },
  };
  const anchor = {
    version: 1 as const,
    from: 1,
    to: 7,
    entryRevision: 1,
    prefix: "",
    suffix: ".",
    status: "attached" as const,
  };
  const project = {
    ...base,
    entries: [section1, section2, fragment1, fragment2],
    order: [section1.id, section2.id],
    groups: [{ id: "g1", title: "Notes" }],
    research: {
      ...base.research!,
      footnotes: [{ id: "note-1", text: "A note" }],
    },
    annotations: [
      {
        id: "comment-1",
        entryId: section1.id,
        quote: "quoted",
        text: "Comment",
        resolved: false,
        createdAt: DATE,
        kind: "comment" as const,
        anchor,
      },
      {
        id: "comment-2",
        entryId: fragment1.id,
        quote: "quoted",
        text: "Fragment comment",
        resolved: false,
        createdAt: DATE,
        kind: "comment" as const,
        anchor,
      },
    ],
    documentSettings: { frontMatterEnd: section2.id },
  };
  Object.assign(section1, { futureEntryField: "keep" });
  Object.assign(project, { futureField: { keep: 1 } });
  validateProject(project);
  return project;
};

describe("renewEntryIds", () => {
  it("gives every entry, section and fragment alike, a new id in its old position", () => {
    const project = richProject();
    const copy = renewEntryIds(project, crypto.randomUUID());

    expect(copy.entries).toHaveLength(project.entries.length);
    copy.entries.forEach((entry, i) => {
      expect(entry.id).toMatch(UUID_RE);
      expect(entry.id).not.toBe(project.entries[i].id);
      expect(entry.kind).toBe(project.entries[i].kind);
    });
    expect(new Set(copy.entries.map((entry) => entry.id)).size).toBe(4);
  });

  it("maps order through the same new ids, keeping the sequence", () => {
    const project = richProject();
    const copy = renewEntryIds(project, crypto.randomUUID());

    expect(copy.order).toEqual([copy.entries[0].id, copy.entries[1].id]);
  });

  it("rewrites annotation entryId and keeps every other annotation field", () => {
    const project = richProject();
    const copy = renewEntryIds(project, crypto.randomUUID());

    expect(copy.annotations?.[0]).toEqual({
      ...project.annotations![0],
      entryId: copy.entries[0].id,
    });
    expect(copy.annotations?.[1]).toEqual({
      ...project.annotations![1],
      entryId: copy.entries[2].id,
    });
  });

  it("leaves no old entry id anywhere in the copy", () => {
    const project = richProject();
    const copy = renewEntryIds(project, crypto.randomUUID());
    const json = JSON.stringify(copy);

    for (const entry of project.entries)
      expect(json).not.toContain(entry.id);
  });

  it("remaps fragment origin.sectionId, and keeps one that names a deleted section", () => {
    const project = richProject();
    const copy = renewEntryIds(project, crypto.randomUUID());

    expect(copy.entries[2].origin?.sectionId).toBe(copy.entries[0].id);
    expect(copy.entries[3].origin?.sectionId).toBe(GONE_ID);
  });

  it("remaps a fragment use only when its section is in this project", () => {
    const project = richProject();
    const newProjectId = crypto.randomUUID();
    const copy = renewEntryIds(project, newProjectId);

    expect(copy.entries[2].uses?.[0]).toEqual({
      projectId: newProjectId,
      sectionId: copy.entries[1].id,
      date: DATE,
    });
    expect(copy.entries[2].uses?.[1]).toEqual(project.entries[2].uses![1]);
  });

  it("remaps documentSettings.frontMatterEnd, and keeps one that names no entry", () => {
    const project = richProject();
    const copy = renewEntryIds(project, crypto.randomUUID());
    expect(copy.documentSettings?.frontMatterEnd).toBe(copy.entries[1].id);

    const stale = { ...richProject(), documentSettings: { frontMatterEnd: GONE_ID } };
    const staleCopy = renewEntryIds(stale, crypto.randomUUID());
    expect(staleCopy.documentSettings?.frontMatterEnd).toBe(GONE_ID);
  });

  it("keeps header ids, footnotes and every entry's content unchanged", () => {
    const project = richProject();
    const copy = renewEntryIds(project, crypto.randomUUID());

    expect(copy.entries[1].group).toBe("g1");
    expect(copy.groups).toEqual(project.groups);
    expect(copy.research?.footnotes).toEqual(project.research?.footnotes);
    copy.entries.forEach((entry, i) =>
      expect(entry.content).toEqual(project.entries[i].content),
    );
  });

  it("keeps unknown fields on the project and on an entry", () => {
    const project = richProject();
    const copy = renewEntryIds(project, crypto.randomUUID());

    expect((copy as unknown as Record<string, unknown>).futureField).toEqual({ keep: 1 });
    expect((copy.entries[0] as unknown as Record<string, unknown>).futureEntryField).toBe("keep");
  });

  it("sets the new project id and produces a project that validates", () => {
    const project = richProject();
    const newProjectId = crypto.randomUUID();
    const copy = renewEntryIds(project, newProjectId);

    expect(copy.id).toBe(newProjectId);
    expect(() => validateProject(copy)).not.toThrow();
  });

  it("never changes the project it is given", () => {
    const project = deepFreeze(richProject());
    const before = JSON.stringify(project);

    renewEntryIds(project, crypto.randomUUID());

    expect(JSON.stringify(project)).toBe(before);
  });
});

describe("duplicate and import keep the original project unchanged", () => {
  it("duplicateProject and duplicateProjectWithAssets give fresh ids and read the original's attachments", async () => {
    const base = richProject();
    const project = deepFreeze({
      ...base,
      research: {
        ...base.research!,
        pdfs: [{ id: "pdf-1", name: "a.pdf", assetId: "b".repeat(64), byteLength: 8 }],
      },
    });
    const before = JSON.stringify(project);
    const oldIds = project.entries.map((entry) => entry.id);

    const direct = duplicateProject(project, []);
    const directIds = direct.project.entries.map((entry) => entry.id);
    for (const id of oldIds) expect(directIds).not.toContain(id);

    const pdf = {
      id: "b".repeat(64),
      meta: { mime: "application/pdf" as const, byteLength: 8, width: 0 as const, height: 0 as const },
      bytes: new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]),
    };
    const readPdf = vi.fn(async (projectId: string) => {
      expect(projectId).toBe(project.id);
      return pdf;
    });
    const createProjectWithAssets = vi.fn(async (_created: unknown, _assets: unknown) => {});
    const { project: copy } = await duplicateProjectWithAssets(project, [], {
      readPdf,
      readPageCopy: vi.fn(async () => {
        throw new Error("no page copies in this fixture");
      }),
      createProjectWithAssets,
    });

    expect(readPdf).toHaveBeenCalledTimes(1);
    expect(createProjectWithAssets).toHaveBeenCalledTimes(1);
    const copyIds = copy.entries.map((entry) => entry.id);
    for (const id of oldIds) expect(copyIds).not.toContain(id);
    expect(JSON.stringify(project)).toBe(before);
  });

  it("recoveredProject gives a new project, a recovered title and fresh entry ids, and leaves the archive unchanged", () => {
    const archived = deepFreeze(richProject());
    const before = JSON.stringify(archived);

    const imported = recoveredProject(archived);

    expect(imported.id).not.toBe(archived.id);
    expect(imported.title).toBe("Draft (recovered)");
    expect(imported.revision).toBe(1);
    expect(imported.createdAt).toBe(archived.createdAt);
    const oldIds = archived.entries.map((entry) => entry.id);
    imported.entries.forEach((entry) => expect(oldIds).not.toContain(entry.id));
    expect(JSON.stringify(archived)).toBe(before);
  });

  it("importing the same archive twice gives two projects with disjoint entry ids", () => {
    const archived = richProject();

    const first = recoveredProject(archived).entries.map((entry) => entry.id);
    const second = recoveredProject(archived).entries.map((entry) => entry.id);

    expect(first.filter((id) => second.includes(id))).toEqual([]);
  });
});
