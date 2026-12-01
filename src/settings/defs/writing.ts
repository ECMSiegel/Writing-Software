import { defineSetting, jsonBool, parseBool } from "../store";

export const focusMode = defineSetting<boolean>({
  id: "writing.focusMode",
  reach: "app",
  default: false,
  parse: parseBool,
  label: "Focus mode",
  tab: "writing",
  group: "Aids",
  keywords: ["focus", "dim"],
  control: { kind: "toggle" },
  legacy: jsonBool("personal-word.focus-mode"),
});

export const proseCheck = defineSetting<boolean>({
  id: "writing.proseCheck",
  reach: "app",
  default: false,
  parse: parseBool,
  label: "Prose check",
  tab: "writing",
  group: "Aids",
  keywords: ["prose", "style", "check"],
  control: { kind: "toggle" },
  legacy: jsonBool("personal-word.prose-check"),
});
