/**
 * What the interface says of Google Drive, by state. It loads none of the store or the engine: the first screen
 * reads this, and their code comes after.
 */
import { formatDate } from "../dates";
import type { DriveState } from "./driveStore";
import type { ProjectState } from "./sync";
import { MACHINE } from "../machineWord";

export const CONFLICT = `This project was changed here and on another ${MACHINE}. Both are kept, as two projects.`;
export const NEWER_WAITS = "A newer copy is in Google Drive. It comes in when you open the project.";
export const NEWER_OPEN = "A newer copy is in Google Drive. Close this project's tab, then open the project again to get it.";
export const TRASHED = "This project is no longer in Google Drive.";
export const DAMAGED = "The file in Google Drive can no longer be read. Put back makes a new one and leaves that one alone.";
const DAMAGED_THERE = "The file in Google Drive can no longer be read. Open the project and press its Saved mark.";
export const OTHER_ACCOUNT = "This project is kept in another account's Google Drive, not in this one.";

export const isNewer = (p: ProjectState) => p.message === NEWER_WAITS || p.message === NEWER_OPEN;
/** Has writing that is on its way to Drive, or could not go. */
export const unsent = (p: ProjectState) =>
  p.state === "sending" || p.state === "failed" || (p.state === "waiting" && !isNewer(p));

/** "Storage location" speaks of Drive only when every project that is sent is in it, and there is one. */
export function allInDrive({ phase, looked, projects }: DriveState): boolean {
  const all = Object.values(projects);
  return phase === "on" && !!looked && all.some((p) => p.state === "sent" || p.state === "conflict") &&
    !all.some((p) => unsent(p) || p.state === "not-in-drive");
}

export const short = (title: string) => (title.length > 40 ? `${[...title].slice(0, 40).join("").trimEnd()}…` : title);

/** Settings, while signed in: the first trouble, or how much waits. */
export function statusLine({ projects, looked }: DriveState, titles: ReadonlyMap<string, string>): string {
  const all = Object.entries(projects);
  const trouble = all.find(([, p]) => p.state === "failed") ?? all.find(([, p]) => p.state === "not-in-drive");
  if (trouble) {
    const title = titles.get(trouble[0]);
    // "Put back" stands under the project's Saved mark, not here.
    const said = trouble[1].message === DAMAGED ? DAMAGED_THERE : trouble[1].message;
    return `${title ? `“${short(title)}”: ` : ""}${said}`;
  }
  if (!looked) return "Looking at Google Drive…";
  const waiting = all.filter(([, p]) => unsent(p)).length;
  if (!waiting) return "All projects are in Google Drive";
  return waiting === 1 ? "1 project waiting" : `${waiting} projects waiting`;
}

/** Settings > Storage, when there is no folder to show. */
export function noFolder({ account, phase }: DriveState): string | null {
  if (!account) return "Sign in under General to see the folder your projects are saved in.";
  if (phase === "reconnect" || phase === "signing-in")
    return "Reconnect Google Drive under General to see the folder your projects are saved in.";
  return phase === "unavailable" ? "Google Drive cannot be reached just now." : null;
}

/** What is happening to the folder, or why it did not. */
export function folderNews({ choosing, moving, failed }: NonNullable<DriveState["folder"]>): string {
  if (choosing) return "Choose the folder in the window that opened.";
  if (moving) return moving === 1 ? "Moving the projects: 1 is left." : `Moving the projects: ${moving} are left.`;
  return failed ?? "";
}

/** What is asked before a sign-out; null when everything is in Drive. */
export function signOutQuestion({ phase, looked, projects }: DriveState): string | null {
  const waiting = Object.values(projects).filter(unsent).length;
  const stay = "Your projects stay in this browser.";
  if (waiting)
    return `${waiting === 1 ? "1 project has" : `${waiting} projects have`} changes that are not in Google Drive yet. ${stay}`;
  return phase === "on" && looked ? null : `It cannot be checked just now whether every change is in Google Drive. ${stay}`;
}

export type SavedRow = { value: string; note?: string; action?: "putBack" | "newer" };

/** The "Google Drive" row under the Saved mark; null for a project that is not sent. */
export function savedRow({ phase, projects }: DriveState, id: string, openInTab: boolean): SavedRow | null {
  if (phase === "reconnect" || phase === "signing-in")
    return { value: "Not connected", note: "Reconnect Google Drive in Settings > General. What waits stays in this browser." };
  if (phase === "unavailable") return { value: "Cannot be reached", note: "It is tried again by itself." };
  const p = projects[id];
  if (!p) return null;
  if (isNewer(p))
    return openInTab
      ? { value: "Newer copy there", note: "A newer copy is in Google Drive.", action: "newer" }
      : { value: "Newer copy there", note: NEWER_WAITS };
  const sent = p.at ? `Sent ${formatDate(new Date(p.at), true)}` : "Sent";
  switch (p.state) {
    case "sent": return { value: sent };
    case "conflict": return { value: sent, note: p.message };
    case "waiting": return { value: "Waiting", note: p.message };
    case "sending": return { value: "Sending" };
    case "not-in-drive": return { value: "Not there", note: p.message, action: "putBack" };
    case "failed": return { value: "Not sent", note: p.message };
  }
}

export const sizeWords = (bytes: number) =>
  bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
