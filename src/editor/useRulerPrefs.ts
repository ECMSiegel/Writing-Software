import { useEffect, useReducer } from "react";
import { useSetting } from "../settings/store";
import { rulerSide, rulerTop } from "../settings/defs/page";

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
  // A side value never chosen (including an old stored "true" that set only the top key) follows the top ruler.
  const side = storedSide ?? top;
  const set = (which: "top" | "side", on: boolean) => {
    // Both keys are written, so an old "true" is never read as "side follows top" again.
    setTop(which === "top" ? on : top);
    setSide(which === "side" ? on : side);
  };
  return { top, side, set };
}
