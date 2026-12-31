import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { HistoryAside } from "../history/HistoryPanel";
import { animatesNow } from "../inputMode";
import { play } from "../motion";
import { DocumentSetupPanel } from "../setup/DocumentSetupPanel";
import { ResearchAside } from "./ResearchAside";
import { FragmentAside } from "./FragmentAside";
import { AsideResizer } from "./asideResizer";
import { isAside, type Destination } from "./destinations";
import type { Panel } from "./panelRequest";
import { AsideFrame, useAsidePresence } from "./useAsidePresence";
import { closeDocumentSetup, type DocumentSetupState } from "./useDocumentSetup";
import type { Mutate } from "./useProjectMutation";

type Props = Omit<ComponentProps<typeof FragmentAside>, "onClose" | "open" | "instant" | "mutate"> &
  Omit<ComponentProps<typeof ResearchAside>, "onClose" | "open" | "instant" | "mutate"> & {
    mutate: Mutate;
    setup: DocumentSetupState;
    palette: boolean;
    destination: Destination;
    showCard: boolean;
    closePanel: (panel: Panel) => void;
    onWidth: (width: number) => void;
    holdWidth: () => () => void;
    /** False while the panel steps aside for three panes: it stays as it is, out of sight. */
    standing: boolean;
    historyProps: ComponentProps<typeof HistoryAside>;
  };

/** What the side panel's slot draws. Document setup takes it without changing what was asked for there. */
export function slotOccupant(shown: Destination, setupOpen: boolean, showCard: boolean): "setup" | Destination | null {
  if (setupOpen) return "setup";
  return shown === "fragments" || (shown === "research" && !showCard) ? shown : null;
}

/** `swap`: this change hands the slot from one panel to another and setup is one of the two. */
type Drawn = Props & { swap: boolean };

/** Document setup in the slot: it moves as the other panels do, and takes the slot's width. */
function SetupAside({ setup, project, mutate, asideWidth, open, instant }: Props & { open: boolean; instant: boolean }) {
  const shell = useRef<HTMLDivElement>(null);
  const { mounted, closing } = useAsidePresence(open, shell, "aside", { instant });
  if (!mounted) return null;
  return (
    <div
      ref={shell}
      inert={closing}
      aria-hidden={closing || undefined}
      className={closing ? "out-of-flow" : undefined}
      // One cell, so the panel fills the width given here and, while it leaves, the box it had.
      style={{ display: "grid", gridTemplate: "minmax(0, 1fr) / minmax(0, 1fr)", flex: "none", width: closing ? undefined : asideWidth }}
    >
      <AsideFrame shell={shell} closing={closing}>
        <DocumentSetupPanel project={project} mutate={mutate} section={setup.section} field={setup.field} ask={setup.ask} onClose={() => closeDocumentSetup()} />
      </AsideFrame>
    </div>
  );
}

/** One entry per thing drawn beside the text, in the order it is drawn. */
const asides: { id: string; when(props: Drawn): boolean; render(props: Drawn, open: boolean): ReactNode }[] = [
  {
    id: "resizer",
    when: (p) => p.setup.open || (p.standing && slotOccupant(p.destination, false, p.showCard) !== null),
    render: (p, open) => open && <AsideResizer width={p.asideWidth} onWidth={p.onWidth} holdWidth={p.holdWidth} />,
  },
  {
    id: "setup",
    when: (p) => p.setup.open,
    // Research (also as the floating card) or Fragments behind it, or asked for while setup is still leaving, cuts the
    // leave short, as between the other two.
    render: (p, open) => <SetupAside {...p} open={open} instant={p.palette || p.swap || (!open && isAside(p.destination))} />,
  },
  {
    id: "fragments",
    when: (p) => p.destination === "fragments",
    render: (p, open) => <FragmentAside {...p} open={open} instant={p.palette || !p.standing || p.swap || (!open && isAside(p.destination))} onClose={() => p.closePanel("fragments")} />,
  },
  {
    id: "research",
    when: (p) => p.destination === "research" && !p.showCard,
    render: (p, open) => <ResearchAside {...p} open={open} instant={p.palette || !p.standing || p.swap || (!open && isAside(p.destination))} onClose={() => p.closePanel("research")} />,
  },
  {
    id: "history",
    when: () => true, // draws nothing by itself while no versions are listed
    render: (p, open) => open && <HistoryAside {...p.historyProps} />,
  },
];

export function AsideHost(props: Props) {
  // The asked panel is kept as it is, out of sight, while setup has its place or it steps aside for three panes.
  const standing = props.standing && !props.setup.open;
  const drawn = props.setup.open || standing ? slotOccupant(props.destination, props.setup.open, props.showCard) : null;
  const before = useRef(drawn);
  const swap = !!drawn && !!before.current && drawn !== before.current && (drawn === "setup" || before.current === "setup");
  const boxes = useRef<Record<string, HTMLDivElement | null>>({});
  useLayoutEffect(() => {
    before.current = drawn;
    // The frame stays where it is; only the contents that arrive fade in, and not after a key.
    if (!swap || props.palette || !animatesNow()) return;
    const body = boxes.current[drawn]?.querySelector("aside")?.lastElementChild;
    if (body) play(body as HTMLElement, [{ opacity: 0 }, { opacity: 1 }], { speed: "fast", easing: "out" });
  }, [drawn]);
  const shownProps = { ...props, standing, swap };
  // Over a narrow page a panel and History share one edge (shell-touch.css): the one opened last is on top.
  const history = !!props.historyProps.versions;
  const [last, setLast] = useState({ drawn, history, panel: false });
  if (last.drawn !== drawn || last.history !== history)
    setLast({ drawn, history, panel: history && last.history && (drawn !== last.drawn ? !!drawn : last.panel) });
  return (
    <>
      {asides.map(({ id, when, render }) => (
        // No box of its own: it only takes a panel that steps aside out of sight, with all that is in it kept.
        <div key={id} ref={(box) => { boxes.current[id] = box; }} data-top={(last.panel && id !== "history") || undefined} style={{ display: standing || (id !== "fragments" && id !== "research") ? "contents" : "none" }}>
          {render(shownProps, when(shownProps))}
        </div>
      ))}
    </>
  );
}
