import { defineAction } from "../core";

// The Projects page listens for this event (ProjectLibrary.tsx) and clears every column filter.
defineAction({
  id: "library.clearFilters",
  label: "Clear all filters",
  group: "View",
  where: "projects",
  enabled: (ctx) => ctx.onProjects,
  run: () => {
    window.dispatchEvent(new CustomEvent("pw:library-clear-filters"));
  },
});
