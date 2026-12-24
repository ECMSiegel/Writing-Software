import { useEffect, useReducer } from "react";
import { useSetting } from "../settings/store";
import { rulerSide, rulerTop } from "../settings/defs/page";

export type RulerSwitches = { top: boolean; side: boolean };

/**
 * The two ruler switches with the side ruler resolved: a side value of null (never chosen, or an
 * old stored "true" that only set the top key) follows the top ruler.
 * Pure: returns new switches, changing only the one asked for.
 */
export function rulerAfter(prefs: RulerSwitches, which: "top" | "side", on: boolean): RulerSwitches {
  return { ...prefs, [which]: on };
}

/** The two ruler switches, read from the settings store and written back as a pair. */
export function useRulerSwitches() {
  const [storedTop, setTop] = useSetting(rulerTop);
  const [storedSide, setSide] = useSetting(rulerSide);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    // Another window's write shows here too: the store only hears this window's writes.
    const onStorage = () => redraw();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const top = storedTop;
  const side = storedSide ?? top;
  const set = (which: "top" | "side", on: boolean) => {
    const next = rulerAfter({ top, side }, which, on);
    // Both keys are written, so an old "true" is never read as "side follows top" again.
    setTop(next.top);
    setSide(next.side);
  };
  return { top, side, set };
}

export function useRulerPrefs() {
  const { top, side, set } = useRulerSwitches();
  const toggleRuler = (which: "top" | "side") => set(which, !(which === "top" ? top : side));
  return { rulerShown: top, sideRulerShown: side, toggleRuler };
}
