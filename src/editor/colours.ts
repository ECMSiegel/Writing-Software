// The eight swatches of the text colour and the highlighter. A mark stores only the NAME;
// the page draws it through light-dark() so each theme gets a colour that reads on its page,
// and exports use the light value (a Word file or PDF has a white page).
export const COLOUR_NAMES = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"] as const;
export type ColourName = (typeof COLOUR_NAMES)[number];
type Pair = { light: string; dark: string };
type Swatch = { label: string; text: Pair; highlight: Pair };

export const COLOURS: Record<ColourName, Swatch> = {
  red: { label: "Red", text: { light: "#b3261e", dark: "#ff8a80" }, highlight: { light: "#ffc9c4", dark: "#7a2420" } },
  orange: { label: "Orange", text: { light: "#a34a00", dark: "#ffb067" }, highlight: { light: "#ffd9a8", dark: "#6b3a00" } },
  yellow: { label: "Yellow", text: { light: "#7a5c00", dark: "#ecc94b" }, highlight: { light: "#fff0a0", dark: "#5c4d00" } },
  green: { label: "Green", text: { light: "#1b6e2d", dark: "#7fd68f" }, highlight: { light: "#c3ecc9", dark: "#1f5230" } },
  teal: { label: "Teal", text: { light: "#0f6b6b", dark: "#6fd6d6" }, highlight: { light: "#bdeaea", dark: "#14504f" } },
  blue: { label: "Blue", text: { light: "#1555b8", dark: "#8db8ff" }, highlight: { light: "#c6dcff", dark: "#1f3f7a" } },
  purple: { label: "Purple", text: { light: "#6b3fb3", dark: "#c4a3ff" }, highlight: { light: "#ddcbff", dark: "#45296e" } },
  pink: { label: "Pink", text: { light: "#b0286b", dark: "#ff9ac8" }, highlight: { light: "#ffc9e2", dark: "#70234a" } },
};

export const isColourName = (value: unknown): value is ColourName =>
  typeof value === "string" && (COLOUR_NAMES as readonly string[]).includes(value);

const pair = (p: Pair) => `light-dark(${p.light}, ${p.dark})`;
export const textColourCss = (name: ColourName) => `color: ${pair(COLOURS[name].text)}`;
export const highlightCss = (name: ColourName) => `background-color: ${pair(COLOURS[name].highlight)}`;

/** The hex a Word file or PDF uses (the light page), or undefined for an unknown name. */
export const printColour = (name: unknown) => (isColourName(name) ? COLOURS[name].text.light : undefined);
export const printHighlight = (name: unknown) => (isColourName(name) ? COLOURS[name].highlight.light : undefined);

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
