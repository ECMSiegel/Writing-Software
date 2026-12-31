import type { Page } from "@playwright/test";
import { build } from "vite";
import type { storage } from "../src/storage";
import type { webHome } from "../src/storeHomes/web/webHome";
import type { SaveQueue } from "../src/save-queue";
import type { newProject, entry } from "../src/model";
import type { createPendingAsset, createPendingPageCopy } from "../src/assets/assets";
import type { createPendingPdf } from "../src/assets/pdf";
import type { fingerprint } from "../src/carry/fingerprint";
import type { unpackCarryFile } from "../src/carry/unpack";
import type { LIMITS } from "../src/carry/manifest";
import type { bringBack } from "../src/carry/bringBack";
import type { packCarryFile } from "../src/carry/pack";
import type { readStoredBundle } from "../src/carry/bundle";
import type { writeSync } from "../src/carry/sync";
import type { readBrowserFacts } from "../src/web/browserFacts";
import type { searchProjects, seedPreviewSearch } from "../src/native/search";

/**
 * A way to call the web store itself: the built app exposes nothing, and nothing is added to it for tests. The real
 * source is bundled once per worker, with the web build's own compile-time test, and loaded into an empty page of the
 * site. Each page that opens it is a tab of its own (its own editing base) over the same database as the app.
 * In page.evaluate: `const { webHome } = window.door`.
 */
declare global {
  interface Window {
    door: {
      storage: typeof storage; webHome: typeof webHome; SaveQueue: typeof SaveQueue;
      newProject: typeof newProject; entry: typeof entry;
      createPendingAsset: typeof createPendingAsset; createPendingPageCopy: typeof createPendingPageCopy;
      createPendingPdf: typeof createPendingPdf;
      fingerprint: typeof fingerprint; unpackCarryFile: typeof unpackCarryFile; LIMITS: typeof LIMITS;
      bringBack: typeof bringBack; packCarryFile: typeof packCarryFile; readStoredBundle: typeof readStoredBundle;
      writeSync: typeof writeSync; readBrowserFacts: typeof readBrowserFacts;
      searchProjects: typeof searchProjects; seedPreviewSearch: typeof seedPreviewSearch;
    };
  }
}

const ENTRY = "virtual:door";
const SOURCE = `
import { storage } from "/src/storage.ts";
import { webHome } from "/src/storeHomes/web/webHome.ts";
import { SaveQueue } from "/src/save-queue.ts";
import { newProject, entry } from "/src/model.ts";
import { createPendingAsset, createPendingPageCopy } from "/src/assets/assets.ts";
import { createPendingPdf } from "/src/assets/pdf.ts";
import { fingerprint } from "/src/carry/fingerprint.ts";
import { unpackCarryFile } from "/src/carry/unpack.ts";
import { LIMITS } from "/src/carry/manifest.ts";
import { bringBack } from "/src/carry/bringBack.ts";
import { packCarryFile } from "/src/carry/pack.ts";
import { readStoredBundle } from "/src/carry/bundle.ts";
import { writeSync } from "/src/carry/sync.ts";
import { readBrowserFacts } from "/src/web/browserFacts.ts";
import { searchProjects, seedPreviewSearch } from "/src/native/search.ts";
window.door = { storage, webHome, SaveQueue, newProject, entry, createPendingAsset, createPendingPageCopy, createPendingPdf,
  fingerprint, unpackCarryFile, LIMITS, bringBack, packCarryFile, readStoredBundle, writeSync, readBrowserFacts,
  searchProjects, seedPreviewSearch };
`;

let script: Promise<string> | null = null;
async function bundle(): Promise<string> {
  const built = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    define: { "import.meta.env.VITE_FOLIO_HOME": JSON.stringify("web") },
    plugins: [{
      name: "door",
      resolveId: (id) => (id === ENTRY ? "\0" + ENTRY : null),
      load: (id) => (id === "\0" + ENTRY ? SOURCE : null),
    }],
    build: {
      write: false,
      minify: false,
      rollupOptions: { input: ENTRY, output: { format: "iife", inlineDynamicImports: true } },
    },
  });
  const { output } = (Array.isArray(built) ? built[0] : built) as { output: { type: string; code?: string }[] };
  return output.find((file) => file.type === "chunk")!.code!;
}

/** Opens the store in this page, as a tab that has opened no project yet. */
export async function openDoor(page: Page): Promise<void> {
  const code = await (script ??= bundle());
  await page.route("**/__door", (route) =>
    route.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><title>door</title><script src="/__door.js"></script>' }));
  await page.route("**/__door.js", (route) => route.fulfill({ contentType: "text/javascript", body: code }));
  await page.goto("/__door");
  await page.waitForFunction(() => !!window.door);
  // The config's "welcomed already" is not of the store's making, and some specs count what is in localStorage. Only
  // where no tab of the app is open before this one: that app's browser stays welcomed.
  if (page.context().pages().length === 1) await page.evaluate(() => localStorage.removeItem("folio.web.welcomed"));
}
