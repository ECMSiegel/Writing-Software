import { BUILT_IN_LOOKS } from "./builtin";
import { customLooks, parseLook, saveCustomLook, type Look } from "./looks";
import { MAX_FILE_BYTES, type FileResult } from "../templates/templateFile";

const FORMAT = "personal-word-look";

export function exportLookFile(look: Look): string {
  return JSON.stringify({ format: FORMAT, version: 1, look }, null, 2);
}

/** A look from a file, checked by parseLook (so a night version is kept and checked too); nothing is stored. */
export function readLookFile(text: string): FileResult<{ look: Look }> {
  if (text.length > MAX_FILE_BYTES) return { ok: false, reason: "The look file is over 1 MB." };
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { ok: false, reason: "The look file is not valid JSON." }; }
  if (!parsed || typeof parsed !== "object" || (parsed as { format?: unknown }).format !== FORMAT) {
    return { ok: false, reason: "This is not a Personal Word look file." };
  }
  const version = (parsed as { version?: unknown }).version;
  if (typeof version === "number" && version > 1) return { ok: false, reason: "This look was saved by a newer version of Personal Word." };
  if (version !== 1) return { ok: false, reason: "This look file has an unknown version." };
  const look = parseLook((parsed as { look?: unknown }).look);
  if (!look) return { ok: false, reason: "The look in this file has a name, colour or size that is not allowed." };
  return { ok: true, look };
}

/** Read a look file and keep it as a custom look. A look whose id is taken (by a built-in look or one the person made) gets a new id, so nothing is replaced. */
export function loadLookFile(text: string): FileResult<{ look: Look }> {
  const read = readLookFile(text);
  if (!read.ok) return read;
  const taken = new Set([...BUILT_IN_LOOKS, ...customLooks()].map((l) => l.id));
  let id = read.look.id;
  for (let n = 2; taken.has(id); n++) id = `${read.look.id.slice(0, 58)}-${n}`;
  const look = { ...read.look, id };
  if (!saveCustomLook(look)) return { ok: false, reason: "That look could not be saved." };
  return { ok: true, look };
}
