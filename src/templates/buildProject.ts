import { defaultPageLayout } from "../editor/formatting";
import { entry, newProject, textOf, type Project } from "../model";
import { equalMargins } from "../page/margins";
import { exportSettings } from "../research/documentSettingsDefaults";
import type { WritingTemplate } from "../templates";

/** A template of the person's own: the section titles, document settings, paper and margins of `p`, and none of its words. */
export function templateFromProject(name: string, p: Project): WritingTemplate {
  const { paper = "letter", margins, marginsLinked } = p.pageLayout ?? {};
  return {
    id: crypto.randomUUID(),
    name,
    description: "Your saved section structure and document settings.",
    custom: true, citationStyle: p.research?.citationStyle === "apa" ? "apa" : undefined,
    settings: exportSettings(p.documentSettings),
    page: { paper, ...(margins && { margins }), ...(marginsLinked !== undefined && { marginsLinked }) },
    sections: p.order.map((id) => ({
      title: p.entries.find((e) => e.id === id)!.title,
      content: { type: "doc", content: [{ type: "paragraph" }] },
    })),
  };
}

export function buildProjectFromTemplate(title: string, template: WritingTemplate): Project {
  const p = newProject(title);
  p.templateId = template.id;
  p.documentSettings = { ...template.settings };
  if (template.citationStyle === "apa") p.research = { ...p.research!, citationStyle: "apa" };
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
  // A template of 0.7.0 has its separate margins in the settings only.
  const { margins, marginInches } = template.settings;
  p.pageLayout = {
    ...defaultPageLayout, mode: "pages", margin: marginInches * 96,
    ...(margins && { margins: { top: margins.top * 96, right: margins.right * 96, bottom: margins.bottom * 96, left: margins.left * 96 }, marginsLinked: equalMargins(margins) }),
    ...structuredClone(template.page),
  };
  return p;
}
