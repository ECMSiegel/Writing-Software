import { Fragment, type ComponentProps, type ReactNode } from "react";
import { ResearchAside } from "./ResearchAside";
import { FragmentAside } from "./FragmentAside";
import { HistoryAside } from "../history/HistoryPanel";
import { AsideResizer } from "./asideResizer";
import { isAside, type Destination } from "./destinations";
import type { Panel } from "./panelRequest";

type Props = Omit<ComponentProps<typeof FragmentAside>, "onClose"> &
  Omit<ComponentProps<typeof ResearchAside>, "onClose"> & {
    destination: Destination;
    showCard: boolean;
    closePanel: (panel: Panel) => void;
    onWidth: (width: number) => void;
    historyProps: ComponentProps<typeof HistoryAside>;
  };

/** One entry per thing drawn beside the text, in the order it is drawn. */
const asides: { id: string; when(props: Props): boolean; render(props: Props): ReactNode }[] = [
  {
    id: "resizer",
    when: (p) => isAside(p.destination) && !(p.destination === "research" && p.showCard),
    render: (p) => <AsideResizer width={p.asideWidth} onWidth={p.onWidth} />,
  },
  {
    id: "fragments",
    when: (p) => p.destination === "fragments",
    render: (p) => <FragmentAside {...p} onClose={() => p.closePanel("fragments")} />,
  },
  {
    id: "research",
    when: (p) => p.destination === "research" && !p.showCard,
    render: (p) => <ResearchAside {...p} onClose={() => p.closePanel("research")} />,
  },
  {
    id: "history",
    when: () => true, // draws nothing by itself while no versions are listed
    render: (p) => <HistoryAside {...p.historyProps} />,
  },
];

export function AsideHost(props: Props) {
  return (
    <>
      {asides.map(({ id, when, render }) => (
        <Fragment key={id}>{when(props) && render(props)}</Fragment>
      ))}
    </>
  );
}
