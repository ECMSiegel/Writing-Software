import { useEffect, useState } from "react";
import "../components/popover.css";
import { allSettings, readSetting } from "../settings/store";
import { listBackups } from "../native/backup";
import { projectHealth, type Health } from "../native/health";
import { revealPath } from "../native/shell";
import { storage } from "../storage";
import type { SaveStatus } from "../save-queue";

export type HealthRow = { label: string; value: string };
export type BackupState = { state: "off" } | { state: "none" } | { state: "at"; madeAt: string };

const when = (iso: string) => new Date(iso).toLocaleString();

const COULD_NOT_READ = "Could not be read";

/** The five facts a person sees in the health popover, in order. `failed` means the health read itself errored. */
export function healthRows(
  health: Health | null,
  status: SaveStatus,
  backup: BackupState,
  failed = false,
): HealthRow[] {
  const unread = !health && failed;
  const lastSaved =
    status.state === "pending"
      ? "Waiting to save"
      : status.state === "saving"
        ? "Saving now"
        : status.state === "error"
          ? `Not saved: ${status.message ?? "unknown error"}`
          : health
            ? health.savedAt
              ? when(health.savedAt)
              : "Unknown"
            : unread
              ? COULD_NOT_READ
              : "Checking";
  const check = health
    ? health.check === "ok"
      ? "Passed"
      : `Problem: ${health.check}`
    : unread
      ? COULD_NOT_READ
      : "Checking";
  const safety = health
    ? health.safetyCopyAt
      ? when(health.safetyCopyAt)
      : "None yet"
    : unread
      ? COULD_NOT_READ
      : "Checking";
  const readable = health
    ? health.readableCopyCurrent
      ? "Up to date"
      : "Out of date"
    : unread
      ? COULD_NOT_READ
      : "Checking";
  const lastBackup =
    backup.state === "off" ? "Off" : backup.state === "none" ? "None yet" : when(backup.madeAt);
  return [
    { label: "Last saved", value: lastSaved },
    { label: "Storage check", value: check },
    { label: "Safety copy from the last session", value: safety },
    { label: "Readable copy", value: readable },
    { label: "Last backup", value: lastBackup },
  ];
}

/** The backup folder setting (MY32 declares it as "backup.folder"; empty or missing means off). */
async function readBackup(projectId: string): Promise<BackupState> {
  const def = allSettings().find((d) => d.id === "backup.folder");
  const folder = def ? String(readSetting(def)) : "";
  if (!folder) return { state: "off" };
  const items = await listBackups(projectId, folder);
  if (items.length === 0) return { state: "none" };
  const latest = items.reduce((a, b) => (Date.parse(b.madeAt) > Date.parse(a.madeAt) ? b : a));
  return { state: "at", madeAt: latest.madeAt };
}

export function HealthPopover({
  projectId,
  status,
  anchor,
  onClose,
}: {
  projectId: string;
  status: SaveStatus;
  anchor: DOMRect;
  onClose: () => void;
}) {
  const [health, setHealth] = useState<Health | null>(null);
  const [backup, setBackup] = useState<BackupState>({ state: "off" });
  const [root, setRoot] = useState("");
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    projectHealth(projectId)
      .then((h) => live && setHealth(h))
      .catch((e) => live && setFailed(String(e)));
    readBackup(projectId)
      .then((b) => live && setBackup(b))
      .catch(() => live && setBackup({ state: "none" }));
    storage.path().then((p) => live && setRoot(p)).catch(() => {});
    return () => {
      live = false;
    };
  }, [projectId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target?.closest?.(".health-popover")) onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  return (
    <div
      className="popover panel health-popover"
      role="dialog"
      aria-label="Storage health"
      style={{
        position: "fixed",
        left: anchor.left,
        // Always opens just below the Saved mark; in a short window it scrolls rather than moving up over the mark.
        top: anchor.bottom + 4,
        maxHeight: Math.max(120, window.innerHeight - anchor.bottom - 8),
        overflowY: "auto",
      }}
    >
      {healthRows(health, status, backup, failed !== null).map((row) => (
        <div className="row" key={row.label}>
          <span className="row-label">{row.label}</span>
          <span className="row-value">{row.value}</span>
        </div>
      ))}
      <button
        type="button"
        className="row"
        disabled={!root}
        onClick={() => void revealPath(`${root}/${projectId}`)}
      >
        Show in Finder
      </button>
    </div>
  );
}
