import type { Source } from "../types";
export type CitationPart = { text: string; italic?: boolean };
export type CitationMode = "full" | "short" | "bibliography";
export type KindBuilder = (s: Source, mode: CitationMode, locator: string) => CitationPart[] | null;
export type KindModule = { build: KindBuilder; sortKey?: (s: Source) => string | undefined };
