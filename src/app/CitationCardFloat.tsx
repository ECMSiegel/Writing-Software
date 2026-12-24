import { AsideFrame, useAsidePresence, usePanelLifetime } from "./useAsidePresence";
import { useEffect, useRef, type ComponentProps, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from "react";
import type { Project } from "../model";
import { FLOAT_GAP } from "../components/floating";
import { footnoteLocations } from "../derived/footnoteLocations";
import { CitationCard } from "../research/CitationCard";
import type { CitationContext } from "../research/noteForms";
import { forgetTyped } from "../research/useLookup";
import type { ProjectRider } from "../editor/projectRider";
import type { ChangeOptions } from "../undo/stack";

/** `hidden`: Document setup is open. The card keeps what is half typed in it, out of sight. */
export function CitationCardFloat({ open, instant, hidden, ...props }: Omit<ComponentProps<typeof CitationCardFloatBody>, "takeKeyboard"> & { open: boolean; instant: boolean; hidden: boolean }) {
  // Each `cardEpoch` is one request of the writer's. It stands until the writer does something else, a key, a press or
  // another window size: a card drawn before that takes the keyboard, one that only turns up later does not.
  const answered = useRef(props.cardEpoch);
  const takeKeyboard = answered.current !== props.cardEpoch;
  useEffect(() => {
    const over = new AbortController();
    for (const event of ["keydown", "pointerdown", "resize"])
      window.addEventListener(event, () => { answered.current = props.cardEpoch; }, { capture: true, signal: over.signal });
    return () => over.abort();
  }, [props.cardEpoch]);
  const { mounted, closing } = useAsidePresence(open, props.cardBox, "card", { instant });
  if (!mounted) return null;
  return (
    // z-index 39: above the document, below the format bar, its
    // menus and every Popover (all 40), so no menu opens under it.
    <div
      inert={closing} aria-hidden={closing || undefined}
      ref={props.cardBox}
      className="citation-card-float"
      style={{ position: "absolute", right: FLOAT_GAP, zIndex: "var(--layer-card)", display: hidden ? "none" : undefined }}
    >
      <AsideFrame shell={props.cardBox} closing={closing}>
        <CitationCardFloatBody {...props} takeKeyboard={takeKeyboard} />
      </AsideFrame>
    </div>
  );
}

function CitationCardFloatBody({
  cardEpoch,
  project,
  currentRef,
  mutate,
  onInsertFootnote,
  cardFootnote,
  citationContext,
  width,
  setFocusSource,
  setFocusFootnote,
  setResearchTab,
  setResearchEpoch,
  setFullResearch,
  onClose,
  takeKeyboard,
}: {
  takeKeyboard: boolean;
  cardBox: RefObject<HTMLDivElement | null>;
  cardEpoch: number;
  project: Project;
  currentRef: MutableRefObject<Project | null>;
  mutate: (change: (p: Project) => Project, edit: undefined, undo: ChangeOptions) => void;
  onInsertFootnote: ((footnoteId: string, rider: ProjectRider) => boolean) | undefined;
  cardFootnote: string | undefined;
  citationContext: CitationContext;
  width: number;
  setFocusSource: Dispatch<SetStateAction<string | undefined>>;
  setFocusFootnote: Dispatch<SetStateAction<string | undefined>>;
  setResearchTab: Dispatch<SetStateAction<"sources" | "notes" | "footnotes">>;
  setResearchEpoch: Dispatch<SetStateAction<number>>;
  setFullResearch: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
}) {
  const live = usePanelLifetime();
  return (
    <>
      <CitationCard
        key={cardEpoch}
        projectId={project.id}
        data={project.research ?? { sources: [], notes: [], footnotes: [] }}
        onChange={(research, step) => { if (!live() || currentRef.current?.id !== project.id) return; mutate((p) => ({ ...p, research }), undefined, { ...step, undo: true }); }}
        takeKeyboard={takeKeyboard}
        onInsertFootnote={onInsertFootnote}
        footnoteId={cardFootnote}
        citationContext={citationContext}
        width={width}
        animateIn={false}
        placeOf={(id) => footnoteLocations(project).get(id)?.title}
        onOpenFullPanel={(target) => {
          setFocusSource(target.sourceId);
          setFocusFootnote(target.footnoteId);
          setResearchTab("sources");
          setResearchEpoch((n) => n + 1);
          setFullResearch(true);
        }}
        onClose={() => { forgetTyped(); onClose(); }}
      />
    </>
  );
}
