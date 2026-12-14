import { useEffect, useState } from "react";
import { readSetting, writeSetting } from "../settings/store";
import { rulerSide, rulerTop } from "../settings/defs/page";

/** The two ruler switches. The side ruler key is absent before this existed: an old "true" turns both on. */
function readRulerPrefs(): { top: boolean; side: boolean } {
  try {
    const top = readSetting(rulerTop);
    const side = readSetting(rulerSide);
    return { top, side: side === null ? top : side };
  } catch {
    return { top: false, side: false };
  }
}
const RULER_PREFERENCE_EVENT = "folio-ruler-preference-change";

export function useRulerPrefs() {
  const [rulerPrefs, setRulerPrefs] = useState(readRulerPrefs);
  useEffect(() => {
    const sync = () => {
      setRulerPrefs(readRulerPrefs());
    };
    window.addEventListener("storage", sync);
    window.addEventListener(RULER_PREFERENCE_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(RULER_PREFERENCE_EVENT, sync);
    };
  }, []);
  const toggleRuler = (which: "top" | "side") => {
    const next = { ...rulerPrefs, [which]: !rulerPrefs[which] };
    setRulerPrefs(next);
    try {
      // Both keys are written, so an old "true" is never read as "side follows top" again.
      writeSetting(rulerTop, next.top);
      writeSetting(rulerSide, next.side);
      window.dispatchEvent(new Event(RULER_PREFERENCE_EVENT));
    } catch {
      // The ruler remains available for this writer even when storage is unavailable.
    }
  };
  return { rulerShown: rulerPrefs.top, sideRulerShown: rulerPrefs.side, toggleRuler };
}
