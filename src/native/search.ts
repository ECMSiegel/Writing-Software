import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

export type Hit = {
  projectId: string;
  projectTitle: string;
  entryId: string;
  entryTitle: string;
  snippet: string;
  offset: number;
};

// Browser preview stand-in: searches a list of plain texts that a spec or the preview supplies.
type PreviewText = Omit<Hit, "snippet" | "offset"> & { text: string };
let preview: PreviewText[] = [];
/** Preview and tests only: the texts the stand-in searches. */
export function seedPreviewSearch(texts: PreviewText[]) {
  preview = texts.map((t) => ({ ...t }));
}

export async function searchProjects(query: string, limit: number): Promise<Hit[]> {
  if (desktop) return invoke<Hit[]>("search_projects", { query, limit });
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const hits: Hit[] = [];
  for (const { text, ...rest } of preview) {
    const offset = text.toLowerCase().indexOf(needle);
    if (offset < 0) continue;
    hits.push({ ...rest, snippet: text.slice(Math.max(0, offset - 30), offset + needle.length + 30), offset });
    if (hits.length >= limit) break;
  }
  return hits;
}
