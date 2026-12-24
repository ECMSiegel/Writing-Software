// What the preview window does with its bytes, and the lines it says about them.
import type { saveFile } from "../native/saveFile";

/** Saves the bytes the preview shows. `close`: the window has done its work; `notice` is for the writer after it has
 * closed, `message` is said inside it while it stays. A browser only takes a download, so it never says "saved". */
export async function savePreviewed({ bytes, name, save }: { bytes: Uint8Array; name: string; save: typeof saveFile }):
  Promise<{ close: boolean; notice: string | null; message: string | null }> {
  const result = await save({ name, data: bytes, type: "application/pdf", filters: [{ name: "PDF", extensions: ["pdf"] }] });
  if (result.outcome === "saved") return { close: true, notice: "PDF saved.", message: null };
  if (result.outcome === "handed")
    return { close: true, notice: "The PDF was handed to your browser. Your browser decides where it goes.", message: null };
  const message = result.outcome === "cancelled"
    ? "Saving was canceled. The preview is still here."
    : `The PDF could not be saved: ${result.message}`;
  return { close: false, notice: null, message };
}

/** The one line under the window's header once it is ready: the last thing that happened, else that it is old. */
export function previewMessage({ madeAtRevision, currentRevision, last }: { madeAtRevision: number; currentRevision: number; last: string | null }): string | null {
  if (last) return last;
  return madeAtRevision === currentRevision ? null
    : "You have changed the project since this preview was made. Save PDF saves the pages shown here.";
}
