import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { useOptionalAppContext } from "../actions/context";
import { backupNow, listBackups } from "../native/backup";
import { revealPath } from "../native/shell";
import { RESTORE_BACKUP_EVENT } from "../native/restore";
import { desktop } from "../storage";
import { capabilities } from "../web/capabilities";
import { backupFolder, backupKeep } from "./defs/backup";
import { hasStoredSetting, onSettingsChange, useSetting } from "./store";
import { formatDate } from "../dates";

type Note = { text: string; error?: boolean } | null;

const errorText = (error: unknown) => error instanceof Error ? error.message : "That did not work.";

export function RestoreButton({ className = "settings-button" }: { className?: string }) {
  const can = capabilities.restoreFromFolder();
  return (
    <button
      type="button"
      className={className}
      disabled={!can}
      title={can ? undefined : "Restore needs the Mac app."}
      onClick={() => window.dispatchEvent(new Event(RESTORE_BACKUP_EVENT))}
    >
      Restore from a backup...
    </button>
  );
}

export function BackupBlock({ folder, setFolder }: { folder: string; setFolder: (value: string) => void }) {
  const ctx = useOptionalAppContext();
  const project = ctx?.project ?? null;
  // Missing and explicitly off both read as "". Subscribe to the presence of the key too.
  const retry = () => desktop && !hasStoredSetting(backupFolder);
  const pending = useSyncExternalStore(onSettingsChange, retry, retry);
  const [keep] = useSetting(backupKeep);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);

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

  const turnOff = (event: MouseEvent<HTMLButtonElement>) => {
    // The button takes itself away, so a keyboard that was on it moves to its neighbour.
    if (document.activeElement === event.currentTarget) chooseButton.current?.focus();
    setFolder("");
    setNote(null);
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

  const status = lastBackup
    ? `Last backup: ${formatDate(new Date(lastBackup), true)}`
    : folder
      ? project ? "No backups yet." : "Open a project to see its backups."
      : null;

  return (
    <div className="stack gap-2">
      {/* A row: one control height, so the quiet buttons stand on the label's line. */}
      <div className="row gap-3">
        {/* A cluster of their own never shrinks, so a long folder name cannot break "Turn off" in two. A row too: with the
            name under them they still stand on the label's line. */}
        <div className="row cluster gap-3">
          <button ref={chooseButton} type="button" className="settings-text-action" onClick={() => void choose()}>Choose...</button>
          {(folder || pending) && <button type="button" className="settings-text-action" onClick={turnOff}>Turn off</button>}
        </div>
        <span title={folder}>{folder || (pending ? "Will try at next launch" : "Off")}</span>
      </div>
      <div className="cluster gap-2">
        <button type="button" className="settings-button" disabled={!project || !folder || busy} onClick={() => void makeBackup()}>
          {busy ? "Backing up..." : "Back up now"}
        </button>
        {capabilities.revealInFinder() && (
          <button type="button" className="settings-button" disabled={!folder} onClick={() => void showFolder()}>
            Show in Finder
          </button>
        )}
        <RestoreButton />
      </div>
      {status && <p className="settings-status" role="status">{status}</p>}
      {note && <p className="settings-status" role="status" data-error={note.error || undefined}>{note.text}</p>}
    </div>
  );
}
