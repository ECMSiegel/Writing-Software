import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

export type Peek = { title: string; sections: { title: string; words: number }[]; opening: string };

// Browser preview stand-in: peeks come from what a spec or the preview supplies.
const preview = new Map<string, Peek>();
/** Preview and tests only. */
export function seedPreviewPeek(id: string, peek: Peek) {
  preview.set(id, peek);
}

export async function peekProject(id: string): Promise<Peek> {
  if (desktop) return invoke<Peek>("peek_project", { id });
  return preview.get(id) ?? { title: "", sections: [], opening: "" };
}
