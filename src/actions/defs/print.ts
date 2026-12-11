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
    const assets = await collectAndResolveAssets(ctx.project);
    const blob = await exportPdfChosen(ctx.project as ExportProject, undefined, assets);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const name = `${safeFilename(ctx.project.title)}.pdf`;
    try {
      // "cancelled" means the person closed the Print panel: nothing more to do.
      await printPdf(bytes, name);
    } catch {
      // The print command could not run: the old behaviour, open it in Preview.
      await openInPreview(bytes, name);
    }
  },
});
