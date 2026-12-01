// Dialogs, popovers and panels a feature adds. Each file in ./overlays calls defineOverlay;
// App.tsx renders them all once. Nothing else is added to App.tsx for them.
import type { ReactNode } from "react";
import type { AppContext } from "../actions/context";

export type OverlayDef = { id: string; render: (ctx: AppContext) => ReactNode };

const overlays = new Map<string, OverlayDef>();

export function defineOverlay(def: OverlayDef): OverlayDef {
  if (overlays.has(def.id)) throw new Error(`Overlay "${def.id}" is defined twice`);
  overlays.set(def.id, def);
  return def;
}

export function allOverlays(): OverlayDef[] {
  return [...overlays.values()];
}
