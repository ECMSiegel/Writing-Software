import { ICON_VARIANTS, type IconVariant } from "../../looks/iconTint";
import { capabilities } from "../../web/capabilities";
import { defineSetting } from "../store";

const LABELS: Record<IconVariant, string> = {
  default: "Default", dark: "Dark", cream: "Cream", blue: "Blue", green: "Green",
};

// The Dock icon colour while the app is open (Mac app only). "default" leaves the icon alone.
export const appIcon = defineSetting<IconVariant>({
  id: "appIcon",
  reach: "app",
  default: "default",
  parse: (raw) => (ICON_VARIANTS.includes(raw as IconVariant) ? (raw as IconVariant) : undefined),
  label: "Dock icon",
  tab: "appearance",
  group: "Dock",
  keywords: ["dock", "icon", "app icon", "colour", "color"],
  available: () => capabilities.dockIcon(),
  control: { kind: "choice", options: ICON_VARIANTS.map((v) => ({ value: v, label: LABELS[v] })) },
});
