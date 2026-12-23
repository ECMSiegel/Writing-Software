import { desktop } from "../storage";
import { macHome } from "./macHome";
import { previewHome } from "./previewHome";
import type { StoreHome } from "./types";

// Stands in for the web home until it is built (card O4).
const unbuilt = () => Promise.reject(new Error("The web home is not built yet."));
const webHome: StoreHome = {
  kind: "web",
  readLibrary: unbuilt,
  writeLibrary: unbuilt,
  list: unbuilt,
  loadRaw: unbuilt,
  rawProject: unbuilt,
  adoptBase: () => {
    throw new Error("The web home is not built yet.");
  },
  save: unbuilt,
  delete: unbuilt,
  snapshot: unbuilt,
  snapshotStored: unbuilt,
  versions: unbuilt,
  version: unbuilt,
  path: unbuilt,
  flushMirrors: unbuilt,
  stageAssets: unbuilt,
  readAsset: unbuilt,
  assetMeta: unbuilt,
  createProject: unbuilt,
  importComplete: unbuilt,
  keepRecoveryCopy: unbuilt,
  setAside: unbuilt,
  listAside: unbuilt,
  restoreAside: unbuilt,
  purgeAside: unbuilt,
  sweepAside: unbuilt,
  listKeptCopies: unbuilt,
  readWhole: unbuilt,
};

/** The one answer to "where do projects live?". Decided on every call. */
export function home(): StoreHome {
  if (desktop) return macHome;
  if (import.meta.env.VITE_FOLIO_HOME === "web") return webHome;
  return previewHome;
}
