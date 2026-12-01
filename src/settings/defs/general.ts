import { defineSetting, jsonBool, parseBool } from "../store";

export const restoreTabs = defineSetting<boolean>({
  id: "general.restoreTabs",
  reach: "app",
  default: false,
  parse: parseBool,
  label: "Restore open project tabs at launch",
  tab: "general",
  group: "Launch",
  keywords: ["tabs", "launch", "startup"],
  control: { kind: "toggle" },
  legacy: jsonBool("personal-word.restoreTabs"),
});

// Declaration only: src/fonts/registry.ts still reads and writes this key itself.
// The default is the first built-in font stack there (Futura).
export const interfaceFont = defineSetting<string>({
  id: "general.interfaceFont",
  reach: "app",
  default: 'Futura, "Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif',
  parse: (raw) => (typeof raw === "string" ? raw : undefined),
  label: "Interface font",
  tab: "appearance",
  group: "Fonts",
  keywords: ["font", "typeface"],
  control: { kind: "text" },
  legacy: {
    key: "folio.workspace.interfaceFont",
    read: (raw) => raw ?? undefined,
    write: (value) => value,
  },
});
