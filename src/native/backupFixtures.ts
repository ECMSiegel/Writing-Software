// What the two restore tests (the Mac's and the browser's) back up.
import { createPendingAsset, createPendingPageCopy } from "../assets/assets";
import { createPendingPdf } from "../assets/pdf";
import { newProject, textOf } from "../model";
import { png } from "../test/browserFakes";

/** A project like the one a backup copies into project.json: an image, a source PDF and a saved page copy, by reference only. */
export async function backupLikeProject() {
  const image = await createPendingAsset(png(10, 10));
  const pdf = await createPendingPdf(new TextEncoder().encode("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF"));
  const copy = await createPendingPageCopy("<main>Saved page</main>");
  const project = newProject("Backed up");
  const content = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Keep this." }] },
      { type: "image", attrs: { assetId: image.id, alt: "Map" } },
    ],
  };
  project.entries[0] = { ...project.entries[0], content, text: textOf(content) };
  project.research!.sources.push(
    { id: "s-pdf", kind: "book", title: "With a PDF", authors: [], pdf: { assetId: pdf.id, name: "a.pdf", byteLength: pdf.bytes.length } },
    {
      id: "s-page", kind: "website", title: "With a page copy", authors: [], url: "https://example.org/",
      snapshot: { assetId: copy.id, fetchedAt: "2026-01-02T03:04:05.000Z" },
    },
  );
  return { project, image, pdf, copy };
}
