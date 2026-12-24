import type { MutableRefObject } from "react";
import type { Transaction } from "@tiptap/pm/state";
import type { Project } from "../model";
import { storage } from "../storage";
import { createPendingPdf } from "../assets/pdf";
import type { Source } from "../research/types";
import type { ChangeOptions } from "../undo/stack";

export type PdfUploadsInput = {
  run: (action: () => Promise<void>) => Promise<void>;
  current: MutableRefObject<Project | null>;
  mutate: (
    change: (p: Project) => Project,
    edit: { entryId: string; transaction: Transaction } | undefined,
    undo: ChangeOptions,
  ) => void;
};

export function makePdfUploads({ run, current, mutate }: PdfUploadsInput): {
  attachPdf: (sourceId: string, file: File, fill?: (source: Source) => Source) => Promise<void>;
  uploadPdf: (file: File) => Promise<void>;
} {
  const attachPdf = (sourceId: string, file: File, fill?: (source: Source) => Source) => run(async () => {
    const target = current.current;
    if (!target) return;
    const pdf = await createPendingPdf(new Uint8Array(await file.arrayBuffer()));
    await storage.stagePdf(target.id, pdf);
    if (current.current?.id !== target.id) return;
    mutate((p) => ({
      ...p,
      research: {
        ...(p.research ?? { sources: [], notes: [], footnotes: [] }),
        sources: (p.research?.sources ?? []).map((source) => source.id === sourceId
          ? { ...(fill?.(source) ?? source), pdf: { assetId: pdf.id, name: file.name, byteLength: pdf.meta.byteLength } }
          : source),
      },
    }), undefined, { undo: true, label: "Attach PDF", discrete: true });
  });
  const uploadPdf = (file: File) => run(async () => {
    const target = current.current;
    if (!target) return;
    const pdf = await createPendingPdf(new Uint8Array(await file.arrayBuffer()));
    await storage.stagePdf(target.id, pdf);
    if (current.current?.id !== target.id) return;
    mutate((p) => ({
      ...p,
      research: {
        ...(p.research ?? { sources: [], notes: [], footnotes: [] }),
        pdfs: [...(p.research?.pdfs ?? []), { id: crypto.randomUUID(), name: file.name, assetId: pdf.id, byteLength: pdf.meta.byteLength }],
      },
    }), undefined, { undo: true, label: "Upload PDF", discrete: true });
  });
  return { attachPdf, uploadPdf };
}
