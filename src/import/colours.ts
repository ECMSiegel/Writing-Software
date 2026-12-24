/** A CSS colour from pasted html, read as one of the app's swatches. A text file or a page can name it in many ways. */
import { COLOUR_NAMES, COLOURS, type ColourName } from "../editor/colours";
import { textSwatch } from "./docxImport";

/** The names that Word and web pages write. `windowtext` and the like are the reader's own colour: none. */
const NAMES: Record<string, string> = {
  black: "#000000", white: "#ffffff", silver: "#c0c0c0", gray: "#808080", grey: "#808080", red: "#ff0000", maroon: "#800000",
  yellow: "#ffff00", olive: "#808000", lime: "#00ff00", green: "#008000", aqua: "#00ffff", cyan: "#00ffff", teal: "#008080",
  blue: "#0000ff", navy: "#000080", fuchsia: "#ff00ff", magenta: "#ff00ff", purple: "#800080", orange: "#ffa500", pink: "#ffc0cb",
};

/** `#rrggbb` for a hex, `rgb()` or named colour; null for anything else, and for a colour that can hardly be seen. */
export function cssColourToHex(value: string): string | null {
  // Our own pages write a swatch as light-dark(light, dark): the first names it.
  const text = value.trim().toLowerCase().replace(/^light-dark\((rgb\([^)]*\)|[^,]*),.*$/, "$1");
  if (Object.hasOwn(NAMES, text)) return NAMES[text];
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
  if (hex) return `#${hex.length === 3 ? hex.replace(/./g, "$&$&") : hex}`;
  const parts = /^rgba?\(([^)]*)\)$/.exec(text)?.[1].split(/[\s,/]+/).filter(Boolean);
  if (!parts || parts.length < 3) return null;
  const amount = (part: string, full: number) => (part.endsWith("%") ? (parseFloat(part) / 100) * full : Number(part));
  const channels = parts.slice(0, 3).map((part) => Math.min(255, Math.max(0, Math.round(amount(part, 255)))));
  if (channels.some(Number.isNaN) || (parts[3] !== undefined && amount(parts[3], 1) < 0.2)) return null;
  return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** The text swatch for a colour, chosen as the Word import chooses it: black, white and greys have none. */
export const pastedTextSwatch = (value: string): ColourName | null => textSwatch(cssColourToHex(value)?.slice(1) ?? null);

const channelsOf = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Those of Word's highlighters that distance alone names wrongly (red, and the dark red, blue, cyan, magenta and yellow). */
const MARKERS: Record<string, ColourName> = {
  "#ff0000": "red", "#800000": "red", "#000080": "blue", "#008080": "teal", "#800080": "purple", "#808000": "yellow",
};

/**
 * The highlight swatch nearest to a background. White, greys, black and the faint or dark tints of page backgrounds
 * (their channels within 32 of each other, all above 208 or all below 96) are no highlight: a paste from a dark page would be highlighted all over.
 */
export function pastedHighlightSwatch(value: string): ColourName | null {
  const hex = cssColourToHex(value);
  if (!hex) return null;
  const from = channelsOf(hex);
  const [low, high] = [Math.min(...from), Math.max(...from)];
  if (high - low < 32 || low > 208 || high < 96) return null;
  const far = (name: ColourName) => Math.hypot(...channelsOf(COLOURS[name].highlight.light).map((c, i) => c - from[i]));
  return MARKERS[hex] ?? COLOUR_NAMES.reduce((best, name) => (far(name) < far(best) ? name : best));
}
