import { newProject } from "../model";
import type { ExportProject } from "./document";

/** A synthetic book for the contents tests: chapters with a level 1 heading, long text and a level 3 heading. */
export function bookProject(chapters = 3, template?: string): ExportProject {
  const p = newProject("Contents test") as ExportProject;
  const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const entries = Array.from({ length: chapters }, (_, i) => ({
    ...p.entries[0],
    id: `c${i}`,
    title: `Chapter ${i + 1}`,
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: `Part ${i + 1}` }] },
        ...Array.from({ length: 14 }, (_, k) => para(`Paragraph ${k} of chapter ${i + 1}. `.repeat(8))),
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Too deep" }] },
      ],
    },
  }));
  p.entries = entries;
  p.order = entries.map((e) => e.id);
  if (template) p.templateId = template;
  return p;
}
