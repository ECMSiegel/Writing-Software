// Tables as page units (card RP-2: a stub; RP-9 to RP-11 make it work).
import type { UnitCollector } from "./pageUnits";

/** `rows`: one unit per row. `merged` and `header` need `rows`. */
export const tableSwitch = { rows: false, merged: false, header: false };

export const collectTable: UnitCollector = () => false;
