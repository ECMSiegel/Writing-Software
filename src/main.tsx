import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./components/layout.css";
import "./components/icon-magnify.css";
import "./components/prose-issues.css";
import "./settings/appearance-settings.css";
import "./editor/side-ruler.css";
import { applyAppearance, readAppearance } from "./appearance";
import { initFonts } from "./fonts/registry";
import { migrateInterfaceFont } from "./fonts/migrateInterfaceFont";
applyAppearance(document.documentElement, readAppearance(localStorage));
migrateInterfaceFont();
void initFonts();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
