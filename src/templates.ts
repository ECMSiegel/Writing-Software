import type { JSONContent } from "@tiptap/react";
import { screenplayAttributes, type PageLayout } from "./editor/formatting";
import {
  defaultDocumentSettings,
  type DocumentSettings,
} from "./research/types";
export type WritingTemplate = {
  id: string;
  name: string;
  description: string;
  sections: { title: string; content: JSONContent }[];
  settings: DocumentSettings;
  /** The paper and the margins (px) of the project it was saved from; absent (built-in, or saved by 0.7.0) means Letter and one margin. */
  page?: Pick<PageLayout, "paper" | "margins" | "marginsLinked">;
  custom?: boolean;
  /** Hidden from the create menu and the Settings picker; still openable by id. */
  hidden?: boolean;
  /** The citation style a project made from this template starts in; absent means Chicago. */
  citationStyle?: "apa";
};
const doc = (): JSONContent => ({ type: "doc", content: [{ type: "paragraph" }] });
const section = (title: string) => ({ title, content: doc() });
/** The APA student title page: the title in bold, a blank line, then the lines a student fills in, all centred. */
const apaTitlePage = (): JSONContent => {
  const centred = { textAlign: "center", firstLineIndent: "0" };
  const line = (text: string) => ({ type: "paragraph", attrs: centred, content: [{ type: "text", text }] });
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { ...centred, spaceBefore: "72pt" },
        content: [{ type: "text", text: "Title of the paper", marks: [{ type: "bold" }] }],
      },
      { type: "paragraph", attrs: centred },
      ...["Your name", "Department, School", "Course number: Course name", "Instructor name", "Due date"].map(line),
    ],
  };
};
export const writingTemplates: WritingTemplate[] = [
  {
    id: "blank",
    name: "Blank",
    description: "One clean writing section.",
    sections: [section("Opening")],
    settings: { ...defaultDocumentSettings, lineSpacing: 1.15 },
  },
  {
    id: "essay",
    name: "Essay",
    description: "Introduction, argument, and conclusion.",
    sections: [
      section("Introduction"),
      section("Argument"),
      section("Conclusion"),
    ],
    settings: { ...defaultDocumentSettings },
    hidden: true,
  },
  {
    id: "chicago",
    name: "Chicago",
    description:
      "12 pt serif, double spacing, one-inch margins, half-inch paragraph indents, notes and bibliography. Instructor requirements take precedence.",
    sections: [
      section("Title page"),
      section("Introduction"),
      section("Main text"),
      section("Conclusion"),
    ],
    settings: { ...defaultDocumentSettings },
  },
  {
    id: "apa",
    name: "APA 7 student paper",
    description:
      "12 pt serif, double spacing, one-inch margins, page number top right, in-text citations and References. Instructor requirements take precedence.",
    sections: [
      { title: "Title page", content: apaTitlePage() },
      section("Introduction"),
      section("Method"),
      section("Results"),
      section("Discussion"),
    ],
    settings: { ...defaultDocumentSettings, pageNumberPosition: "top-right" },
    citationStyle: "apa",
  },
  {
    id: "screenplay",
    name: "Screenplay",
    description:
      "12 pt monospace, single spacing, and a scene-heading starter. Includes scene, action, character, dialogue, and parenthetical styles.",
    sections: [
      {
        title: "Scene 1",
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              attrs: screenplayAttributes("scene"),
              content: [{ type: "text", text: "INT. LOCATION - DAY" }],
            },
          ],
        },
      },
    ],
    settings: {
      ...defaultDocumentSettings,
      font: "mono",
      lineSpacing: 1,
      firstLineIndent: false,
      bibliography: false,
    },
  },
  {
    id: "story",
    name: "Story",
    description: "A chapter-based manuscript.",
    sections: [section("Chapter 1")],
    settings: { ...defaultDocumentSettings, bibliography: false },
    hidden: true,
  },
];
