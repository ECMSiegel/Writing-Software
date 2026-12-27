import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { useOptionalAppContext } from "../actions/context";
import { saveEverything } from "../app/saveGate";
import { backupError, backupNow, listBackups } from "../native/backup";
import { revealPath } from "../native/shell";
import { RESTORE_BACKUP_EVENT, RESTORE_FAILED_EVENT } from "../native/restore";
import { whyOf } from "../save-queue";
import { desktop } from "../storage";
import { capabilities } from "../web/capabilities";
import { backupFolder, backupKeep } from "./defs/backup";
import { hasStoredSetting, isUnsaved, onSettingsChange, useSetting } from "./store";
import { formatDate } from "../dates";

type Note = { text: string; error?: boolean } | null;

const errorText = (error: unknown) => whyOf("That did not work", backupError(error));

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
      setLastBackup(items.at(-1)?.madeAt ?? null);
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

  useEffect(() => {
    const failed = (event: Event) => {
      event.preventDefault();
      setNote({ text: (event as CustomEvent<string>).detail, error: true });
    };
    window.addEventListener(RESTORE_FAILED_EVENT, failed);
    return () => window.removeEventListener(RESTORE_FAILED_EVENT, failed);
  }, []);

  const choose = async () => {
    try {
      let selected: string | null;
      if (desktop) {
        const { open } = await import("@tauri-apps/plugin-dialog");
        selected = await open({ directory: true, multiple: false, title: "Choose a backup folder" });
      } else {
        selected = window.prompt("Backup folder path", folder);
      }
      if (!selected) return;
      setFolder(selected);
      setNote(isUnsaved(backupFolder)
        ? { text: "The folder could not be saved. It is used only until the app closes.", error: true }
        : { text: "Backup folder selected." });
    } catch (error) {
      setNote({ text: errorText(error), error: true });
    }
  };

  const turnOff = (event: MouseEvent<HTMLButtonElement>) => {
    // The button takes itself away, so a keyboard that was on it moves to its neighbour.
    if (document.activeElement === event.currentTarget) chooseButton.current?.focus();
    setFolder("");
    setNote(isUnsaved(backupFolder) ? { text: "That could not be saved. Backups are off only until the app closes.", error: true } : null);
  };

  const makeBackup = async () => {
    if (!project || !folder || busy) return;
    setBusy(true);
    setNote(null);
    try {
      // The Mac copies what it has stored, so what is not saved yet goes in first.
      const all = await saveEverything();
      if (!all.saved && all.unsaved.includes(project.id)) throw new Error(`No backup was made. ${all.message}`);
      await backupNow(project.id, folder, keep, project.title);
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
        {/* Not switched off while it works: the keyboard would move to "Turn off", and a second Enter would press that. */}
        <button type="button" className="settings-button" disabled={!project || !folder} aria-disabled={busy || undefined} onClick={() => void makeBackup()}>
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
