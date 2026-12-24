import { useResearchPanel } from "./useResearchPanel";

/** The PDFs section of the Sources tab: standalone PDFs with Open beside and Remove PDF. Empty until there is one. */
export function PdfList() {
  const { data, onChange, onOpenPdf } = useResearchPanel();
  if ((data.pdfs ?? []).length === 0) return null;
  return (
    <section className="research-pdfs stack gap-2">
      <h3 className="research-subhead">PDFs</h3>
      <ul className="pdf-list stack gap-2" aria-label="PDFs">
        {(data.pdfs ?? []).map((pdf) => (
          <li className="pdf-item stack gap-1" key={pdf.id}>
            <span className="source-pdf-name">{pdf.name}</span>
            <span className="item-actions">
              <button type="button" onClick={() => onOpenPdf?.(pdf.id)}>Open beside</button>
              <button
                type="button"
                className="is-danger"
                onClick={() => onChange({ ...data, pdfs: (data.pdfs ?? []).filter((p) => p.id !== pdf.id) }, { label: "Remove PDF", discrete: true })}
              >
                Remove PDF
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
