/** The one way any button makes a complete copy of a project. */
import { working } from "../app/atWork";
import { projectOrigin } from "../model";
import { saveFile, type SaveResult } from "../native/saveFile";
import { readStoredBundle } from "./bundle";
import { writeLastCopy } from "./lastCopy";
import { CARRY_EXTENSION } from "./manifest";
import { readSync, writeSync } from "./sync";

type Wanted = { id: string; title: string; record: boolean };
type Made = { result: SaveResult; missing: string[] };

const pack = async (...what: Parameters<typeof import("./pack").packCarryFile>) => (await import("./pack")).packCarryFile(...what);
const IO = { read: readStoredBundle, pack, save: saveFile };

/** What a copy was made without, as every screen that makes or opens one says it: "" when it lacks nothing. */
export const lackedWords = (names: string[]) => (names.length ? ` The project itself lacked: ${names.join(", ")}.` : "");

/**
 * Makes the copy from the project as stored: save first. With `record`, a copy that was saved or handed over is
 * noted at the revision that was packed, not at whatever the project has reached since.
 */
export const saveCompleteCopy = (what: Wanted, io: typeof IO = IO): Promise<Made> => working(() => makeCopy(what, io));

async function makeCopy({ id, title, record }: Wanted, io: typeof IO): Promise<Made> {
  const bundle = await io.read(id);
  const { revision } = bundle.project;
  const data = await io.pack(bundle, { basedOn: readSync(id)?.receivedFp });
  const result = await io.save({
    name: title + CARRY_EXTENSION,
    data,
    type: "application/zip",
    filters: [{ name: "Complete project", extensions: [CARRY_EXTENSION.slice(1)] }],
  });
  if (record && (result.outcome === "saved" || result.outcome === "handed")) {
    writeSync(id, { ...readSync(id), originId: projectOrigin(bundle.project), revision });
    writeLastCopy(id, { at: new Date().toISOString(), revision, outcome: result.outcome });
  }
  return { result, missing: bundle.missing.map((m) => m.name) };
}
