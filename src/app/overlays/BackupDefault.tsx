// Backups are on from the first launch: a writer who never chose a folder gets Documents > Writing
// Software Backups, and a corner notice says so. Only in the Mac app.
import { useEffect, useRef } from "react";
import type { AppContext } from "../../actions/context";
import { backupError, defaultBackupFolder, seedBackupFolder } from "../../native/backup";
import { backupFolder } from "../../settings/defs/backup";
import { hasStoredSetting, resetSetting, writeSetting } from "../../settings/store";
import { desktop } from "../../storage";
import { defineOverlay } from "../overlays";

const BACKUPS_ON =
  "Backups are on. Dated copies go to Documents > Writing Software Backups. Change or turn this off in Settings > Storage.";

/** Tries once per launch, so a refusal is one notice; it writes nothing, and the next launch tries again. */
export function createBackupDefault(): (notify: (text: string) => void) => Promise<void> {
  let tried = false;
  return async (notify) => {
    if (tried || !desktop) return;
    tried = true;
    try {
      const path = await seedBackupFolder({
        has: () => hasStoredSetting(backupFolder),
        folder: defaultBackupFolder,
        write: (folder) => {
          const stored = writeSetting(backupFolder, folder);
          // Not stored: the folder is not put to use either, and the next launch asks again.
          if (!stored) resetSetting(backupFolder);
          return stored;
        },
      });
      if (path) notify(BACKUPS_ON);
    } catch (error) {
      if (!hasStoredSetting(backupFolder)) notify(`Backups could not be turned on: ${backupError(error)}`);
    }
  };
}

const turnBackupsOn = createBackupDefault();

function BackupDefault({ ctx }: { ctx: AppContext }) {
  const notify = useRef(ctx.notify);
  notify.current = ctx.notify;
  useEffect(() => {
    void turnBackupsOn((text) => notify.current(text));
  }, []);
  return null;
}

defineOverlay({ id: "backupDefault", render: (ctx) => <BackupDefault ctx={ctx} /> });
