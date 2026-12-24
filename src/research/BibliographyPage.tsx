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
import type { StoredDocumentSettings } from "./documentSettingsDefaults";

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
  type,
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
  /** The project's document typography variables (`projectType`). */
  type: Record<string, string>;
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
    <div className="bibliography-controls cluster gap-4 row">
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
    </div>
  );
  return (
    <section
      className="bibliography-page is-page-view"
      aria-label={title}
      style={type as CSSProperties}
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
}
