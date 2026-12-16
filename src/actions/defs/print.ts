import { defineAction } from "../core";
import { collectAndResolveAssets } from "../../export/exportActions";
import { safeFilename, type ExportProject } from "../../export/document";
import { exportPdfChosen } from "../../export/pdfEngine";
import { openInPreview, printPdf } from "../../native/shell";

defineAction({
  id: "file.print",
  label: "Print...",
  group: "File",
  where: "app",
  order: 70,
  enabled: (ctx) => !!ctx.project,
  run: async (ctx) => {
    if (!ctx.project) return;
    let bytes: Uint8Array;
    let name: string;
    try {
      const assets = await collectAndResolveAssets(ctx.project);
      const blob = await exportPdfChosen(ctx.project as ExportProject, undefined, assets);
      bytes = new Uint8Array(await blob.arrayBuffer());
      name = `${safeFilename(ctx.project.title)}.pdf`;
    } catch (e) {
      // The PDF could not be made (FX-c): say why, the same notice Export shows.
      ctx.notify(e instanceof Error ? e.message : String(e));
      return;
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
