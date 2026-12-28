/** The Welcome file and the pages made beside it. Nothing here depends on the words: the owner rewrites them. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { MARK, pageCss } from "../../web/build/page";
import { welcomeWords } from "../../web/build/shell";
import { unpackCarryFile } from "../carry/unpack";

const file = () => new Uint8Array(readFileSync("web/welcome/welcome.pwproject"));

describe("the Welcome file", () => {
  it("is a complete project file that the app opens, with words in it", async () => {
    const { project, missing } = await unpackCarryFile(file());
    expect(missing).toEqual([]);
    expect(project.entries.map((e) => e.text).join("").trim()).not.toBe("");
  });

  it("gives the page its words and its first paragraph", async () => {
    const { html, first } = await welcomeWords(file());
    const { project } = await unpackCarryFile(file());
    expect(first).not.toBe("");
    expect(project.entries[0].text).toContain(first);
    expect(html).toContain("<p>");
  });

  it("writes headings, lists and links, and nothing a document could smuggle in", async () => {
    const text = (value: string, href?: string) => ({ type: "text", text: value, ...(href && { marks: [{ type: "link", attrs: { href } }] }) });
    const content = { type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [text("A <b> & \"c\"")] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [
        text("go", "/privacy.html"), text("no", "javascript:alert(1)")] }] }] },
    ] };
    const zip = new JSZip();
    zip.file("project.json", JSON.stringify({ order: ["a"], entries: [{ id: "a", content }] }));
    const { html } = await welcomeWords(await zip.generateAsync({ type: "uint8array" }));
    expect(html).toBe('<h2>A &#60;b&#62; &#38; &#34;c&#34;</h2><ul><li><p><a href="/privacy.html">go</a>no</p></li></ul>');
  });
});

describe("the pages outside the app", () => {
  const rules = readFileSync("web/page.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("take light, dark and the interface font from src/styles.css", () => {
    const css = pageCss();
    for (const part of ["--paper: #ffffff", "--paper: #202023", "prefers-color-scheme: dark", "--ui-font:", "--emph-bold"])
      expect(css).toContain(part);
    expect(css.endsWith(readFileSync("web/page.css", "utf8"))).toBe(true);
  });

  it("name no colour, type size, space or corner of their own", () => {
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsl|border-radius|box-shadow|gradient|transition|transform/i);
    for (const [, property, value] of rules.matchAll(/(margin[\w-]*|padding[\w-]*|font-size|font-family|gap):\s*([^;]+);/g))
      expect(`${property}: ${value}`).toMatch(/: (0|auto|var\(--[\w-]+\))( (0|auto|var\(--[\w-]+\)))*$/);
    for (const [, name] of rules.matchAll(/var\((--[\w-]+)\)/g)) expect(pageCss()).toContain(`${name}:`);
  });

  it("carry the logo mark, and ' -- ' for a dash", () => {
    expect(MARK).toContain('class="brand-mark"');
    const page = readFileSync("web/public/privacy.html", "utf8");
    expect(page).toContain("<!--mark-->");
    expect(page).not.toMatch(/[–—]/);
    expect(page).not.toMatch(/style=|<style|<script/);
  });
});
