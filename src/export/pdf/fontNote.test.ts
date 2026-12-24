import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => true) }));

import { isTauri } from "@tauri-apps/api/core";
import type { ExportFontSource, ResolvedFont } from "../fontSource";
import { pdfFontNote } from "./fontNote";

const isTauriMock = vi.mocked(isTauri);
const usable: ResolvedFont = {
  bytes: new Uint8Array([1]),
  family: "Futura",
  exact: true,
  embedding: "installable",
};
const source = (face: ResolvedFont | null): ExportFontSource => ({ resolve: vi.fn(async () => face) });

describe("PDF preview typeface note (G7)", () => {
  beforeEach(() => isTauriMock.mockReturnValue(true));

  it("does not mention keywords or a missing choice", async () => {
    expect(await pdfFontNote("serif", "classic", source(null))).toBeNull();
    expect(await pdfFontNote(undefined, "classic", source(null))).toBeNull();
  });

  it("does not mention an embeddable custom face", async () => {
    expect(await pdfFontNote("Futura", "classic", source(usable))).toBeNull();
  });

  it("explains a missing single font file", async () => {
    const note = await pdfFontNote("Futura", "classic", source(null));
    expect(note).toMatchObject({ used: "Times New Roman (as Tinos)" });
    expect(note?.reason).toMatch(/font collection/i);
  });

  it("explains a restricted embedding licence", async () => {
    const note = await pdfFontNote("Futura", "classic", source({ ...usable, embedding: "restricted" }));
    expect(note).toMatchObject({ used: "Times New Roman (as Tinos)" });
    expect(note?.reason).toMatch(/licen[cs]e/i);
  });

  it("says why an unreadable installed face cannot be checked in a browser", async () => {
    isTauriMock.mockReturnValue(false);
    const note = await pdfFontNote("Futura", "classic", source(null));
    expect(note?.reason).toBe("this browser cannot read installed fonts; add the font with Add font...");
  });

  it("names the face each engine uses when the choice cannot be embedded", async () => {
    const classic = await pdfFontNote("Futura", "classic", source(null));
    const typst = await pdfFontNote("Futura", "typst", source(null));
    expect(classic?.used).toBe("Times New Roman (as Tinos)");
    expect(typst?.used).toBe("Times New Roman");
  });
});
