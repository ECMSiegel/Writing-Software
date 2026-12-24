import { desktop } from "../storage";
import { macHome } from "./macHome";
import { previewHome } from "./previewHome";
import type { StoreHome } from "./types";
import { webHome } from "./web/webHome";

/** The one answer to "where do projects live?". Decided on every call. */
export function home(): StoreHome {
  if (desktop) return macHome;
  if (import.meta.env.VITE_FOLIO_HOME === "web") return webHome;
  return previewHome;
}
