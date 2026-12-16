import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DROP_EXTENSIONS,
  WRITING_DROP_EXTENSIONS,
  dropProblem,
  readDroppedPath,
  readDroppedPdf,
  researchDropProblem,
} from "./dropImport";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const ONE_AT_A_TIME = "Drop one file at a time.";
const WRONG_TYPE = "Writing Software can import .txt, .md, .docx, .html or .zip files.";

describe("dropped file check", () => {
  it("accepts one file with an allowed extension, ignoring case", () => {
    expect(dropProblem(["Draft.MD"])).toBeNull();
  });
  it("refuses a file type the importer cannot read", () => {
    expect(dropProblem(["Paper.pdf"])).toBe(WRONG_TYPE);
  });
  it("points a project JSON file to Recover", () => {
    expect(dropProblem(["HT Chicago.json"])).toContain("Recover from a project.json file");
  });
  it("refuses two files", () => {
    expect(dropProblem(["a.md", "b.md"])).toBe(ONE_AT_A_TIME);
  });
  it("refuses an empty drop", () => {
    expect(dropProblem([])).toBe(ONE_AT_A_TIME);
  });
  it("accepts .markdown", () => {
    expect(dropProblem(["Notes.markdown"])).toBeNull();
  });
  it("accepts .htm", () => {
    expect(dropProblem(["page.htm"])).toBeNull();
  });
  it("lists exactly the importer's seven writing extensions", () => {
    expect(WRITING_DROP_EXTENSIONS).toEqual([".txt", ".md", ".markdown", ".docx", ".html", ".htm", ".zip"]);
  });
  it("lists the ten native read extensions, in the same order as src-tauri/src/dropped.rs", () => {
    expect(DROP_EXTENSIONS).toEqual([
      ".txt", ".md", ".markdown", ".docx", ".html", ".htm", ".zip", ".ris", ".enw", ".xml",
    ]);
  });
  it("refuses a dropped notes.xml as writing", () => {
    expect(dropProblem(["notes.xml"])).toBe(WRONG_TYPE);
  });
});

describe("research file drops", () => {
  it.each(["references.ris", "references.enw", "references.xml"])(
    "accepts %s for research import only",
    (name) => {
      expect(researchDropProblem([name])).toBeNull();
      expect(dropProblem([name])).toBe(WRONG_TYPE);
    },
  );
});

describe("native drop routing", () => {
  beforeEach(() => invoke.mockReset());

  it("reads a dropped PDF through the PDF-only command, never the importer one", async () => {
    invoke.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
    const file = await readDroppedPdf("/Users/me/Papers/Paper.pdf");
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("read_dropped_pdf", { path: "/Users/me/Papers/Paper.pdf" });
    expect(file.name).toBe("Paper.pdf");
    expect(file.type).toBe("application/pdf");
    expect(file.size).toBe(4);
  });

  it("keeps the writing importer on its own command", async () => {
    invoke.mockResolvedValue(new Uint8Array([35]));
    await readDroppedPath("/Users/me/Draft.md");
    expect(invoke).toHaveBeenCalledWith("read_dropped_file", { path: "/Users/me/Draft.md" });
  });
});
