import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from "react";
import type { Project } from "../model";
import { FLOAT_GAP } from "../components/floating";
import { footnoteLocations } from "../derived/footnoteLocations";
import { CitationCard } from "../research/CitationCard";
import type { CitationContext } from "../research/noteForms";

export function CitationCardFloat({
  cardBox,
  cardEpoch,
  project,
  currentRef,
  mutate,
  onInsertFootnote,
  cardFootnote,
  citationContext,
  width,
  animateIn,
  setFocusSource,
  setFocusFootnote,
  setResearchTab,
  setResearchEpoch,
  setFullResearch,
  onClose,
}: {
  cardBox: RefObject<HTMLDivElement | null>;
  cardEpoch: number;
  project: Project;
  currentRef: MutableRefObject<Project | null>;
  mutate: (change: (p: Project) => Project) => void;
  onInsertFootnote: ((footnoteId: string) => void) | undefined;
  cardFootnote: string | undefined;
  citationContext: CitationContext;
  width: number;
  animateIn: boolean;
  setFocusSource: Dispatch<SetStateAction<string | undefined>>;
  setFocusFootnote: Dispatch<SetStateAction<string | undefined>>;
  setResearchTab: Dispatch<SetStateAction<"sources" | "notes" | "footnotes">>;
  setResearchEpoch: Dispatch<SetStateAction<number>>;
  setFullResearch: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
}) {
  return (
    // z-index 39: above the document, below the format bar, its
    // menus and every Popover (all 40), so no menu opens under it.
    <div
      ref={cardBox}
      className="citation-card-float"
      style={{ position: "absolute", right: FLOAT_GAP, zIndex: "var(--layer-card)" }}
    >
      <CitationCard
        key={cardEpoch}
        data={project.research ?? { sources: [], notes: [], footnotes: [] }}
        onChange={(research) => { if (currentRef.current?.id !== project.id) return; mutate((p) => ({ ...p, research })); }}
        onInsertFootnote={onInsertFootnote}
        footnoteId={cardFootnote}
        citationContext={citationContext}
        width={width}
        animateIn={animateIn}
        placeOf={(id) => footnoteLocations(project).get(id)?.title}
        onOpenFullPanel={(target) => {
          setFocusSource(target.sourceId);
          setFocusFootnote(target.footnoteId);
          setResearchTab("sources");
          setResearchEpoch((n) => n + 1);
          setFullResearch(true);
        }}
        onClose={onClose}
      />
    </div>
  );
}
