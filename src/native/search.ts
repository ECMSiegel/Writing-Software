import { invoke } from "@tauri-apps/api/core";
import { desktop, storage } from "../storage";
import type { Entry } from "../model";
import { makeSnippet } from "../organization/replaceAll";
import { foldWithOffsets } from "../library/searchMarks";
import { home } from "../storeHomes/home";
import type { KeptWords } from "../storeHomes/types";

export type Hit = {
  projectId: string;
  projectTitle: string;
  entryId: string;
  entryTitle: string;
  snippet: string;
  offset: number;
};

/** The Mac app's answer to a search that a newer one ended (src-tauri/src/search.rs). */
export const SEARCH_REPLACED = "A newer search took its place.";

// Browser preview stand-in: searches a list of plain texts that a spec or the preview supplies.
type PreviewText = Omit<Hit, "snippet" | "offset"> & { text: string };
let preview: PreviewText[] = [];
/** Preview and tests only: the texts the stand-in searches. */
export function seedPreviewSearch(texts: PreviewText[]) {
  preview = texts.map((t) => ({ ...t }));
}

/**
 * The web version looks through every project itself: `kept` is what its caller holds for the next search while the search
 * box is open, and `stop` answers true once a newer search has taken this one's place.
 */
export async function searchProjects(
  query: string, limit: number, kept: KeptWords = new Map(), stop = () => false,
): Promise<Hit[]> {
  const maxHits = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  if (desktop) return invoke<Hit[]>("search_projects", { query, limit: maxHits });
  const needle = query.trim().toLowerCase();
  if (!needle || maxHits === 0) return [];
  const hits: Hit[] = [];
  if (preview.length > 0) {
    for (const { text, ...rest } of preview) {
      const match = findPhrase(text, needle);
      if (!match) continue;
      hits.push({ ...rest, snippet: snippet(text, match.start, match.end), offset: match.start });
      if (hits.length >= maxHits) break;
    }
    return hits;
  }
  const found = await home().findSections?.(needle, maxHits, kept, stop);
  if (found) return found.flatMap(({ projectId, projectTitle, section }) => hitIn(projectId, projectTitle, section, needle) ?? []);
  // Browser preview has no Rust index, so search its isolated project store on demand.
  const { projects } = await storage.list();
  for (const summary of projects) {
    const project = await storage.load(summary.id);
    for (const entry of project.entries as Entry[]) {
      const searched = entry.kind === "section" || entry.kind === "fragment"; // the two the Mac searches (search.rs)
      const hit = searched && hitIn(project.id, project.title, entry, needle);
      if (hit) hits.push(hit);
      if (hits.length >= maxHits) return hits;
    }
  }
  return hits;
}

function hitIn(projectId: string, projectTitle: string, { id, title, text }: Entry, needle: string): Hit | undefined {
  const match = findPhrase(text, needle);
  return match && {
    projectId, projectTitle, entryId: id, entryTitle: title,
    snippet: snippet(text, match.start, match.end), offset: match.start,
  };
}

function findPhrase(text: string, needle: string): { start: number; end: number } | undefined {
  // A capital sigma that ends a word lower-cases to ς: the same letter as σ, and as long.
  const lowered = text.toLowerCase().replaceAll("ς", "σ");
  const index = lowered.indexOf(needle.replaceAll("ς", "σ"));
  if (index < 0) return undefined;

  const { starts, ends } = foldWithOffsets(text);
  return { start: starts[index] ?? 0, end: ends[index + needle.length - 1] ?? text.length };
}

function snippet(text: string, start: number, end: number): string {
  return makeSnippet(text, start, end, 80);
}
