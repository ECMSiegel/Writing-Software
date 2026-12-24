import { defineSetting, type SettingDef } from "../store";

// SC-4, SC-18: "Scroll through sections", kept in the project. Only a stored `true` turns it on (compute calls
// `project.get`, never `parse`). Its row is in Document setup > Writing view (F10). A build with VITE_SC_DISABLED=1 still
// exports the definition but never registers it (SD15): no row, no search hit, and `scrollWanted` reads false,
// while a stored value is left alone.
export const scrollThroughSections: SettingDef<boolean> = {
  id: "writing.scrollThroughSections",
  reach: "project",
  default: false,
  parse: (raw) => (raw === true ? true : raw === false ? false : undefined),
  label: "Scroll through sections",
  tab: "writing",
  group: "Page",
  order: 1,
  help: "Shows every manuscript section one after another in one scroll, each still edited on its own. Fragments and sources stay out, and it pauses while two writing panes are open.",
  keywords: ["scroll", "sections", "continuous", "manuscript", "all sections"],
  control: { kind: "toggle" },
  viewOnly: true,
  project: {
    get: (p) => p.settings?.["writing.scrollThroughSections"] === true,
    set: (p, value) => ({ ...p, settings: { ...p.settings, "writing.scrollThroughSections": value } }),
  },
};
if (import.meta.env.VITE_SC_DISABLED !== "1") defineSetting(scrollThroughSections);
