export type AppearanceControls = {
  accent: string;
  page: string;
  desk: string;
  whiteInDark: boolean;
  scale: number;
  density: "compact" | "regular" | "roomy";
};

const hex = /^#[0-9a-f]{6}$/i;
const PAPER = { light: "#ffffff", dark: "#202023" };

const channels = (value: string) => value.match(/[0-9a-f]{2}/gi)!.map((part) => parseInt(part, 16));
const luminanceOf = (value: string) => {
  const [r, g, b] = channels(value).map((c) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/**
 * A custom colour as it is painted: if it is under 4.5:1 against the paper, mix it toward white
 * (dark mode) or black (light mode) in small steps. The stored value is never changed.
 */
export function readableColour(value: string, paper: string, dark: boolean): string {
  if (!hex.test(value) || !hex.test(paper)) return value;
  const toward = dark ? 255 : 0;
  const from = channels(value);
  for (let step = 0; step <= 20; step++) {
    const t = step / 20;
    const out = "#" + from.map((c) => Math.round(c + (toward - c) * t).toString(16).padStart(2, "0")).join("");
    if (contrastRatio(out, paper) >= 4.5) return out;
  }
  return dark ? "#ffffff" : "#000000";
}

/** The paper a custom colour is checked against: the look's own, else the default for the mode. */
export const paperFor = (dark: boolean, lookPaper?: string): string =>
  lookPaper && hex.test(lookPaper.trim()) ? lookPaper.trim() : dark ? PAPER.dark : PAPER.light;

/** Apply explicit appearance choices over the selected look. Defaults leave its tokens intact. */
export function applyAppearanceControls(
  root: { style: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty"> },
  values: AppearanceControls,
  dark: boolean,
  lookPaper?: string,
): void {
  if (hex.test(values.accent)) root.style.setProperty("--accent-plain", readableColour(values.accent, paperFor(dark, lookPaper), dark));
  else if (values.accent === "system") root.style.setProperty("--accent-plain", "AccentColor");

  const page = values.whiteInDark && dark ? "#ffffff" : values.page;
  if (hex.test(page)) {
    root.style.setProperty("--page", page);
    // Only the sheet changes mode: its text, muted text and native controls follow its brightness.
    const lightPage = luminanceOf(page) > 0.45;
    root.style.setProperty("--page-text", lightPage ? "#1d1d1f" : "#ededf0");
    root.style.setProperty("--page-muted", lightPage ? "#6e6e73" : "#a5a5af");
    root.style.setProperty("--page-scheme", lightPage ? "light" : "dark");
    // The chosen comment's tint is the sheet's too: the light one is too strong under light text (styles.css).
    root.style.setProperty("--comment-hl-selected", lightPage ? "#ffd60a8c" : "#ffd60a58");
  }
  if (hex.test(values.desk)) root.style.setProperty("--desk", values.desk);

  // Defaults leave the look's own size and density alone. Type tokens clamp at 12 px in styles.css.
  if (values.scale !== 1) root.style.setProperty("--type-scale", String(values.scale));
  if (values.density !== "regular") root.style.setProperty("--density", values.density === "compact" ? "0.9" : "1.1");
}

/** A stored custom hex as it is painted for a header, checked against the current paper. */
export function tintPaint(value: string, theme?: string): string {
  const dark = theme === "dark" || (theme !== "light" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  return readableColour(value, paperFor(dark), dark);
}

type TintRoot = { style?: Pick<CSSStyleDeclaration, "setProperty"> };
let painted: { root: TintRoot; sections: Record<string, string>; theme?: string } | undefined;

/**
 * Paint the custom built-in header colours (`--tint-<section>`) for the mode showing. The last
 * call is kept so a Mac light/dark switch can repaint them (`repaintCustomTints`).
 */
export function paintCustomTints(root: TintRoot, sections: Record<string, string>, theme?: string): void {
  painted = { root, sections, theme };
  for (const [section, swatch] of Object.entries(sections))
    if (hex.test(swatch)) root.style?.setProperty(`--tint-${section}`, tintPaint(swatch, theme));
}

/** Repaint the last custom header colours for the mode now showing. */
export function repaintCustomTints(): void {
  if (painted) paintCustomTints(painted.root, painted.sections, painted.theme);
}
