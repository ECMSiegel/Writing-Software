import { BUILT_IN_LOOKS } from "../../looks/builtin";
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
  control: { kind: "choice", options: BUILT_IN_LOOKS.map((l) => ({ value: l.id, label: l.name })) },
});
