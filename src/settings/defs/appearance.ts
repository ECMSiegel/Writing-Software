import { defaultAppearance, parseAppearance, type Appearance } from "../../appearance";
import { defineSetting } from "../store";

// Theme, palette and the three header colours, stored together as one JSON object today.
export const appearance = defineSetting<Appearance>({
  id: "appearance.main",
  reach: "app",
  default: defaultAppearance,
  parse: (raw) => parseAppearance(JSON.stringify(raw)),
  label: "Appearance",
  tab: "appearance",
  group: "Theme",
  keywords: ["theme", "dark", "light", "palette", "colour", "color"],
  control: { kind: "custom", render: () => null },
  legacy: {
    key: "folio.workspace.appearance",
    read: (raw) => parseAppearance(raw),
    write: (value) => JSON.stringify(value),
  },
});
