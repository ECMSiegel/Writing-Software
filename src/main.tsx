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
import { applyAppearance, readAppearance } from "./appearance";
import { initFonts } from "./fonts/registry";
import { migrateInterfaceFont } from "./fonts/migrateInterfaceFont";
import { installWebMenuGuard } from "./native/webMenu";
// Loaded for its preview hook until a menu uses it (K6, D6).
import "./native/clipboard";
applyAppearance(document.documentElement, readAppearance(localStorage));
migrateInterfaceFont();
void initFonts();
installWebMenuGuard(document);
const root = document.getElementById("root")!;
// SC-21's diagnostic harness: only a VITE_SC_TRIAL=1 build can reach it (the literal comparison lets an
// ordinary build drop the import and its chunk), and only when the page set window.__SC_TRIAL__ first.
const trial = (window as { __SC_TRIAL__?: unknown }).__SC_TRIAL__;
if (import.meta.env.VITE_SC_TRIAL === "1" && trial) {
  void import("./editor/sectionTrial").then((m) => m.mountSectionTrial(root, trial as Parameters<typeof m.mountSectionTrial>[1]));
} else {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
