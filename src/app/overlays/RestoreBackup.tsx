import { useEffect, useRef, useState } from "react";
import type { AppContext } from "../../actions/context";
import { FilePicker } from "../../components/controls/FilePicker";
import { RESTORE_BACKUP_EVENT, restoreFromBackup } from "../../native/restore";
import { backupFolder } from "../../settings/defs/backup";
import { useSetting } from "../../settings/store";
import { saidOf, webRestoreIo } from "../../web/webRestore";
import { DialogResult, ModalFrame } from "../ProjectDialogs";
import { working } from "../atWork";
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
    // Work from the press until it has finished or failed, a folder choice that is cancelled too (app/atWork.ts).
    const onEvent = () => void working(run);
    window.addEventListener(RESTORE_BACKUP_EVENT, onEvent);
    return () => window.removeEventListener(RESTORE_BACKUP_EVENT, onEvent);
  }, []);

  return null;
}

// ---- web-picker (card O16): a browser hands over a chosen folder's files, so the chooser is a button in a dialog ----
function RestoreInBrowser({ ctx }: { ctx: AppContext }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const latest = useRef(ctx);
  latest.current = ctx;

  useEffect(() => {
    const show = () => {
      setSaid("");
      setOpen(true);
    };
    window.addEventListener(RESTORE_BACKUP_EVENT, show);
    return () => window.removeEventListener(RESTORE_BACKUP_EVENT, show);
  }, []);

  // Work from the press of Choose (app/atWork.ts). `end` is called on every way out of it.
  const finish = useRef<() => void>(undefined);
  const begin = () => {
    if (!finish.current) void working(() => new Promise<void>((done) => (finish.current = done)));
  };
  const end = () => {
    finish.current?.();
    finish.current = undefined;
  };

  const restore = async (files: File[]) => {
    setBusy(true);
    let restored;
    try {
      restored = await restoreFromBackup("backup", webRestoreIo(files));
    } catch (error) {
      setSaid(saidOf(error));
      end();
      return;
    } finally {
      setBusy(false);
    }
    setOpen(false);
    try {
      await latest.current.refreshLibrary();
      await latest.current.app.openProjectLink?.(restored.id, null);
    } finally {
      const { title, missingPdfs: lost } = restored;
      const missing = lost > 0 ? ` ${lost} PDF${lost === 1 ? " was" : "s were"} not in the backup.` : "";
      latest.current.notify(`Restored as "${title}".${missing}`);
      end();
    }
  };

  if (!open) return null;
  return (
    <ModalFrame title="Restore from a backup folder" busy={busy} onCancel={() => { end(); setOpen(false); }}>
      <p className="dialog-body">
        Choose one of the dated folders inside a project's backup folder. It is restored as a new project.
      </p>
      <DialogResult text={busy ? "Restoring…" : said} />
      <div className="dialog-actions cluster gap-4">
        <FilePicker label="Backup folder" directory onFiles={(files) => void restore(files)} onNone={end}>
          {(choose) => (
            <button type="button" className="primary" disabled={busy} onClick={() => { begin(); choose(); }}>Choose...</button>
          )}
        </FilePicker>
      </div>
    </ModalFrame>
  );
}

defineOverlay({
  id: "restoreBackup",
  // The compile-time test that picks the web home (storeHomes/home.ts), so no other build holds the dialog.
  render: (ctx) =>
    import.meta.env.VITE_FOLIO_HOME === "web" ? <RestoreInBrowser ctx={ctx} /> : <RestoreBackup ctx={ctx} />,
});
