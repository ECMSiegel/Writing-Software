import { defineSetting } from "../store";

export type LaunchChoice = "projects" | "tabs" | "resume";

// "projects" and "tabs" keep the key the old restore-tabs checkbox used ("true" or "false"),
// so an older build still reads them. "resume" is stored as JSON text: the Nov 23 build (before
// cc94462) reads it as yes and restores tabs; the wave 0-2 builds read it as no and show the Projects page.
export const launch = defineSetting<LaunchChoice>({
  id: "general.launch",
  reach: "app",
  default: "projects",
  parse: (raw) => (raw === "projects" || raw === "tabs" || raw === "resume" ? raw : undefined),
  label: "When Personal Word opens",
  tab: "general",
  group: "Launch",
  keywords: ["tabs", "launch", "startup", "resume", "projects"],
  control: {
    kind: "choice",
    options: [
      { value: "projects", label: "Show the Projects page" },
      { value: "tabs", label: "Reopen the last project and its tabs" },
      { value: "resume", label: "Resume where I stopped" },
    ],
  },
  legacy: {
    key: "personal-word.restoreTabs",
    read: (raw) => {
      if (raw === "true") return "tabs";
      if (raw === "false") return "projects";
      if (raw === JSON.stringify("resume")) return "resume";
      return undefined;
    },
    write: (value) => (value === "tabs" ? "true" : value === "projects" ? "false" : JSON.stringify("resume")),
  },
});
