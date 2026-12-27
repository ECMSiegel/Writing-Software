import { defineAction } from "../core";
import { collectAndResolveAssets } from "../../export/exportActions";
import { safeFilename, type ExportProject } from "../../export/document";
import { blobBytes } from "../../export/blobBytes";
import { exportPdfChosen } from "../../export/pdfEngine";
import { openInPreview, printPdf } from "../../native/shell";

/** A name the Mac's print and open commands take (`preview_name`, shell.rs): at most 120 bytes, no leading full stop,
 *  no control characters. A title may be longer or stranger than that. */
function pdfName(title: string): string {
  const chars = Array.from(safeFilename(title.replace(/\p{Cc}/gu, " ")).replace(/^[.\s]+/, ""));
  while (new TextEncoder().encode(chars.join("")).length > 116) chars.pop();
  return `${chars.join("").trim() || "Document"}.pdf`;
}

/** Web only: a held key or a second press would make the PDF again and change it under the open print preview. */
let making = false;

defineAction({
  id: "file.print",
  label: "Print...",
  group: "File",
  where: "app",
  order: 70,
  // The web version has no menu bar, and the browser's own print would print the app's window.
  ...(import.meta.env.VITE_FOLIO_HOME === "web" && { defaultChord: { key: "p", meta: true }, yieldsToSaved: true as const }),
  enabled: (ctx) => !!ctx.project && !making,
  run: async (ctx) => {
    if (!ctx.project) return;
    let bytes: Uint8Array;
    let name: string;
    making = import.meta.env.VITE_FOLIO_HOME === "web";
    try {
      const assets = await collectAndResolveAssets(ctx.project);
      const blob = await exportPdfChosen(ctx.project as ExportProject, undefined, assets);
      bytes = await blobBytes(blob);
      name = pdfName(ctx.project.title);
    } catch (e) {
      // The PDF could not be made: say why, the same notice Export shows.
      ctx.notify(e instanceof Error ? e.message : String(e));
      return;
    } finally {
      making = false;
    }
    try {
      // "cancelled" means the person closed the Print panel: nothing more to do.
      await printPdf(bytes, name);
    } catch {
      // The print command could not run: open it in Preview; and if that fails too, say why.
      try {
        await openInPreview(bytes, name);
      } catch (e) {
        ctx.notify(e instanceof Error ? e.message : String(e));
      }
    }
  },
});
