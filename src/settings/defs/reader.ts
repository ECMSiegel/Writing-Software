import { defineSetting } from "../store";

export type ReaderPrefs = { font: string; size: number; spacing: number; paged: boolean };
const DEFAULT: ReaderPrefs = { font: "var(--ui-font)", size: 18, spacing: 1.6, paged: true };

// Font, size, spacing and page view for Read and Bibliography: one JSON object today.
export const reader = defineSetting<ReaderPrefs>({
  id: "reader.main",
  reach: "app",
  default: DEFAULT,
  parse: (raw) => (raw && typeof raw === "object" ? (raw as ReaderPrefs) : undefined),
  label: "Reading display",
  tab: "writing",
  group: "Reading",
  keywords: ["read", "font", "size", "spacing", "page view"],
  control: { kind: "custom", render: () => null },
  legacy: {
    key: "personal-word.reader",
    read: (raw) => {
      let saved: Partial<ReaderPrefs> = DEFAULT;
      try {
        const v: unknown = JSON.parse(raw ?? "null");
        if (v) saved = v as Partial<ReaderPrefs>;
      } catch {
        saved = DEFAULT;
      }
      // Page view is on unless it was turned off. The old "Futura / Avenir" default now means the interface font.
      const paged = saved.paged !== false;
      return saved.font === "Futura, Avenir, sans-serif"
        ? ({ ...saved, paged, font: "var(--ui-font)" } as ReaderPrefs)
        : ({ ...saved, paged } as ReaderPrefs);
    },
    write: (value) => JSON.stringify(value),
  },
});
