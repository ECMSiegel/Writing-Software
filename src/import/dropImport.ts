import { invoke } from "@tauri-apps/api/core";

/** Native read allowlist; mirrors DROPPED_EXTENSIONS in src-tauri/src/dropped.rs. */
export const DROP_EXTENSIONS = [".txt", ".md", ".markdown", ".docx", ".html", ".htm", ".zip", ".ris", ".enw", ".xml"];
/** The Projects page imports writing documents; research formats use the research panel. */
export const WRITING_DROP_EXTENSIONS = DROP_EXTENSIONS.filter(
  (extension) => ![".ris", ".enw", ".xml"].includes(extension),
);

/** Why a drop cannot be imported, or null when it is exactly one importable file. */
export function dropProblem(names: string[]): string | null {
  if (names.length !== 1) return "Drop one file at a time.";
  const name = names[0].toLowerCase();
  if (WRITING_DROP_EXTENSIONS.some((ext) => name.endsWith(ext))) return null;
  if (name.endsWith(".json")) {
    return "A project.json file is recovered, not imported: use Recover from a project.json file in the Start new project panel.";
  }
  return "Writing Software can import .txt, .md, .docx, .html or .zip files.";
}

export const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** Mac app: reads a path from the window's latest drop through the Rust side. */
export async function readDroppedPath(path: string): Promise<File> {
  const bytes = await invoke<ArrayBuffer | Uint8Array<ArrayBuffer>>("read_dropped_file", { path });
  return new File([bytes], baseName(path));
}

/** Mac app: like readDroppedPath, but only for a dropped PDF (at most 25 MB) headed for a source's PDF slot. */
export async function readDroppedPdf(path: string): Promise<File> {
  const bytes = await invoke<ArrayBuffer | Uint8Array<ArrayBuffer>>("read_dropped_pdf", { path });
  return new File([bytes], baseName(path), { type: "application/pdf" });
}
