import { useOptionalAppContext } from "../../actions/context";
import { useResearchPanel } from "./useResearchPanel";

/** The PDFs section of the Sources tab: standalone PDFs with Open beside and Remove PDF. Empty until there is one. */
export function PdfList() {
  const { data, onChange, onOpenPdf } = useResearchPanel();
  const describeBeside = useOptionalAppContext()?.app.describeBeside;
  if ((data.pdfs ?? []).length === 0) return null;
  const hints = (data.pdfs ?? []).map((pdf) => describeBeside?.({ kind: "pdf", sourceId: pdf.id }));
  return (
    <section className="research-pdfs stack gap-2">
      <h3 className="research-subhead">PDFs</h3>
      <ul className="pdf-list stack gap-2" aria-label="PDFs">
        {(data.pdfs ?? []).map((pdf, i) => (
          <li className="pdf-item stack gap-1" key={pdf.id}>
            <span className="source-pdf-name">{pdf.name}</span>
            <span className="item-actions">
              <button type="button" aria-describedby={hints[i] ? `beside-${pdf.id}` : undefined} onClick={() => onOpenPdf?.(pdf.id)}>Open beside</button>
              <button
                type="button"
                className="is-danger"
                onClick={() => onChange({ ...data, pdfs: (data.pdfs ?? []).filter((p) => p.id !== pdf.id) }, { label: "Remove PDF", discrete: true })}
              >
                Remove PDF
              </button>
            </span>
            {hints[i] && <p className="quiet-note" id={`beside-${pdf.id}`}>{hints[i]}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
