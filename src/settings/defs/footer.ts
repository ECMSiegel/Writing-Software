import { createElement } from "react";
import { defineSetting } from "../store";
import { FooterItemsList } from "../FooterItemsList";

export const FOOTER_ITEMS = ["pages", "goal", "words", "characters", "selection", "readingTime", "session"] as const;
export type FooterItem = (typeof FOOTER_ITEMS)[number];

const LABELS: Record<FooterItem, string> = {
  pages: "Page count (Page view)",
  goal: "Writing goal",
  words: "Word count",
  characters: "Character count",
  selection: "Words selected (only while text is selected)",
  readingTime: "Reading time (250 words a minute)",
  session: "Words this session",
};

/** What the footer shows today: page count (Page view only), the goal when one is set, then the word count. */
export const DEFAULT_FOOTER_ITEMS: FooterItem[] = ["pages", "goal", "words"];

const isItem = (v: unknown): v is FooterItem =>
  typeof v === "string" && (FOOTER_ITEMS as readonly string[]).includes(v);

// Items show in the stored order: a newly turned-on item goes last, and Settings can reorder them by drag or Alt+Up/Down.
export const footerItems = defineSetting<FooterItem[]>({
  id: "footer.items",
  reach: "app",
  default: DEFAULT_FOOTER_ITEMS,
  parse: (raw) => (Array.isArray(raw) && raw.every(isItem) ? (raw as FooterItem[]) : undefined),
  label: "Footer items",
  tab: "writing",
  group: "Footer",
  keywords: ["footer", "status", "words", "count", "reading time", "goal"],
  control: {
    kind: "custom",
    render: ({ value, set }) => {
      const chosen = Array.isArray(value) ? (value as FooterItem[]) : DEFAULT_FOOTER_ITEMS;
      return createElement(FooterItemsList<FooterItem>, { value: chosen, all: FOOTER_ITEMS, labels: LABELS, set });
    },
  },
});
