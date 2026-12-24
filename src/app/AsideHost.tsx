import type { ComponentProps, ReactNode } from "react";
import { ResearchAside } from "./ResearchAside";
import { FragmentAside } from "./FragmentAside";
import { HistoryAside } from "../history/HistoryPanel";
import { AsideResizer } from "./asideResizer";
import { isAside, type Destination } from "./destinations";
import type { Panel } from "./panelRequest";

type Props = Omit<ComponentProps<typeof FragmentAside>, "onClose" | "open" | "instant"> &
  Omit<ComponentProps<typeof ResearchAside>, "onClose" | "open" | "instant"> & {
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

/** One entry per thing drawn beside the text, in the order it is drawn. */
const asides: { id: string; when(props: Props): boolean; render(props: Props, open: boolean): ReactNode }[] = [
  {
    id: "resizer",
    when: (p) => p.standing && isAside(p.destination) && !(p.destination === "research" && p.showCard),
    render: (p, open) => open && <AsideResizer width={p.asideWidth} onWidth={p.onWidth} holdWidth={p.holdWidth} />,
  },
  {
    id: "fragments",
    when: (p) => p.destination === "fragments",
    render: (p, open) => <FragmentAside {...p} open={open} instant={p.palette || !p.standing || (!open && isAside(p.destination))} onClose={() => p.closePanel("fragments")} />,
  },
  {
    id: "research",
    when: (p) => p.destination === "research" && !p.showCard,
    render: (p, open) => <ResearchAside {...p} open={open} instant={p.palette || !p.standing || (!open && isAside(p.destination))} onClose={() => p.closePanel("research")} />,
  },
  {
    id: "history",
    when: () => true, // draws nothing by itself while no versions are listed
    render: (p, open) => open && <HistoryAside {...p.historyProps} />,
  },
];

export function AsideHost(props: Props) {
  return (
    <>
      {asides.map(({ id, when, render }) => (
        // No box of its own: it only takes a panel that steps aside out of sight, with all that is in it kept.
        <div key={id} style={{ display: props.standing || id === "history" ? "contents" : "none" }}>{render(props, when(props))}</div>
      ))}
    </>
  );
}
