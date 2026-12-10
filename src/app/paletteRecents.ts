import { appStorage } from "./sessionState";

// The last few palette commands run, newest first, listed at the top of the palette.
const RECENT_ACTIONS_KEY = "personal-word.palette.recent";
export function readRecentActions(): string[] {
  try {
    const raw: unknown = JSON.parse(appStorage().getItem(RECENT_ACTIONS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}
export function rememberAction(id: string) {
  try {
    appStorage().setItem(RECENT_ACTIONS_KEY, JSON.stringify([id, ...readRecentActions().filter((x) => x !== id)].slice(0, 5)));
  } catch {
    // The recent list is a convenience.
  }
}
export const rank = (recent: string[], paletteId: string) => {
  const i = recent.indexOf(paletteId.replace(/^action:/, ""));
  return i < 0 ? 99 : i;
};
