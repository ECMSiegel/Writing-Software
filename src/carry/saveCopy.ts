/** The one way any button makes a complete copy of a project (CONTRACTS K5). */
import { projectOrigin } from "../model";
import { saveFile, type SaveResult } from "../native/saveFile";
import { readStoredBundle } from "./bundle";
import { writeLastCopy } from "./lastCopy";
import { CARRY_EXTENSION } from "./manifest";
import { packCarryFile } from "./pack";
import { readSync, writeSync } from "./sync";

const IO = { read: readStoredBundle, pack: packCarryFile, save: saveFile };

/**
 * Makes the copy from the project as stored: save first. With `record`, a copy that was saved or handed over is
 * noted at the revision that was packed, not at whatever the project has reached since.
 */
export async function saveCompleteCopy(
  { id, title, record }: { id: string; title: string; record: boolean },
  io: typeof IO = IO,
): Promise<{ result: SaveResult; missing: string[] }> {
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
    writeSync(id, { originId: projectOrigin(bundle.project), revision, receivedFp: readSync(id)?.receivedFp });
    writeLastCopy(id, { at: new Date().toISOString(), revision, outcome: result.outcome });
  }
  return { result, missing: bundle.missing.map((m) => m.name) };
}
