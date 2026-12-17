import { defineSetting } from "../store";

// SC-4: "Scroll through sections", kept in the project. Only a stored `true` turns it on (compute calls
// `project.get`, never `parse`). No row and not found by search until SC-18 adds the row and the View item (SD15).
export const scrollThroughSections = defineSetting<boolean>({
  id: "writing.scrollThroughSections",
  reach: "project",
  default: false,
  parse: (raw) => (raw === true ? true : raw === false ? false : undefined),
  label: "Scroll through sections",
  tab: "writing",
  group: "Page",
  order: 1,
  keywords: ["scroll", "sections", "continuous", "manuscript", "all sections"],
  control: { kind: "custom", render: () => null },
  project: {
    get: (p) => p.settings?.["writing.scrollThroughSections"] === true,
    set: (p, value) => ({ ...p, settings: { ...p.settings, "writing.scrollThroughSections": value } }),
  },
});
