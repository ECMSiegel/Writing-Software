import { entry, newProject, textOf, type Project } from "../model";
import { emptyResearch } from "../research/types";
import type { WritingTemplate } from "../templates";

export function buildProjectFromTemplate(title: string, template: WritingTemplate): Project {
  const p = newProject(title);
  p.templateId = template.id;
  p.documentSettings = { ...template.settings };
  if (template.citationStyle === "apa") p.research = { ...(p.research ?? emptyResearch()), citationStyle: "apa" };
  p.entries = template.sections.map((section) => ({
    ...entry("section", section.title),
    content: structuredClone(section.content),
    text: textOf(section.content),
  }));
  p.order = p.entries.map((e) => e.id);
  if (template.id === "chicago") {
    p.entries[0].content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: {
            textAlign: "center",
            firstLineIndent: "0",
            spaceBefore: "144pt",
            spaceAfter: "48pt",
          },
          content: [{ type: "text", text: title }],
        },
        ...["[Your name]", "[Course]", "[Instructor]", "[Date]"].map(
          (text) => ({
            type: "paragraph",
            attrs: { textAlign: "center", firstLineIndent: "0" },
            content: [{ type: "text", text }],
          }),
        ),
      ],
    };
    p.entries[0].text = textOf(p.entries[0].content);
  }
  p.pageLayout = {
    mode: "pages",
    paper: "letter",
    margin: template.settings.marginInches * 96,
    zoom: 100,
  };
  return p;
}
