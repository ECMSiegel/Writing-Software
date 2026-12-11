import { useEffect, useRef } from "react";
import type { AppContext } from "../../actions/context";
import { RESTORE_BACKUP_EVENT, restoreFromBackup } from "../../native/restore";
import { backupFolder } from "../../settings/defs/backup";
import { useSetting } from "../../settings/store";
import { defineOverlay } from "../overlays";

function RestoreBackup({ ctx }: { ctx: AppContext }) {
  const [folder] = useSetting(backupFolder);
  const running = useRef(false);
  const latest = useRef({ ctx, folder });
  latest.current = { ctx, folder };

  useEffect(() => {
    const run = async () => {
      if (running.current) return;
      running.current = true;
      const { ctx: app, folder: start } = latest.current;
      try {
        const { open } = await import("@tauri-apps/plugin-dialog");
        const chosen = await open({
          directory: true,
          multiple: false,
          title: "Choose a dated backup folder to restore",
          defaultPath: start || undefined,
        });
        const path = Array.isArray(chosen) ? chosen[0] : chosen;
        if (!path) return;
        app.notify("Restoring...");
        const restored = await restoreFromBackup(path);
        await app.refreshLibrary();
        await app.app.openProjectLink?.(restored.id, null);
        const missing = restored.missingPdfs > 0 ? ` ${restored.missingPdfs} PDF${restored.missingPdfs === 1 ? " was" : "s were"} not in the backup.` : "";
        app.notify(`Restored as "${restored.title}".${missing}`);
      } catch (error) {
        app.notify(error instanceof Error ? error.message : "That did not work.");
      } finally {
        running.current = false;
      }
    };
    const onEvent = () => void run();
    window.addEventListener(RESTORE_BACKUP_EVENT, onEvent);
    return () => window.removeEventListener(RESTORE_BACKUP_EVENT, onEvent);
  }, []);

  return null;
}

defineOverlay({ id: "restoreBackup", render: (ctx) => <RestoreBackup ctx={ctx} /> });
