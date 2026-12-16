import { defineSetting } from "../store";

export type LaunchChoice = "projects" | "tabs";

// "projects" and "tabs" keep the key the old restore-tabs checkbox used ("true" or "false"),
// so an older build still reads them. A stored "resume" (a removed choice) reads as "projects" and is left
// as it is until the person picks a choice.
export const launch = defineSetting<LaunchChoice>({
  id: "general.launch",
  help: "Choose between starting on the Projects page or going straight back to the project and tabs you had open.",
  reach: "app",
  default: "projects",
  parse: (raw) => (raw === "projects" || raw === "tabs" ? raw : raw === "resume" ? "projects" : undefined),
  label: "When Writing Software opens",
  tab: "general",
  group: "Launch",
  keywords: ["tabs", "launch", "startup", "projects"],
  control: {
    kind: "choice",
    options: [
      { value: "projects", label: "Show the Projects page" },
      { value: "tabs", label: "Reopen the last project and its tabs" },
    ],
  },
  legacy: {
    key: "personal-word.restoreTabs",
    read: (raw) => {
      if (raw === "true") return "tabs";
      if (raw === "false") return "projects";
      if (raw === JSON.stringify("resume")) return "projects";
      return undefined;
    },
    write: (value) => (value === "tabs" ? "true" : "false"),
  },
});
