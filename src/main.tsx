import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./components/sidebar.css";
import "./app/topbar.css";
import "./settings/settings-rows.css";
import "./components/layout.css";
import "./components/icon-magnify.css";
import "./components/prose-issues.css";
import "./settings/appearance-settings.css";
import "./editor/side-ruler.css";
import "./fonts/bundledFaces.css";
import { applyAppearance, readAppearance } from "./appearance";
import { initFonts } from "./fonts/registry";
import { migrateInterfaceFont } from "./fonts/migrateInterfaceFont";
import { installPageCopy } from "./native/pageCopy";
import { installWebMenuGuard } from "./native/webMenu";
import { guardPageKeys } from "./components/keepKeyFromText";
import { installHeadingVars } from "./page/headingLook";
// In a browser that refuses its storage, naming it already throws: asked inside, where that gives the default look.
applyAppearance(document.documentElement, readAppearance(
  import.meta.env.VITE_FOLIO_HOME === "web" ? { getItem: (key) => localStorage.getItem(key) } : localStorage));
installHeadingVars();
// In the browser version the fonts wait until this tab holds the writer lock (web/WriterGate).
if (import.meta.env.VITE_FOLIO_HOME !== "web") migrateInterfaceFont();
if (import.meta.env.VITE_FOLIO_HOME !== "web") void initFonts();
installWebMenuGuard(document);
installPageCopy(document);
// Before React mounts, so it is the first window listener; it only ever cancels what the browser would do.
guardPageKeys();
const root = document.getElementById("root")!;
// SC-21's diagnostic harness: only a VITE_SC_TRIAL=1 build can reach it (the literal comparison lets an
// ordinary build drop the import and its chunk), and only when the page set window.__SC_TRIAL__ first.
const trial = (window as { __SC_TRIAL__?: unknown }).__SC_TRIAL__;
if (import.meta.env.VITE_FOLIO_HOME === "web") {
  // One tab writes at a time, and no project is read before this tab holds the lock. Too old a browser keeps
  // boot.js's message in #root.
  if (!Reflect.get(window, "__WS_UNSUPPORTED__")) void import("./web/WriterGate").then((m) => m.startWeb(root));
} else if (import.meta.env.VITE_SC_TRIAL === "1" && trial) {
  void import("./editor/sectionTrial").then((m) => m.mountSectionTrial(root, trial as Parameters<typeof m.mountSectionTrial>[1]));
} else {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
