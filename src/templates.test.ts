import { describe, expect, it } from "vitest";
import { screenplayAttributes } from "./editor/formatting";
import { writingTemplates } from "./templates";

describe("writing templates", () => {
  it("starts a new Screenplay with a Scene line", () => {
    const screenplay = writingTemplates.find((template) => template.id === "screenplay")!;
    const first = screenplay.sections[0]!.content.content![0]!;
    expect(first.attrs).toEqual(screenplayAttributes("scene"));
    expect(first.content![0]).toMatchObject({ type: "text", text: "INT. LOCATION - DAY" });
  });

  it("leaves the other templates' starter paragraphs without a paragraph style", () => {
    for (const template of writingTemplates.filter((t) => t.id !== "screenplay")) {
      for (const section of template.sections) {
        for (const block of section.content.content ?? []) {
          expect(block.attrs?.paragraphStyle, `${template.id}: ${section.title}`).toBeUndefined();
        }
      }
    }
  });
});
