import { defineAction } from "../core";
import { collectAndResolveAssets } from "../../export/exportActions";
import { safeFilename, type ExportProject } from "../../export/document";
import { exportPdf } from "../../export/pdf";
import { openInPreview } from "../../native/shell";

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
    const blob = await exportPdf(ctx.project as ExportProject, undefined, assets);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await openInPreview(bytes, `${safeFilename(ctx.project.title)}.pdf`);
  },
});
