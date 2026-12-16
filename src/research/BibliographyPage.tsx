import type { CSSProperties } from "react";
import { Dropdown } from "../components/Dropdown";
import { PagedSheet } from "../components/PagedSheet";
import type { PageLayout } from "../editor/formatting";
import type { LayoutTraits } from "../layoutTraits";
import type {
  BibliographyItem,
  BibliographyOrder,
  BibliographyScope,
} from "./bibliography";
import type { DocumentSettings } from "./types";
import { documentFontStack } from "../editor/documentFont";
import { useInterfaceFont } from "../fonts/registry";
import { editorSettings, type StoredDocumentSettings } from "./documentSettingsDefaults";

const ORDERS: { value: BibliographyOrder; label: string }[] = [
  { value: "author", label: "Alphabetical by author" },
  { value: "cited", label: "Order first cited" },
  { value: "type", label: "By source type" },
];

/** Read-only bibliography of the project, in the same order as every export. */
export function BibliographyPage({
  items,
  settings,
  onChange,
  paged,
  onPagedChange,
  layout,
  pageSettings,
  templateId,
  traits,
  revision,
  title = "Bibliography",
}: {
  items: BibliographyItem[];
  settings?: StoredDocumentSettings;
  onChange: (patch: {
    bibliographyOrder?: BibliographyOrder;
    bibliographyScope?: BibliographyScope;
  }) => void;
  /** Page view (shared with Read): the heading and entries on real pages. */
  paged: boolean;
  onPagedChange: (paged: boolean) => void;
  layout: PageLayout;
  /** Page header text and numbers drawn on the sheets. */
  pageSettings: DocumentSettings;
  templateId: string | undefined;
  /** Page numbering for the project's layout (the APA look); without it the template decides. */
  traits?: LayoutTraits;
  /** Changes whenever the content can: project id and revision. */
  revision: string;
  /** The heading of the list: "Bibliography", or "References" under APA. */
  title?: string;
}) {
  const interfaceFont = useInterfaceFont();
  const documentFont = documentFontStack(editorSettings(settings).font, interfaceFont, settings?.screenFont);
  const order = settings?.bibliographyOrder ?? "author";
  const scope = settings?.bibliographyScope ?? "cited";
  const entries = items.map((item) =>
    item.heading ? (
      <h2 key={item.id}>{item.text}</h2>
    ) : (
      <p key={item.id}>
        {item.parts.map((part, index) =>
          part.italic ? (
            <em key={index}>{part.text}</em>
          ) : (
            <span key={index}>{part.text}</span>
          ),
        )}
      </p>
    ),
  );
  const hint = <p className="research-hint">Sources cited in footnotes appear here.</p>;
  const controls = (
    <div className={"bibliography-controls cluster gap-4" + (paged ? " row" : "")}>
      <Dropdown
        label={`${title} order`}
        value={order}
        options={ORDERS}
        onChange={(bibliographyOrder) => onChange({ bibliographyOrder })}
      />
      <label className="cluster gap-2">
        <input
          type="checkbox"
          checked={scope === "all"}
          onChange={(event) =>
            onChange({
              bibliographyScope: event.target.checked ? "all" : "cited",
            })
          }
        />
        Include uncited sources
      </label>
      <label className="cluster gap-2">
        <input type="checkbox" checked={paged} onChange={() => onPagedChange(!paged)} />
        Page view
      </label>
    </div>
  );
  if (paged)
    return (
      <section
        className="bibliography-page is-page-view"
        aria-label={title}
        style={traits?.headingLook === "apa" ? ({ "--document-font": documentFont } as CSSProperties) : undefined}
      >
        {controls}
        <PagedSheet
          layout={layout}
          settings={pageSettings}
          templateId={templateId}
          traits={traits}
          contentKey={`${revision}|${order}|${scope}`}
          className="bibliography-entries"
        >
          <h1 className={traits?.headingLook === "apa" ? "is-apa" : undefined}>{title}</h1>
          {items.length ? entries : hint}
        </PagedSheet>
      </section>
    );
  return (
    <section className="bibliography-page" aria-label={title}>
      <h1>{title}</h1>
      {controls}
      {items.length ? <div className="bibliography-entries">{entries}</div> : hint}
    </section>
  );
}
