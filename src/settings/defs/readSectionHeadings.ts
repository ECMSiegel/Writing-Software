import { defineSetting } from "../store";

// Whether Read shows each section's title as a heading.
export const readSectionHeadings = defineSetting<boolean>({
  id: "read.sectionHeadings",
  reach: "app",
  default: true,
  parse: (raw) => (typeof raw === "boolean" ? raw : undefined),
  label: "Section headings",
  tab: "writing",
  group: "Reading",
  help: "Shows each section's title above its text in Read. Turning it off changes Read only, not what you export.",
  keywords: ["read", "section", "headings", "titles"],
  control: { kind: "toggle" },
});
