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
          manualChunks(id) {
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
