// How the manuscript is shown while writing. None of it changes an export.
import { useRulerSwitches } from "../../editor/useRulerPrefs";
import { applyLayoutChange } from "../../page/applyLayout";
import { scrollThroughSections } from "../../settings/defs/scrollThroughSections";
import { allSettings, useSetting } from "../../settings/store";
import { withCurrent } from "../../toolbar/core";
import { layoutOf } from "../rows";
import { CheckRow, DropdownRow, type SectionProps } from "./fields";

const lineOptions = [
  { value: "today", label: "Page width" },
  ...[50, 60, 70, 80, 90, 100, 110].map((n) => ({ value: String(n), label: `${n} characters` })),
];

export function WritingViewSection({ project, write }: SectionProps) {
  const layout = layoutOf(project);
  const paged = layout.mode === "pages";
  const [scroll, setScroll] = useSetting(scrollThroughSections);
  const rulers = useRulerSwitches();
  // Only a length from 50 to 110 is drawn; anything else is the page width.
  const length = layout.lineLength;
  const line = length !== undefined && length >= 50 && length <= 110 ? String(Math.round(length)) : "today";
  return (
    <div className="stack gap-1">
      <CheckRow
        field="pageView"
        label="Page view"
        checked={paged}
        set={(on) => write.view("Page view", (p) => applyLayoutChange(p, { ...layoutOf(p), mode: on ? "pages" : "continuous" }))}
      />
      {allSettings().some((def) => def.id === scrollThroughSections.id) && (
        <CheckRow field="scrollThroughSections" label="Scroll through sections" checked={scroll} set={setScroll} />
      )}
      <CheckRow field="rulerTop" label="Top ruler" checked={rulers.top} set={(on) => rulers.set("top", on)} />
      <CheckRow field="rulerSide" label="Side ruler" checked={rulers.side} set={(on) => rulers.set("side", on)} />
      {!paged && (
        <DropdownRow
          field="lineLength"
          label="Line length"
          value={line}
          options={withCurrent(lineOptions, line, `${line} characters`)}
          set={(value) =>
            write.step("Line length", (p) =>
              applyLayoutChange(p, { ...layoutOf(p), lineLength: value === "today" ? undefined : Number(value) }))}
        />
      )}
    </div>
  );
}
