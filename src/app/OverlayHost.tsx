import { Fragment } from "react";
import { useAppContext } from "../actions/context";
import { allOverlays } from "./overlays";

import.meta.glob("./overlays/*.tsx", { eager: true });

/** Renders every defined overlay once. */
export function OverlayHost() {
  const ctx = useAppContext();
  return <>{allOverlays().map((o) => <Fragment key={o.id}>{o.render(ctx)}</Fragment>)}</>;
}
