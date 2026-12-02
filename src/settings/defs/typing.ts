import { defineSetting, parseBool } from "../store";

// Smart quotes and dashes as you type (curly quotes, em dash, ellipsis). Text already written is never changed.
export const smartTyping = defineSetting<boolean>({
  id: "typing.smart",
  reach: "app",
  default: true,
  parse: parseBool,
  label: "Smart quotes and dashes",
  tab: "writing",
  group: "Typing",
  keywords: ["smart", "quotes", "curly", "dash", "typography", "ellipsis"],
  control: { kind: "toggle" },
});
