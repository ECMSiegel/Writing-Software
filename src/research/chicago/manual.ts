import type { CitationMode, CitationPart } from "./types";
import type { Source } from "../types";
export const manualPlaceholders = new WeakSet<CitationPart[]>();
export const manualRequired = (s: Source, mode: CitationMode): CitationPart[] => {
  const parts = [
    { text: `[Manual ${mode === "bibliography" ? "bibliography entry" : mode === "short" ? "short note" : "note"} required: ${s.title.trim() || "Untitled source"}]` },
  ];
  manualPlaceholders.add(parts);
  return parts;
};
