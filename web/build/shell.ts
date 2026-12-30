import type { Plugin } from "vite";

const DESCRIPTION = "Free, open-source writing software for writers.";
/**
 * In the page until the app is drawn. boot.js shows it. The characters of no width are for WebKit: of a page that is still
 * loading it draws nothing until there are more than 200.
 */
const STARTING_HTML = `<p id="starting" role="status" hidden>Opening Writing Software…<span>${"\u200b".repeat(201)}</span></p>`;
const NOSCRIPT_HTML = "<noscript><p>Writing Software needs JavaScript to run.</p></noscript>";

export function webShell(): Plugin {
  return {
    name: "writing-software-web-shell",
    transformIndexHtml(html) {
      const tags = [
        { tag: "meta", attrs: { name: "description", content: DESCRIPTION }, injectTo: "head" as const },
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
          attrs: { rel: "apple-touch-icon", sizes: "256x256", href: "/icon-256.png" },
          injectTo: "head" as const,
        },
        { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" }, injectTo: "head" as const },
        { tag: "link", attrs: { rel: "stylesheet", href: "/boot.css" }, injectTo: "head" as const },
      ];
      let out = html.replace('<div id="root"></div>', `<div id="root">${STARTING_HTML}</div>${NOSCRIPT_HTML}`);
      out = out.replace('<script type="module"', '<script defer src="/boot.js"></script><script type="module"');
      return { html: out, tags };
    },
  };
}
