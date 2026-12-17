import { defineAction, type ActionDef } from "../core";
import { MENU_REFRESH } from "../menuModel";
import { allSettings, readSetting, writeSetting, type SettingDef } from "../../settings/store";

// SC-18: View > Scroll through sections (master Decision 4, SCD-9): a check mark, no key of its own (one can be
// assigned in Settings > Shortcuts), and it stays checked while a second writing pane pauses the mode. A build with
// VITE_SC_DISABLED=1 exports the definition but never registers it. It reads the setting through settings/store, never
// app/sectionScroll: that module loads the settings registry, and importing it here made an import loop that stopped
// the toolbar registry from loading (T1078, Decision 9). The id is app/sectionScroll's SCROLL_SETTING_ID.
const SETTING_ID = "writing.scrollThroughSections";
const setting = () => allSettings().find((d) => d.id === SETTING_ID) as SettingDef<boolean> | undefined;
export const scrollThroughSectionsAction: ActionDef = {
  id: "view.scrollThroughSections",
  label: "Scroll through sections",
  group: "View",
  where: "app",
  order: 27,
  enabled: (ctx) => !!ctx.project,
  checked: (ctx) => {
    const def = setting();
    return !!def && !!ctx.project && readSetting(def, ctx.project) === true;
  },
  run: () => {
    const def = setting();
    if (!def) return;
    writeSetting(def, (v) => !v);
    if (typeof document !== "undefined") document.dispatchEvent(new Event(MENU_REFRESH));
  },
};
if (import.meta.env.VITE_SC_DISABLED !== "1") defineAction(scrollThroughSectionsAction);
