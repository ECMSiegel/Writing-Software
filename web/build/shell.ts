import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import type { Plugin } from "vite";
import { MARK, pageCss } from "./page.ts";

const TITLE = "Writing Software";
/** Said only if the Welcome file has no paragraph. */
const DESCRIPTION = "Free, open-source writing software for writers.";
/** The one place the words of the landing page live: the project a first visitor gets (web/welcome/README.md). */
const WELCOME = new URL("../welcome/welcome.pwproject", import.meta.url);
/**
 * In the page until the app is drawn. boot.js shows it. The characters of no width are for WebKit: of a page that is still
 * loading it draws nothing until there are more than 200.
 */
const STARTING_HTML = `<p id="starting" role="status" hidden>Opening Writing Software…<span>${"\u200b".repeat(201)}</span></p>`;
const NOSCRIPT_HTML = '<noscript><p class="page-note">Writing Software needs JavaScript to run.</p></noscript>';

type Node = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: Node[]; content?: Node[] };
const TAGS: Record<string, string> = {
  paragraph: "p", bulletList: "ul", orderedList: "ol", listItem: "li", blockquote: "blockquote", codeBlock: "pre",
};
const escaped = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A part of a document as plain HTML: its headings, paragraphs, lists and links. */
function htmlOf(node: Node): string {
  if (node.type === "hardBreak") return "<br>";
  if (node.type === "text")
    return (node.marks ?? []).reduce((html, { type, attrs }) => {
      const href = String(attrs?.href ?? "");
      if (type === "link" && /^(https?:|mailto:|\/)/i.test(href)) return `<a href="${escaped(href)}">${html}</a>`;
      return type === "bold" ? `<strong>${html}</strong>` : type === "italic" ? `<em>${html}</em>` : html;
    }, escaped(node.text ?? ""));
  const inside = (node.content ?? []).map(htmlOf).join("");
  const tag = node.type === "heading" ? `h${Number(node.attrs?.level) || 2}` : TAGS[node.type];
  return tag ? `<${tag}>${inside}</${tag}>` : inside;
}
const plain = (node: Node): string => node.text ?? (node.content ?? []).map(plain).join("");

/** The words of a complete project file, in the order of its sections, and its first paragraph. */
export async function welcomeWords(file: Uint8Array): Promise<{ html: string; first: string }> {
  const entry = (await JSZip.loadAsync(file)).file("project.json");
  if (!entry) throw new Error("web/welcome/welcome.pwproject is not a complete project file.");
  const project = JSON.parse(await entry.async("string")) as { order: string[]; entries: { id: string; content: Node }[] };
  const docs = project.order.flatMap((id) => project.entries.find((e) => e.id === id)?.content ?? []);
  const first = docs.flatMap((doc) => doc.content ?? []).find((n) => n.type === "paragraph" && plain(n).trim());
  return { html: docs.map(htmlOf).join(""), first: first ? plain(first).trim() : "" };
}

export function webShell(): Plugin {
  const privacy = (path: string) => readFileSync(path, "utf8").replace("<!--mark-->", MARK);
  let outDir = "";
  return {
    name: "writing-software-web-shell",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      const give = (path: string, type: string, body: () => string | Uint8Array) =>
        server.middlewares.use(path, (_request, response) => void response.setHeader("Content-Type", type).end(body()));
      give("/welcome.pwproject", "application/octet-stream", () => readFileSync(WELCOME));
      give("/page.css", "text/css", pageCss);
      give("/privacy.html", "text/html; charset=utf-8", () => privacy("web/public/privacy.html"));
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "welcome.pwproject", source: readFileSync(WELCOME) });
      this.emitFile({ type: "asset", fileName: "page.css", source: pageCss() });
    },
    // The public folder is copied as it is: the logo goes into the privacy page afterwards.
    closeBundle() {
      const path = join(outDir, "privacy.html");
      writeFileSync(path, privacy(path));
    },
    async transformIndexHtml(html) {
      const words = await welcomeWords(readFileSync(WELCOME));
      const tags = [
        { tag: "meta", attrs: { name: "description", content: words.first || DESCRIPTION }, injectTo: "head" as const },
        { tag: "noscript", children: '<link rel="stylesheet" href="/page.css">', injectTo: "head" as const },
        {
          tag: "meta",
          attrs: { name: "theme-color", content: "#ffffff", media: "(prefers-color-scheme: light)" },
          injectTo: "head" as const,
        },
        {
          tag: "meta",
          attrs: { name: "theme-color", content: "#202023", media: "(prefers-color-scheme: dark)" },
          injectTo: "head" as const,
        },
        {
          tag: "link",
          attrs: { rel: "icon", type: "image/png", sizes: "256x256", href: "/icon-256.png" },
          injectTo: "head" as const,
        },
        {
          tag: "link",
          attrs: { rel: "icon", type: "image/png", sizes: "512x512", href: "/icon-512.png" },
          injectTo: "head" as const,
        },
        {
          tag: "link",
          // Its own picture: iPadOS paints the see-through corners of the others black.
          attrs: { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
          injectTo: "head" as const,
        },
        { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" }, injectTo: "head" as const },
        { tag: "link", attrs: { rel: "stylesheet", href: "/boot.css" }, injectTo: "head" as const },
      ];
      // Hidden from the eye and from a screen reader, and gone when the app is drawn; shown where no script runs.
      const page = `<main id="welcome-words" class="page" hidden>${MARK}<h1>${TITLE}</h1>${words.html}</main>`;
      let out = html.replace(/<title>[^<]*<\/title>/, `<title>${TITLE}</title>`)
        .replace('<div id="root"></div>', () => `${NOSCRIPT_HTML}<div id="root">${STARTING_HTML}${page}</div>`);
      out = out.replace('<script type="module"', '<script defer src="/boot.js"></script><script type="module"');
      return { html: out, tags };
    },
  };
}
