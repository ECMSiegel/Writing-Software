import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./looks/style.css";
import "./components/sidebar.css";
import "./app/topbar.css";
import "./settings/settings-rows.css";
import "./components/layout.css";
import "./components/icon-magnify.css";
import "./components/touch-hold.css";
import "./components/prose-issues.css";
import "./settings/appearance-settings.css";
import "./editor/side-ruler.css";
import "./app/shell-touch.css";
import "./fonts/bundledFaces.css";
import "./touch.css";
import { installTouchInput } from "./touchInput";
import { applyAppearance, readAppearance } from "./appearance";
import { initFonts } from "./fonts/registry";
import { migrateInterfaceFont } from "./fonts/migrateInterfaceFont";
import { installPageCopy } from "./native/pageCopy";
import { installWebMenuGuard } from "./native/webMenu";
import { guardPageKeys } from "./components/keepKeyFromText";
import { installTouchHold } from "./components/touchHold";
import { followKeyboard } from "./keyboardViewport";
// In a browser that refuses its storage, naming it already throws: asked inside, where that gives the default look.
applyAppearance(document.documentElement, readAppearance(
  import.meta.env.VITE_FOLIO_HOME === "web" ? { getItem: (key) => localStorage.getItem(key) } : localStorage));
// In the browser version the fonts wait until this tab holds the writer lock (web/WriterGate).
if (import.meta.env.VITE_FOLIO_HOME !== "web") migrateInterfaceFont();
if (import.meta.env.VITE_FOLIO_HOME !== "web") void initFonts();
installWebMenuGuard(document);
installPageCopy(document);
installTouchInput();
// Before React mounts, so these are the first window listeners.
guardPageKeys();
installTouchHold();
followKeyboard();
const root = document.getElementById("root")!;
if (import.meta.env.VITE_FOLIO_HOME === "web") {
  // One tab writes at a time, and no project is read before this tab holds the lock. Too old a browser keeps
  // boot.js's message in #root.
  if (!Reflect.get(window, "__WS_UNSUPPORTED__")) void import("./web/WriterGate").then((m) => m.startWeb(root));
} else {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
