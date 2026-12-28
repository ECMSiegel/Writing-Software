/** What a page outside the app takes from the app itself, so that it has no colour, size or logo of its own. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LogoMark } from "../../src/components/LogoMark.tsx";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** The tokens of src/styles.css (light, dark, and the interface font), then web/page.css, which uses nothing else. */
export function pageCss(): string {
  const styles = read("../../src/styles.css");
  const colours = styles.slice(0, styles.indexOf("/* Palette:"));
  const font = /^:root \{\n {2}--ui-font:[^}]*\}/m.exec(styles)?.[0];
  if (!colours.includes("--space-6") || !font) throw new Error("src/styles.css no longer has the tokens where web/build/page.ts looks.");
  return `${colours}${font}\n${read("../page.css")}`;
}

/** The app's logo as every dialog draws it, for a page's `<!--mark-->`. */
export const MARK = `<p class="page-mark" role="img" aria-label="Writing Software">${renderToStaticMarkup(createElement(LogoMark, { height: 16 }))}</p>`;
