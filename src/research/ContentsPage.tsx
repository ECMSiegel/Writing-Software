import type { CSSProperties, ReactNode } from "react";
import { PagedSheet } from "../components/PagedSheet";
import type { PageLayout } from "../editor/formatting";
import type { LayoutTraits } from "../layoutTraits";
import type { ContentsItem } from "../organization/contents";
import type { DocumentSettings } from "./types";

/** A line after the headings, for a list the files print: "Notes", "Bibliography" or "References". */
export type ContentsTail = { id: "notes" | "bibliography"; text: string };

/** H2: the headings of the text as a page of the document (the Bibliography page's sheet and desk). */
export function ContentsPage({ items, tail, type, layout, pageSettings, templateId, traits, revision, onGo, onGoBibliography }: {
  items: ContentsItem[];
  tail: ContentsTail[];
  /** The project's document typography variables (`projectType`). */
  type: Record<string, string>;
  layout: PageLayout;
  pageSettings: DocumentSettings;
  templateId: string | undefined;
  traits?: LayoutTraits;
  /** Project id and revision. */
  revision: string;
  onGo: (item: ContentsItem) => void;
  onGoBibliography: () => void;
}) {
  // Each line is its own block of the sheet, so a long list breaks across pages.
  const line = (key: string, name: ReactNode) => (
    <div key={key} className="row gap-1 contents-line flush">
      {name}
      <span className="leader" />
      <span className="row-value" />
    </div>
  );
  const link = (text: string, open: () => void) => <button type="button" onClick={open}>{text}</button>;
  return (
    <section className="bibliography-page is-page-view" aria-label="Contents" style={type as CSSProperties}>
      <PagedSheet
        layout={layout}
        settings={pageSettings}
        templateId={templateId}
        traits={traits}
        contentKey={`${revision}|${JSON.stringify([items, tail, type])}`}
        className="bibliography-entries"
      >
        <h1 className={traits?.headingLook === "apa" ? "is-apa" : undefined}>Contents</h1>
        {items.map((item) => {
          const name = link(item.text, () => onGo(item));
          return line(`${item.entryId}:${item.ordinal}`, item.level === 2 ? <div className="indent">{name}</div> : name);
        })}
        {tail.map(({ id, text }) => line(id, id === "bibliography" ? link(text, onGoBibliography) : <span>{text}</span>))}
      </PagedSheet>
    </section>
  );
}
