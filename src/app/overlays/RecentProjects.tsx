import { useEffect, useRef } from "react";
import type { AppContext } from "../../actions/context";
import { RECENT_CLEAR_ID, RECENT_PREFIX } from "../../actions/menuModel";
import { setDockRecent } from "../../native/dock";
import { onMenuClick } from "../../native/menu";
import { storage } from "../../storage";
import { capabilities } from "../../web/capabilities";
import { defineOverlay } from "../overlays";
import { announceRecentChanged, clearRecent, forgetRecent, noteOpened, pruneRecent, RECENT_CHANGED, recentProjects } from "../recent";

/** Asks the menu bridge to rebuild File > Open Recent. */
const refreshMenu = announceRecentChanged;

/** Forget projects that are no longer in the saved list (deleted, or set aside in the Trash). */
async function pruneToSaved(): Promise<Set<string> | null> {
  try {
    const ids = new Set((await storage.list()).projects.map((p) => p.id));
    pruneRecent(ids);
    refreshMenu();
    return ids;
  } catch {
    return null; // The list could not be read: leave the recent list as it is.
  }
}

function RecentProjects({ ctx }: { ctx: AppContext }) {
  const current = useRef(ctx);
  current.current = ctx;
  const id = ctx.project?.id;
  const title = ctx.project?.title;

  useEffect(() => {
    if (id && title) {
      noteOpened(id, title);
      refreshMenu();
    }
  }, [id, title]);

  // Each visit to the Projects page (and the launch) drops anything that has gone to the Trash.
  useEffect(() => void pruneToSaved(), [ctx.onProjects]);

  // The Dock icon's menu shows the same list as File > Open Recent, sent again whenever it changes.
  useEffect(() => {
    const send = () => void setDockRecent(recentProjects()).catch(() => {});
    send();
    document.addEventListener(RECENT_CHANGED, send);
    return () => document.removeEventListener(RECENT_CHANGED, send);
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    void onMenuClick(async (item) => {
      if (item === RECENT_CLEAR_ID) {
        clearRecent();
        refreshMenu();
      } else if (item.startsWith(RECENT_PREFIX)) {
        const projectId = item.slice(RECENT_PREFIX.length);
        const saved = await pruneToSaved();
        // Only a project still in the saved list opens; one in the Trash never does.
        if (saved && !saved.has(projectId)) {
          forgetRecent(projectId);
          refreshMenu();
          current.current.notify("That project is no longer in your list.");
        } else await current.current.app.openProjectLink?.(projectId, null);
      }
    }).then((unlisten) => {
      if (cancelled) unlisten();
      else stop = unlisten;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return null;
}

defineOverlay({ id: "recentProjects", render: (ctx) => (capabilities.menuBar() ? <RecentProjects ctx={ctx} /> : null) });
