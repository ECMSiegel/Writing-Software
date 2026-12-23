import { home } from "../storeHomes/home";
import type { HomeKind } from "../storeHomes/types";

// What each home offers: "mac" is the Mac app, "preview" the browser preview, "web" the web build.
// true: the control is shown in this home.
// The "web" column is the plan: the web home is not built yet (card O4).
const answers = (table: Record<HomeKind, boolean>) => () => table[home().kind];

export const capabilities = {
  /** Back a project up to a folder on disk. Preview: kept in memory only. */
  backupToFolder: answers({ mac: true, preview: true, web: false }),
  /** Restore a project from a backup folder. Preview: the button is disabled and restore refuses. */
  restoreFromFolder: answers({ mac: true, preview: false, web: true }),
  /** Show a folder in Finder. Preview: records the call only. */
  revealInFinder: answers({ mac: true, preview: true, web: false }),
  /** Ask GitHub for the latest release. Preview: a live request from the browser. */
  checkForUpdates: answers({ mac: true, preview: true, web: false }),
  /** List the installed fonts. Preview: always an empty list. */
  systemFontList: answers({ mac: true, preview: false, web: false }),
  /** Choose between the Classic and Typst PDF engines. Preview: shown with Typst greyed out. */
  pdfEngineChoice: answers({ mac: true, preview: true, web: false }),
  /** Refresh a research library from the local Zotero app. Preview: shown; a press says it needs the desktop app. */
  zoteroRefresh: answers({ mac: true, preview: true, web: false }),
  /** Set the Dock icon colour. Preview: remembers the last bytes only. */
  dockIcon: answers({ mac: true, preview: true, web: false }),
  /** Copy a project or section link to the clipboard. Preview: the browser clipboard. */
  copyLinks: answers({ mac: true, preview: true, web: false }),
  /** The app's menu bar model is kept and its items can run. Preview: kept in memory, no bar on screen. */
  menuBar: answers({ mac: true, preview: true, web: false }),
  /** Hand deleted projects to the Mac's Trash. Preview: shown; old items only leave its own list. */
  macTrash: answers({ mac: true, preview: true, web: false }),
};
