import { apaInput } from "../research/apa/input";
import { requestApa } from "../research/apa/runner";
import { citationStyleOf } from "../research/citationStyle";
import { defaultDocumentSettings } from "../research/types";
import type { ExportProject } from "./document";

/**
 * Gives an APA project its formatted citations before an export reads it.
 * A Chicago project comes back as the very same object and never touches the APA engine.
 */
export async function withApaFormatting(project: ExportProject): Promise<ExportProject> {
  if (citationStyleOf(project.research) !== "apa") return project;
  const settings = { ...defaultDocumentSettings, ...project.documentSettings };
  const apa = await requestApa(apaInput(project, settings));
  if (apa.failed) throw new Error(`The APA citations could not be formatted: ${apa.failed}`);
  return { ...project, apa };
}
