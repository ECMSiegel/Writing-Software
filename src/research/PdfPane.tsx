import { useEffect, useMemo, useState } from "react";
import { storage } from "../storage";
import { CaptureQuote } from "./CaptureQuote";
import { PdfViewer } from "./pdf/PdfViewer";
import { highlightsFor } from "./pdf/highlights";
import type { ResearchData, ResearchNote, Source } from "./types";

/** The last fallback: the browser's own PDF frame, used when the PDF reader cannot start or cannot open the file. */
function PdfFrame({ bytes, name, reason }: { bytes: Uint8Array; name: string; reason: "reader" | "file" }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const objectUrl = URL.createObjectURL(new Blob([bytes.slice()], { type: "application/pdf" }));
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [bytes]);
  return (
    <div className="pdf-viewer" data-pdf-worker-mode="none">
      <p className="pdf-pane-loading">
        {reason === "reader"
          ? "Text tools need the PDF reader, which did not start here."
          : "This PDF could not be read, so its text tools are off. The file may be damaged."}
      </p>
      {url ? <iframe className="pdf-pane-frame" title={`PDF: ${name}`} src={url} /> : null}
    </div>
  );
}

/** The pane when the project holds no file for the source. It stands on the desk, as the pages do. */
export function PdfMissing() {
  return <div className="pdf-empty"><p role="alert">This PDF is not stored in this project.</p></div>;
}

export function PdfPane({
  projectId,
  source,
  research,
  onResearchChange,
  onInsertQuote,
}: {
  projectId: string;
  source: Source;
  research?: ResearchData;
  /** `label` names the undo step. */
  onResearchChange?: (update: (research: ResearchData) => ResearchData, label: string) => void;
  onInsertQuote?: (note: ResearchNote) => void;
}) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [missing, setMissing] = useState(false);
  const [unavailable, setUnavailable] = useState<"reader" | "file" | null>(null);
  const [capture, setCapture] = useState<{ text: string; locator: string } | null>(null);
  // The same array while the stored highlights are the same ones, so the viewer's page boxes are not redrawn for nothing.
  const highlights = useMemo(() => highlightsFor(research, source.pdf?.assetId ?? ""), [research?.highlights, source.pdf?.assetId]);

  useEffect(() => {
    let disposed = false;
    setBytes(null);
    setMissing(false);
    setUnavailable(null);
    if (!source.pdf) return;
    void storage.readPdf(projectId, source.pdf.assetId).then((pdf) => {
      if (!disposed) setBytes(pdf.bytes);
    }).catch(() => {
      if (!disposed) setMissing(true);
    });
    return () => {
      disposed = true;
    };
  }, [projectId, source.pdf?.assetId]);

  if (missing || !source.pdf) return <PdfMissing />;
  if (!bytes) return <div className="pdf-empty"><p className="pdf-pane-loading">Loading PDF…</p></div>;
  if (unavailable) return <PdfFrame bytes={bytes} name={source.pdf.name} reason={unavailable} />;
  return (
    <>
    <PdfViewer
      projectId={projectId}
      assetId={source.pdf.assetId}
      name={source.pdf.name}
      holderId={source.id}
      bytes={bytes}
      highlights={highlights}
      onHighlightsChange={(next) => {
        const were = research?.highlights ?? [];
        onResearchChange?.((r) => ({ ...r, highlights: next(r.highlights ?? []) }), next(were).length < were.length ? "Remove highlight" : "Highlight");
      }}
      onUnavailable={setUnavailable}
      onCapture={setCapture}
    />
    {capture ? (
      <CaptureQuote
        sources={research?.sources ?? []}
        initialSourceId={research?.sources.some((s) => s.id === source.id) ? source.id : undefined}
        initialText={capture.text}
        initialLocator={capture.locator}
        onCancel={() => setCapture(null)}
        onSave={(quote, insert) => {
          const note: ResearchNote = { id: crypto.randomUUID(), kind: "quote", text: quote.text, sourceId: quote.sourceId, locator: quote.locator };
          onResearchChange?.((r) => ({ ...r, notes: [...r.notes, note] }), "Add quote");
          if (insert) onInsertQuote?.(note);
          setCapture(null);
        }}
      />
    ) : null}
    </>
  );
}
