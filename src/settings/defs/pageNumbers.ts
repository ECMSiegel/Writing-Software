import { createElement } from "react";
import { Dropdown } from "../../components/Dropdown";
import { useOptionalAppContext } from "../../actions/context";
import { FOOTER_TEXT_MAX, type PageNumberStyle } from "../../export/pageLabel";
import type { Project } from "../../model";
import { defineSetting } from "../store";
import { wholeText } from "../../wholeText";

// A value equal to the default removes its key, so a project that never touched these is byte-for-byte what it was.
const withKey = (
  project: Project,
  key: "pageFooterText" | "pageNumberStyle" | "frontMatterEnd",
  value: string,
  isDefault: boolean,
): Project => {
  const { [key]: _drop, ...rest } = project.documentSettings ?? {};
  const { documentSettings: _old, ...others } = project;
  return Object.keys(rest).length || !isDefault
    ? { ...others, documentSettings: isDefault ? rest : { ...rest, [key]: value } }
    : (others as Project);
};

// Export and page view: text in the page footer, beside the page number.
export const pageFooterText = defineSetting<string>({
  id: "page.footerText",
  help: "Up to 60 characters printed at the foot of every page, in Page view and in exports. A first page that shows no number shows no footer text either.",
  reach: "project",
  default: "",
  parse: (raw) => (typeof raw === "string" ? raw.slice(0, FOOTER_TEXT_MAX) : undefined),
  label: "Page footer text",
  tab: "writing",
  group: "This document",
  subgroup: "Page numbers and notes",
  order: 10,
  keywords: ["footer", "page", "text", "running", "export"],
  control: { kind: "text" },
  project: {
    get: (project) => {
      return project.documentSettings?.pageFooterText;
    },
    set: (project, value) => {
      const text = wholeText(value.slice(0, FOOTER_TEXT_MAX));
      return withKey(project, "pageFooterText", text, text === "");
    },
  },
});

export const pageNumberStyle = defineSetting<PageNumberStyle>({
  id: "page.numberStyle",
  help: "Whether pages read \"3\" or \"page 3 of 12\". Page view and exports follow it. This project only.",
  reach: "project",
  default: "n",
  parse: (raw) => (raw === "n" || raw === "n-of-total" ? raw : undefined),
  label: "Page number style",
  tab: "writing",
  group: "This document",
  subgroup: "Page numbers and notes",
  order: 20,
  keywords: ["page x of y", "number", "total", "pages", "export"],
  control: {
    kind: "choice",
    options: [
      { value: "n", label: "3" },
      { value: "n-of-total", label: "page 3 of 12" },
    ],
  },
  project: {
    get: (project) => {
      return project.documentSettings?.pageNumberStyle;
    },
    set: (project, value) => withKey(project, "pageNumberStyle", value, value === "n"),
  },
});

function BodyStartsAt({ value, set }: { value: string; set: (v: string) => void }) {
  const project = useOptionalAppContext()?.project;
  const sections = (project?.order ?? [])
    .map((id) => project?.entries.find((e) => e.id === id && e.kind === "section"))
    .filter((e): e is NonNullable<typeof e> => !!e);
  return createElement(Dropdown, {
    label: "Body starts at",
    value,
    options: [
      { value: "", label: "No front matter" },
      // The first section cannot start the body: there would be nothing before it.
      ...sections.slice(1).map((e) => ({ value: e.id, label: e.title.trim() || "Untitled" })),
    ],
    onChange: set,
  });
}

// Pages before this section are numbered i, ii, iii; the body restarts at 1.
export const frontMatterEnd = defineSetting<string>({
  id: "page.frontMatterEnd",
  help: "Pages before the section you pick are numbered i, ii, iii and the body restarts at 1. The roman numerals appear in PDF and Word.",
  reach: "project",
  default: "",
  parse: (raw) => (typeof raw === "string" ? raw : undefined),
  label: "Body starts at",
  tab: "writing",
  group: "This document",
  subgroup: "Page numbers and notes",
  order: 30,
  keywords: ["roman", "front matter", "preface", "i ii iii", "restart", "numbering"],
  control: { kind: "custom", render: ({ value, set }) => createElement(BodyStartsAt, { value: String(value ?? ""), set: (v) => set(v) }) },
  project: {
    get: (project) => {
      return project.documentSettings?.frontMatterEnd;
    },
    set: (project, value) => withKey(project, "frontMatterEnd", value, value === ""),
  },
});
