import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { isAside, type Destination } from "./destinations";

export type Panel = "research" | "fragments";
/** `request` is the panel the writer asked for: only its own close, or asking for the other one, ends it. */
export type PanelState = { destination: Destination; request: Panel | null };
export type PanelEvent =
  | { type: "go"; to: SetStateAction<Destination> }
  | { type: "close"; panel: Panel }
  | { type: "reset"; to: Destination; panel?: Panel | null };

/** The one place a panel is opened, closed or replaced. */
export function panelReducer(state: PanelState, event: PanelEvent): PanelState {
  let { destination, request } = state;
  if (event.type === "close") {
    if (event.panel !== request) return state;
    request = null;
    if (isAside(destination)) destination = "manuscript";
  } else {
    destination = typeof event.to === "function" ? event.to(destination) : event.to;
    if (event.type === "reset") request = event.panel ?? null;
    if (isAside(destination)) request = destination as Panel;
  }
  return destination === state.destination && request === state.request ? state : { destination, request };
}

/** The pages that take the whole main pane: a panel waits while one is open. */
const PAGES = ["contents", "bibliography", "comments", "read"];

/** What is on screen: a page, else the panel asked for beside the text. */
export function shownDestination({ destination, request }: PanelState): Destination {
  return PAGES.includes(destination) ? destination : (request ?? destination);
}

export function usePanels(): PanelState & {
  shown: Destination;
  setDestination: Dispatch<SetStateAction<Destination>>;
  closePanel(panel: Panel): void;
  resetPanels(to: Destination, panel?: Panel | null): void;
} {
  // useState, not useReducer: asking for what is already there draws nothing again.
  const [state, setState] = useState<PanelState>({ destination: "manuscript", request: null });
  const actions = useMemo(() => {
    const send = (event: PanelEvent) => setState((s) => panelReducer(s, event));
    return {
      setDestination: (to: SetStateAction<Destination>) => send({ type: "go", to }),
      closePanel: (panel: Panel) => send({ type: "close", panel }),
      resetPanels: (to: Destination, panel?: Panel | null) => send({ type: "reset", to, panel }),
    };
  }, []);
  return { ...state, shown: shownDestination(state), ...actions };
}

/** The panel asked for is out of the way because three panes need its room. Kept by project: another project, or the
 * Projects page, has its own panes and must not bring this one's panel back, nor hide its own for these. */
export function useStepAside(project = ""): { stoodAside: boolean; stepAside(): void; bringBack(): void } {
  const [aside, setAside] = useState<Record<string, boolean>>({});
  const actions = useMemo(() => {
    const set = (on: boolean) => setAside((all) => (!!all[project] === on ? all : { ...all, [project]: on }));
    return { stepAside: () => set(true), bringBack: () => set(false) };
  }, [project]);
  return { stoodAside: !!aside[project], ...actions };
}
