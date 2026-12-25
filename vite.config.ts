import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { webShell } from "./web/build/shell.ts";

export default defineConfig(({ mode }) => {
  const isWeb = mode === "web";
  return {
    plugins: isWeb ? [react(), webShell()] : [react()],
    publicDir: isWeb ? "web/public" : false,
    ...(isWeb ? { define: { "import.meta.env.VITE_FOLIO_HOME": JSON.stringify("web") } } : {}),
    server: { port: isWeb ? 1430 : 1420, strictPort: true },
    clearScreen: false,
    build: {
      ...(isWeb ? {
        outDir: process.env.WEB_OUTDIR || "dist-web",
        // Code that is loaded late is not preloaded: WebKit keeps a preloaded file that failed, also when the page is
        // loaded anew. WriterGate is part of the first screen.
        modulePreload: {
          resolveDependencies: (file: string, deps: string[], { hostType }: { hostType: "html" | "js" }) =>
            hostType === "html" || file.includes("WriterGate") ? deps : [],
        },
      } : {}),
      rollupOptions: {
        output: {
          // What changes rarely has a file of its own, whose name stays when the app's own code changes: an update of the
          // browser version downloads it once. The helpers too, which the others ask for by name.
          manualChunks(id) {
            if (id.includes("vite/preload-helper") || id.includes("commonjsHelpers")) return "helpers";
            if (id.includes("/@fontsource/") && id.includes("?inline")) return "exportFonts";
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react";
            if (id.includes("/node_modules/@pdf-lib/fontkit/")) return "fontkit";
            if (/\/node_modules\/(pdf-lib|@pdf-lib|pako|tslib)\//.test(id)) return "pdflib";
            if (id.includes("/node_modules/citeproc/")) return "citeproc";
            if (id.includes("/node_modules/jszip/")) return "jszip";
            if (id.includes("/node_modules/docx/")) return "docx";
            if (/\/node_modules\/(markdown-it|entities|linkify-it|mdurl|punycode\.js|uc\.micro)\//.test(id)) return "markdownIt";
            if (
              id.includes("/node_modules/@tiptap/") ||
              id.includes("/node_modules/prosemirror-")
            )
              return "editor";
          },
        },
      },
    },
  };
});
