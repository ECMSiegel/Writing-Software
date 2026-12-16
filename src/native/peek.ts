import { invoke } from "@tauri-apps/api/core";
import { desktop, storage } from "../storage";
import { entryWords, type Entry, type Project } from "../model";

export type Peek = {
  title: string;
  sections: { title: string; words: number }[];
  opening: string;
};

// Browser preview stand-in: peeks come from what a spec or the preview supplies.
const preview = new Map<string, Peek>();
/** Preview and tests only. */
export function seedPreviewPeek(id: string, peek: Peek) {
  preview.set(id, peek);
}

/** True when every non-empty line is the project's title or a whole bracketed placeholder, like `[Your name]`. */
export function isPlaceholderPage(text: string, title: string): boolean {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .every((line) => line === title.trim() || (line.startsWith("[") && line.endsWith("]")));
}

export function peekFromProject(project: Project): Peek {
  const byId = new Map(project.entries.map((entry) => [entry.id, entry]));
  const sections = project.order
    .map((entryId) => byId.get(entryId))
    .filter((entry): entry is Entry => entry?.kind === "section");
  const opening = sections.find((entry) => !isPlaceholderPage(entry.text, project.title))?.text ?? "";
  return {
    title: project.title,
    sections: sections.map((entry) => ({
      title: entry.title,
      words: entryWords(entry),
    })),
    opening: Array.from(opening).slice(0, 1200).join(""),
  };
}

export async function peekProject(id: string): Promise<Peek> {
  if (desktop) return invoke<Peek>("peek_project", { id });
  const seeded = preview.get(id);
  if (seeded) return seeded;
  return peekFromProject(await storage.load(id));
}
