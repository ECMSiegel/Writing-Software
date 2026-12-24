/** Every project this browser holds, each with what is known of its last copy and "Save a copy". */
import { useEffect, useRef, useState } from "react";
import { working } from "../app/atWork";
import { ChoiceList, type ChoiceRow } from "../app/ProjectDialogs";
import { saveEverything } from "../app/saveGate";
import { describeLastCopy, readLastCopy } from "../carry/lastCopy";
import { saveCompleteCopy } from "../carry/saveCopy";
import type { SaveResult } from "../native/saveFile";
import { wordsOf } from "../save-queue";
import { storage } from "../storage";
import { home } from "../storeHomes/home";
import { leftoverJournals } from "./wipe";

export const MAKING = "Making a copy…";

/** What is said once a file has left, or has not. A browser never says whether it kept one. */
export const copyWords = (result: SaveResult): string =>
  result.outcome === "saved" ? `Saved to ${result.path}.`
  : result.outcome === "handed" ? "A copy was handed to your browser."
  : result.outcome === "failed" ? result.message
  : "";

type Row = { id: string; title: string; revision: number | null; aside: boolean };

/** Those in Recently deleted come last: they are removed with the rest. */
async function readRows(): Promise<Row[]> {
  // So that "changed since" counts what was typed a moment ago.
  const all = await saveEverything();
  const rows: Row[] = [];
  for (const { id, title } of (await storage.list()).projects) {
    // A damaged project has no revision to give; it still has its row.
    // Words that could not be saved are not in the stored revision: -1 is no copy's.
    const revision = !all.saved && all.unsaved.includes(id) ? -1 : await home().loadRaw(id).then((p) => p?.revision ?? null, () => null);
    rows.push({ id, title, revision, aside: false });
  }
  for (const { id, title, revision } of await home().listAside())
    rows.push({ id, title, revision: revision ?? null, aside: true });
  return rows;
}

function noteOf({ id, revision, aside }: Row, unsaved: Set<string>): string {
  const record = readLastCopy(id);
  return [
    describeLastCopy(record, revision ?? record?.revision ?? 0),
    record?.outcome === "handed" && "Your browser does not say whether it was kept.",
    unsaved.has(id) && "Has changes that were never saved.",
    aside && "In Recently deleted.",
  ].filter(Boolean).join(" ");
}

export function CopyList({ onResult, extra = [], busy = false, version = 0 }: {
  /** The one line that says how a copy went. */
  onResult(text: string): void;
  /** Rows after the projects. */
  extra?: ChoiceRow[];
  busy?: boolean;
  /** Changing it reads the list again. */
  version?: number;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [made, setMade] = useState(0);
  const copying = useRef(false);
  useEffect(() => {
    let live = true;
    readRows().then((read) => live && setRows(read), (e) => live && onResult(wordsOf(e)));
    return () => {
      live = false;
    };
  }, [version, made]);
  const copy = async ({ id, title }: Row) => {
    if (copying.current) return;
    copying.current = true;
    onResult(MAKING);
    await working(async () => {
      const all = await saveEverything();
      // Only what did not save is held back; trouble in another project does not keep this one from being copied.
      if (!all.saved && all.unsaved.includes(id))
        return onResult("Your latest changes are not saved yet, so the copy would miss them: " + all.message);
      const { result, missing } = await saveCompleteCopy({ id, title, record: true });
      const lacked = missing.length ? ` The project itself lacked: ${missing.join(", ")}.` : "";
      onResult(result.outcome === "cancelled" ? "" : copyWords(result) + lacked);
    }).catch((e) => onResult("A copy could not be made: " + wordsOf(e)));
    copying.current = false;
    setMade((n) => n + 1);
  };
  const unsaved = new Set(leftoverJournals(localStorage).map((c) => c.projectId));
  return <ChoiceList rows={rows ? [
    ...rows.map((row) => ({
      id: row.id,
      name: row.title,
      note: noteOf(row, unsaved),
      actions: [{ label: "Save a copy", disabled: busy, run: () => void copy(row) }],
    })),
    ...extra,
  ] : []} />;
}
