import { useEffect, useState } from "react";
import { useOptionalAppContext } from "../actions/context";
import { backupNow, listBackups } from "../native/backup";
import { revealPath } from "../native/shell";
import { RESTORE_BACKUP_EVENT } from "../native/restore";
import { desktop } from "../storage";
import { backupKeep } from "./defs/backup";
import { useSetting } from "./store";

type Note = { text: string; error?: boolean } | null;

const errorText = (error: unknown) => error instanceof Error ? error.message : "That did not work.";

export function BackupBlock({ folder, setFolder }: { folder: string; setFolder: (value: string) => void }) {
  const ctx = useOptionalAppContext();
  const project = ctx?.project ?? null;
  const [keep] = useSetting(backupKeep);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);

  const refresh = async () => {
    if (!folder || !project) {
      setLastBackup(null);
      return;
    }
    try {
      const items = await listBackups(project.id, folder);
      const latest = items.reduce< string | null >(
        (date, item) => !date || Date.parse(item.madeAt) > Date.parse(date) ? item.madeAt : date,
        null,
      );
      setLastBackup(latest);
    } catch (error) {
      setNote({ text: errorText(error), error: true });
    }
  };

  useEffect(() => {
    void refresh();
    const update = () => void refresh();
    window.addEventListener("personal-word:backup-made", update);
    return () => window.removeEventListener("personal-word:backup-made", update);
  }, [project?.id, folder]);

  const choose = async () => {
    try {
      let selected: string | string[] | null;
      if (desktop) {
        const { open } = await import("@tauri-apps/plugin-dialog");
        selected = await open({ directory: true, multiple: false, title: "Choose a backup folder" });
      } else {
        selected = window.prompt("Backup folder path", folder);
      }
      const chosen = Array.isArray(selected) ? selected[0] : selected;
      if (!chosen) return;
      setFolder(chosen);
      setNote({ text: "Backup folder selected." });
    } catch (error) {
      setNote({ text: errorText(error), error: true });
    }
  };

  const makeBackup = async () => {
    if (!project || !folder || busy) return;
    setBusy(true);
    setNote(null);
    try {
      await backupNow(project.id, folder, keep, project.title);
      await refresh();
      window.dispatchEvent(new Event("personal-word:backup-made"));
      setNote({ text: "Backup created." });
    } catch (error) {
      setNote({ text: errorText(error), error: true });
    } finally {
      setBusy(false);
    }
  };

  const showFolder = async () => {
    if (!folder) return;
    try {
      await listBackups(project?.id ?? "", folder);
      await revealPath(folder);
    } catch (error) {
      setNote({ text: errorText(error), error: true });
    }
  };

  return (
    <div className="stack gap-2">
      <div className="cluster gap-2">
        <span className="row-label" title={folder}>{folder || "Off"}</span>
        <button type="button" className="settings-button" onClick={() => void choose()}>Choose...</button>
      </div>
      <div className="cluster gap-2">
        <button type="button" className="settings-button" disabled={!project || !folder || busy} onClick={() => void makeBackup()}>
          {busy ? "Backing up..." : "Back up now"}
        </button>
        <button type="button" className="settings-button" disabled={!folder} onClick={() => void showFolder()}>
          Show in Finder
        </button>
        <button
          type="button"
          className="settings-button"
          disabled={!desktop}
          title={desktop ? undefined : "Restore needs the Mac app."}
          onClick={() => window.dispatchEvent(new Event(RESTORE_BACKUP_EVENT))}
        >
          Restore from a backup...
        </button>
      </div>
      <p className="settings-status" role="status">
        {lastBackup ? `Last backup: ${new Date(lastBackup).toLocaleString()}` : folder ? project ? "No backups yet." : "Open a project to see its backups." : "Automatic backups are off."}
      </p>
      {note && <p className="settings-status" role="status" data-error={note.error || undefined}>{note.text}</p>}
    </div>
  );
}
