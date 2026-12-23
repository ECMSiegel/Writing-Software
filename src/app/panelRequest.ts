import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import type { Destination } from "./destinations";

export type Panel = "research" | "fragments";
export type PanelState = { destination: Destination };
export type PanelEvent =
  | { type: "go"; to: SetStateAction<Destination> }
  | { type: "close"; panel: Panel }
  | { type: "reset"; to: Destination };

/** The one place a panel is opened, closed or replaced. */
export function panelReducer(state: PanelState, event: PanelEvent): PanelState {
  const to =
    event.type === "close"
      ? "manuscript"
      : typeof event.to === "function"
        ? event.to(state.destination)
        : event.to;
  return to === state.destination ? state : { destination: to };
}

export function usePanels(): PanelState & {
  setDestination: Dispatch<SetStateAction<Destination>>;
  closePanel(panel: Panel): void;
  resetPanels(to: Destination): void;
} {
  // useState, not useReducer: asking for what is already there draws nothing again.
  const [state, setState] = useState<PanelState>({ destination: "manuscript" });
  const actions = useMemo(() => {
    const send = (event: PanelEvent) => setState((s) => panelReducer(s, event));
    return {
      setDestination: (to: SetStateAction<Destination>) => send({ type: "go", to }),
      closePanel: (panel: Panel) => send({ type: "close", panel }),
      resetPanels: (to: Destination) => send({ type: "reset", to }),
    };
  }, []);
  return { ...state, ...actions };
}
