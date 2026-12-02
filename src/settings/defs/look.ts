import { BUILT_IN_LOOKS } from "../../looks/builtin";
import { customLooks } from "../../looks/looks";
import { defineSetting } from "../store";

// The chosen look, by id. Custom looks live in folio.workspace.looks (src/looks/looks.ts).
export const lookId = defineSetting<string>({
  id: "look.id",
  reach: "app",
  default: "default",
  parse: (raw) => (typeof raw === "string" && raw ? raw : undefined),
  label: "Look",
  tab: "appearance",
  group: "Look",
  keywords: ["look", "theme", "sepia", "paper", "night", "high contrast", "colours"],
  // The options are read each time the row draws, so a look the person makes or loads shows up at once.
  control: {
    kind: "choice",
    get options() { return [...BUILT_IN_LOOKS, ...customLooks()].map((l) => ({ value: l.id, label: l.name })); },
  },
});
