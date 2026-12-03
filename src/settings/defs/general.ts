import { defineSetting } from "../store";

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
