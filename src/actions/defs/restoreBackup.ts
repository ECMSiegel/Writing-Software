import { defineAction } from "../core";
import { RESTORE_BACKUP_EVENT } from "../../native/restore";
import { desktop } from "../../storage";

// Restore from a backup. The overlay (src/app/overlays/RestoreBackup.tsx) opens the folder chooser and runs it.
defineAction({
  id: "backup.restore",
  label: "Restore from a backup...",
  menuLabel: "Restore from a backup...",
  group: "File",
  where: "app",
  enabled: () => desktop,
  run: () => {
    window.dispatchEvent(new Event(RESTORE_BACKUP_EVENT));
  },
});
