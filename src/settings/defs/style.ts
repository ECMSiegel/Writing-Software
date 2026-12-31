import { defineSetting } from "../store";

// The corners of everything the interface draws as a box: applyAppearanceExtras (appearance-extra.ts) puts the choice
// on <html> and src/looks/style.css holds the corners of each. It is no part of a Look: a look file with a key that
// 0.8.0 does not know is refused there.
export const style = defineSetting<"square" | "rounded">({
  id: "appearance.style",
  reach: "app",
  default: "square",
  parse: (raw) => (raw === "square" || raw === "rounded" ? raw : undefined),
  label: "Style",
  tab: "appearance",
  group: "Theme",
  order: 60, // after the two rows about looks
  keywords: ["style", "corners", "rounded", "square"],
  control: { kind: "choice", options: [{ value: "square", label: "Square" }, { value: "rounded", label: "Rounded" }] },
});
