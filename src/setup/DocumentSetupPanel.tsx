// Document setup: everything that belongs to the whole manuscript, in five folding sections. It has no width of
// its own: the slot that draws it gives it one.
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Mutate } from "../app/useProjectMutation";
import { FoldSection, useFoldMap } from "../components/FoldSection";
import { watchScrollFade } from "../components/scrollFade";
import type { Project } from "../model";
import { writesFor, type SectionProps } from "./sections/fields";
import { HeaderFooterSection } from "./sections/HeaderFooter";
import { PageNumbersSection } from "./sections/PageNumbers";
import { PaperSection } from "./sections/Paper";
import { TextSection } from "./sections/Text";
import { WritingViewSection } from "./sections/WritingView";
import "../components/scroll-fade.css";

export const SETUP_SECTIONS = ["paper", "text", "header-footer", "page-numbers", "writing-view"] as const;
export type SetupSection = (typeof SETUP_SECTIONS)[number];

const SECTIONS: Record<SetupSection, { title: string; Body: (props: SectionProps) => ReactNode }> = {
  paper: { title: "Paper and margins", Body: PaperSection },
  text: { title: "Text", Body: TextSection },
  "header-footer": { title: "Header and footer", Body: HeaderFooterSection },
  "page-numbers": { title: "Page numbers", Body: PageNumbersSection },
  "writing-view": { title: "Writing view", Body: WritingViewSection },
};

/** A row that can go away hands the focus to the row that hid it. */
const FOCUS_BACK: Record<string, string> = {
  marginTop: "marginsLinked",
  marginRight: "marginsLinked",
  marginBottom: "marginsLinked",
  marginLeft: "marginsLinked",
  pageNumberPosition: "pageNumbers",
  scrollThroughSections: "pageView",
  lineLength: "pageView",
  handSet: "hyphenate",
};

const rowOf = (root: HTMLElement | null, field: string) => root?.querySelector<HTMLElement>(`[data-doc-setup-field="${field}"]`);
const controlOf = (row: HTMLElement | null | undefined) => row?.querySelector<HTMLElement>("input, button");

export function DocumentSetupPanel({ project, mutate, section, field, ask = 0, onClose }: {
  project: Project;
  mutate: Mutate;
  snapshot: (name: string) => Promise<void>;
  /** Opened for this visit, whatever was folded. */
  section?: SetupSection;
  /** The row whose control takes the focus, by its `data-doc-setup-field`. */
  field?: string;
  /** Goes up with every request, so the same one asked again is applied again. */
  ask?: number;
  onClose: () => void;
}) {
  const { folded, toggle } = useFoldMap("personal-word.setupFolded");
  // The visit has its own state: a toggle is always written down, and asking for a section must not be.
  const [visit, setVisit] = useState<string | undefined>(section);
  const request = `${ask} ${section}`;
  const [asked, setAsked] = useState(request);
  if (asked !== request) {
    setAsked(request);
    // Asking for a row alone closes nothing: a number box that is hidden while it has the focus writes what is
    // half typed in it.
    setVisit((now) => section ?? now);
  }

  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => (body.current ? watchScrollFade(body.current, "y", true) : undefined), []);

  // The asked row takes the focus once it can: a folded section is opened first, and drawn, before that.
  const wanted = useRef<string | undefined>(undefined);
  useEffect(() => { wanted.current = field; }, [field, section, ask]);
  // A section asked for without a row is brought into view, at once; a row brings itself when it takes the focus.
  useEffect(() => {
    if (section && !field) root.current?.querySelector(`[data-fold="${section}"]`)?.scrollIntoView({ block: "center" });
  }, [section, field, ask]);
  useEffect(() => {
    if (!wanted.current) return;
    const row = rowOf(root.current, wanted.current);
    if (row?.closest("[hidden]")) {
      setVisit(row.closest<HTMLElement>("[data-fold]")!.dataset.fold);
      return;
    }
    controlOf(row)?.focus();
    wanted.current = undefined;
  });

  // A row can leave while its control has the focus (Undo brings "Same on all sides" back).
  const held = useRef<{ control: Element; field: string } | null>(null);
  useLayoutEffect(() => {
    const was = held.current;
    if (!was || was.control.isConnected) return;
    held.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    controlOf(rowOf(root.current, FOCUS_BACK[was.field]))?.focus();
  });
  const onFocus = (event: FocusEvent) => {
    const row = event.target.closest<HTMLElement>("[data-doc-setup-field]");
    held.current = row ? { control: event.target, field: row.dataset.docSetupField! } : null;
  };
  const onBlur = (event: FocusEvent) => {
    // The window losing focus blurs too, and leaves the control the active one.
    if (document.activeElement !== event.target) held.current = null;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // An open dropdown has already taken its own Escape.
    if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onClose();
  };

  const write = writesFor(mutate);
  return (
    <aside ref={root} className="research-aside is-fixed-head" aria-label="Document setup" onKeyDown={onKeyDown} onFocus={onFocus} onBlur={onBlur}>
      <header className="bar">
        <strong className="panel-title">Document setup</strong>
        <button type="button" aria-label="Close Document setup" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <div ref={body} className="panel-body stack gap-2">
        <p className="quiet-note">For the whole manuscript.</p>
        {SETUP_SECTIONS.map((id, index) => {
          const { title, Body } = SECTIONS[id];
          return (
            <Fragment key={id}>
              {index > 0 && <div className="menu-rule" role="separator" />}
              <FoldSection
                id={id}
                title={title}
                open={!folded[id] || visit === id}
                onOpenChange={(open) => {
                  if (visit === id) setVisit(undefined);
                  if (!!folded[id] === open) toggle(id);
                }}
              >
                <Body project={project} write={write} />
              </FoldSection>
            </Fragment>
          );
        })}
      </div>
    </aside>
  );
}
