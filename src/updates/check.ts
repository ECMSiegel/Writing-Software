import { fetchText, type FetchText } from "../research/lookup";

export const RELEASE_API = "https://api.github.com/repos/ECMSiegel/Writing-Software/releases/latest";
export type UpdateResult =
  | { state: "current" }
  | { state: "newer"; version: string; notes: string; url: string }
  | { state: "error"; text: string };

type Version = { core: [number, number, number]; prerelease: string[] };
function versionOf(raw: string): Version | null {
  const match = raw.trim().match(/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/);
  if (!match) return null;
  const core = match.slice(1, 4).map(Number);
  if (!core.every(Number.isSafeInteger)) return null;
  const prerelease = match[4]?.split(".") ?? [];
  if (prerelease.some((part) => /^\d+$/.test(part) && part.length > 1 && part.startsWith("0"))) return null;
  return { core: core as Version["core"], prerelease };
}
function compare(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1;
  if (!a.prerelease.length || !b.prerelease.length) return a.prerelease.length === b.prerelease.length ? 0 : a.prerelease.length ? -1 : 1;
  for (let i = 0; i < Math.max(a.prerelease.length, b.prerelease.length); i++) {
    const x = a.prerelease[i], y = b.prerelease[i];
    if (x === undefined || y === undefined) return x === y ? 0 : x === undefined ? -1 : 1;
    if (x === y) continue;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn && yn) return x.length !== y.length ? (x.length < y.length ? -1 : 1) : (x < y ? -1 : 1);
    if (xn !== yn) return xn ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}
const error = (text: string): UpdateResult => ({ state: "error", text });

/** Fetch GitHub's latest published release on demand; never called automatically. */
export async function checkForUpdate(current: string, fetch: FetchText = fetchText): Promise<UpdateResult> {
  const currentVersion = versionOf(current);
  if (!currentVersion) return error("The installed version could not be read.");
  let body: string;
  try {
    body = await fetch(RELEASE_API);
  } catch (cause) {
    const status = (cause as { status?: unknown } | null)?.status;
    if (typeof status === "number") return error(`GitHub answered with HTTP ${status} -- try again later`);
    // The browser preview explains itself; any other failure is GitHub not being reachable.
    if (cause instanceof Error && /browser preview/.test(cause.message)) return error(cause.message);
    return error("Couldn't reach GitHub -- check the connection and try again");
  }
  try {
    const payload: unknown = JSON.parse(body);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return error("GitHub returned an invalid release response.");
    const release = payload as { tag_name?: unknown; html_url?: unknown; body?: unknown };
    if (typeof release.tag_name !== "string" || !versionOf(release.tag_name)) return error("GitHub returned an invalid release version.");
    const latestVersion = versionOf(release.tag_name)!;
    if (compare(latestVersion, currentVersion) <= 0) return { state: "current" };
    if (typeof release.html_url !== "string") return error("GitHub returned an invalid download page.");
    let url: URL;
    try { url = new URL(release.html_url); } catch { return error("GitHub returned an invalid download page."); }
    if (url.protocol !== "https:" || url.hostname !== "github.com" || !url.pathname.startsWith("/ECMSiegel/Writing-Software/releases/"))
      return error("GitHub returned an unsafe download page.");
    return {
      state: "newer",
      version: release.tag_name.replace(/^v/, ""),
      notes: typeof release.body === "string" ? release.body : "",
      url: url.href,
    };
  } catch (cause) {
    const text = cause instanceof Error && cause.message.trim() ? cause.message : "Could not check for updates. Try again later.";
    return error(text);
  }
}
