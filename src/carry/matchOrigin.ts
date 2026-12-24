/** What a file is to the projects here (CONTRACTS K4.2). It only looks; `bringBack` does. */
import type { SyncRecord } from "./sync";
import type { Unpacked } from "./unpack";

/** A project here that came from where the file did. `fingerprint` is null when the project cannot be read. */
export type Local = {
  id: string;
  revision: number | null;
  fingerprint: string | null;
  memory: SyncRecord | null;
  /** It has writing that lives only in its recovery journal. */
  hasJournal: boolean;
  /** It is in the tab strip. */
  isOpen: boolean;
};

export type Match =
  | { kind: "unrelated" }
  | { kind: "same"; id: string }
  | { kind: "newer"; id: string }
  | { kind: "fork"; ids: string[]; openTab?: true };

/**
 * `newer`, the one answer that lets a project be replaced, needs every condition: it is the only project of this
 * lineage and remembers it, the file was made from exactly what is in it now, it has not been saved since, nothing
 * of it waits in a journal, and it is not open. Whatever is not known means `fork`: keep both.
 */
export function classify(
  { fingerprint, manifest }: Pick<Unpacked, "fingerprint" | "manifest">,
  locals: Local[],
  { canReplace }: { canReplace: boolean },
): Match {
  if (!locals.length) return { kind: "unrelated" };
  const same = locals.find((l) => l.fingerprint === fingerprint);
  if (same) return { kind: "same", id: same.id };
  const [only] = locals;
  const unchanged =
    canReplace && locals.length === 1 && only.memory?.originId === manifest.originId &&
    manifest.basedOn !== undefined && only.fingerprint === manifest.basedOn &&
    only.revision === only.memory.revision && !only.hasJournal;
  if (unchanged && !only.isOpen) return { kind: "newer", id: only.id };
  return { kind: "fork", ids: locals.map((l) => l.id), ...(unchanged && { openTab: true }) };
}
