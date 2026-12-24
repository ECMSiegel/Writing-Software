import { defineAction } from "../core";
import { collectAndResolveAssets } from "../../export/exportActions";
import { safeFilename, type ExportProject } from "../../export/document";
import { exportPdfChosen } from "../../export/pdfEngine";
import { openInPreview, printPdf } from "../../native/shell";

/** Web only: a held key or a second press would make the PDF again and change it under the open print preview. */
let making = false;

defineAction({
  id: "file.print",
  label: "Print...",
  group: "File",
  where: "app",
  order: 70,
  // The web version has no menu bar, and the browser's own print would print the app's window.
  ...(import.meta.env.VITE_FOLIO_HOME === "web" && { defaultChord: { key: "p", meta: true } }),
  enabled: (ctx) => !!ctx.project && !making,
  run: async (ctx) => {
    if (!ctx.project) return;
    let bytes: Uint8Array;
    let name: string;
    making = import.meta.env.VITE_FOLIO_HOME === "web";
    try {
      const assets = await collectAndResolveAssets(ctx.project);
      const blob = await exportPdfChosen(ctx.project as ExportProject, undefined, assets);
      bytes = new Uint8Array(await blob.arrayBuffer());
      name = `${safeFilename(ctx.project.title)}.pdf`;
    } catch (e) {
      // The PDF could not be made (FX-c): say why, the same notice Export shows.
      ctx.notify(e instanceof Error ? e.message : String(e));
      return;
    } finally {
      making = false;
    }
    try {
      // "cancelled" means the person closed the Print panel: nothing more to do.
      await printPdf(bytes, name);
    } catch {
      // The print command could not run: the old behaviour, open it in Preview.
      await openInPreview(bytes, name);
    }
  },
});
