import type { Plugin } from "vite";

const DESCRIPTION = "Free, open-source writing software for writers.";
const NOSCRIPT_HTML = "<noscript><p>Writing Software needs JavaScript to run.</p></noscript>";

export function webShell(): Plugin {
  return {
    name: "writing-software-web-shell",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("/src/main.tsx")) return null;
      if (code.includes("__WS_UNSUPPORTED__")) return null;
      // Until O6 wires the writer lock and unsupported-browser guard into src/main.tsx, keep
      // boot.js's message in #root (and avoid touching storage) while still applying appearance.
      // A pattern that no longer matches stops the build: a lost guard would not show otherwise.
      const swap = (source: string, what: string, pattern: RegExp, replacement: string) => {
        if (!pattern.test(source)) {
          throw new Error(`web/build/shell.ts: src/main.tsx no longer matches the pattern for ${what}`);
        }
        return source.replace(pattern, replacement);
      };
      let out = swap(
        code,
        "the start-up calls (migrateInterfaceFont, initFonts, installWebMenuGuard)",
        /migrateInterfaceFont\(\);\s*void initFonts\(\);\s*installWebMenuGuard\(document\);/,
        'if (!Reflect.get(window, "__WS_UNSUPPORTED__")) {\n  migrateInterfaceFont();\n  void initFonts();\n  installWebMenuGuard(document);\n}',
      );
      out = swap(
        out,
        "the VITE_SC_TRIAL condition before the React mount",
        /if\s*\(\s*trial\s*&&\s*import\.meta\.env\.VITE_SC_TRIAL\s*===\s*"1"|if\s*\(\s*import\.meta\.env\.VITE_SC_TRIAL\s*===\s*"1"\s*&&\s*trial/,
        'if (Reflect.get(window, "__WS_UNSUPPORTED__")) {\n  // boot.js rendered #root\n} else $&',
      );
      return { code: out, map: null };
    },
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
      let out = html.replace('<div id="root"></div>', `<div id="root"></div>${NOSCRIPT_HTML}`);
      out = out.replace('<script type="module"', '<script defer src="/boot.js"></script><script type="module"');
      return { html: out, tags };
    },
  };
}
