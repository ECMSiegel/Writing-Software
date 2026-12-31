import { useEffect, useRef } from "react";
import type { AppContext } from "../../actions/context";
import { useDrive } from "../../drive/useDrive";
import { isNewer, short } from "../../drive/words";
import { storage } from "../../storage";
import { doneThisSession, noteDone } from "../../web/browserFacts";
import { defineOverlay } from "../overlays";
import { isOpenInTab } from "../saveGate";
import { MACHINE } from "../../machineWord";

const SIGN_IN_SAID = "folio.drive.saidSignIn";
/** What has been told of, so that each is told once. */
const told = new Set<string>();

const titleOf = async (id: string) =>
  short((await storage.list()).projects.find((p) => p.id === id)?.title || "Untitled");

/**
 * The browser version with Drive: reads the list again when a project is added or replaced behind the page, and gives
 * one notice when both copies were kept, when a newer copy waits behind an open tab, and when Google wants a new
 * sign-in. Nothing for waiting, for no network or for a retry.
 */
function DriveNotices({ ctx }: { ctx: AppContext }) {
  const app = useRef(ctx);
  app.current = ctx;
  const state = useDrive()?.state;
  const changed = state?.changed ?? 0;

  useEffect(() => {
    if (changed) void app.current.refreshLibrary().catch(() => {});
  }, [changed]);

  useEffect(() => {
    for (const { id, copy } of state?.kept ?? []) {
      if (told.has(copy)) continue;
      told.add(copy);
      void Promise.all([titleOf(id), titleOf(copy)]).then(([mine, other]) => app.current.notify(
        `“${mine}” was changed here and on another ${MACHINE}. Both are kept: “${mine}” and “${other}”.`), () => {});
    }
  }, [state?.kept]);

  useEffect(() => {
    for (const [id, project] of Object.entries(state?.projects ?? {})) {
      const key = "newer:" + id;
      if (!isNewer(project)) told.delete(key);
      else if (!told.has(key) && isOpenInTab(id)) {
        told.add(key);
        void titleOf(id).then((title) => app.current.notify(`A newer copy of “${title}” is in Google Drive.`,
          { label: "Get the newer copy", run: () => void app.current.app.reopenProject?.(id) }), () => told.delete(key));
      }
    }
  }, [state?.projects, ctx.project?.id]);

  useEffect(() => {
    if (state?.phase !== "reconnect" || doneThisSession(SIGN_IN_SAID)) return;
    noteDone(SIGN_IN_SAID);
    app.current.notify(
      "Reconnect Google Drive, in Settings > General, to keep sending. What waits stays in this browser.");
  }, [state?.phase]);

  return null;
}

// The compile-time test that picks the web home (storeHomes/home.ts), so no other build holds any of this.
if (import.meta.env.VITE_FOLIO_HOME === "web")
  defineOverlay({ id: "driveNotices", render: (ctx) => <DriveNotices ctx={ctx} /> });
