import { createElement } from "react";
import { home } from "../../storeHomes/home";
import { DriveFolder, DriveSettings } from "../DriveSettings";
import { defineSetting } from "../store";

// Named to be read after webStorage.ts: the dialog style sheet DriveSettings brings then keeps its place among the others.
export const driveAccount = defineSetting<null>({
  id: "general.drive",
  reach: "app",
  default: null,
  parse: () => undefined,
  label: "Account",
  tab: "general",
  group: "Google Drive",
  keywords: ["google", "drive", "sign in", "sign into", "sign out", "account", "sync", "cloud", "copy"],
  buttonsOnly: true,
  control: {
    kind: "custom",
    // The web version only (see webStorage.ts).
    render: () => (import.meta.env.VITE_FOLIO_HOME === "web" && home().kind === "web" ? createElement(DriveSettings) : null),
  },
});

export const driveFolder = defineSetting<null>({
  id: "storage.driveFolder",
  reach: "app",
  default: null,
  parse: () => undefined,
  label: "Folder",
  tab: "storage",
  group: "Google Drive",
  keywords: ["google", "drive", "folder", "where", "save"],
  buttonsOnly: true,
  control: {
    kind: "custom",
    render: () => (import.meta.env.VITE_FOLIO_HOME === "web" && home().kind === "web" ? createElement(DriveFolder) : null),
  },
});
