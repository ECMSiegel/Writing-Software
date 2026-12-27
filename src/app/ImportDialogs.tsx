import type { Dispatch, SetStateAction } from "react";
import type { ManuscriptPreview } from "../import/manuscript";
import { ImportBusy, ImportPreview } from "../import/ImportPreview";
import type { ImportDraft } from "../import/importLimits";
import { CslImportPreview, type SourceFieldUpdate } from "../research/CslImportPreview";
import type { CslImportResult } from "../research/cslImport";
import type { ZoteroImportResult } from "../research/zotero";

export type PendingSourceImport = CslImportResult & { projectId: string; zotero?: ZoteroImportResult["zotero"] };

export type ImportDialogsProps = {
  importBusy: { filename: string } | null;
  cancelImport: () => void;
  importPreview: ImportDraft | ManuscriptPreview | null;
  busy: boolean;
  setImportPreview: Dispatch<SetStateAction<ImportDraft | ManuscriptPreview | null>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  run: (action: () => Promise<void>) => Promise<void>;
  confirmImport: (title: string) => Promise<void>;
  cslImportPreview: PendingSourceImport | null;
  setCslImportPreview: Dispatch<SetStateAction<PendingSourceImport | null>>;
  confirmSourceImport: (selectedSources: CslImportResult["sources"], updates: SourceFieldUpdate[]) => Promise<void>;
};

export function ImportDialogs({
  importBusy,
  cancelImport,
  importPreview,
  busy,
  setImportPreview,
  setBusy,
  run,
  confirmImport,
  cslImportPreview,
  setCslImportPreview,
  confirmSourceImport,
}: ImportDialogsProps) {
  return (
    <>
      {importBusy && <ImportBusy filename={importBusy.filename} onCancel={cancelImport} />}
      {importPreview && <ImportPreview preview={importPreview} busy={busy} onCancel={() => setImportPreview(null)} onImport={(title) => {
        setBusy(true);
        void run(() => confirmImport(title)).finally(() => setBusy(false));
      }} />}
      {cslImportPreview && <CslImportPreview
        result={cslImportPreview}
        onCancel={() => setCslImportPreview(null)}
        busy={busy}
        onAdd={(selectedSources, updates) => {
          setBusy(true);
          void run(() => confirmSourceImport(selectedSources, updates)).finally(() => setBusy(false));
        }}
      />}
    </>
  );
}
