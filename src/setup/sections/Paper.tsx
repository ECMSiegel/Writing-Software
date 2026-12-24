// Paper and margins. Each write is the one the Page setup popover made.
import { paperGeometry, type PageLayout, type PaperId } from "../../editor/formatting";
import { applyLayoutChange } from "../../page/applyLayout";
import {
  equalMargins,
  exportMarginsFromScreen,
  formatMargin,
  marginFromUnit,
  marginsLinked,
  marginUnitOf,
  MARGIN_MAX_INCHES,
  MARGIN_MIN_INCHES,
  PAGE_MARGIN_SIDES,
  updateScreenMargins,
} from "../../page/margins";
import { PAPERS } from "../../page/paper";
import { withCurrent } from "../../toolbar/core";
import { layoutOf, marginPresets } from "../rows";
import { CheckRow, DropdownRow, NumberRow, type SectionProps } from "./fields";

const allSides = (px: number) => ({ top: px, right: px, bottom: px, left: px });
const sideNames = { top: "Top", right: "Right", bottom: "Bottom", left: "Left" };
const sideFields = { top: "marginTop", right: "marginRight", bottom: "marginBottom", left: "marginLeft" };

export function PaperSection({ project, write }: SectionProps) {
  const layout = layoutOf(project);
  const margins = paperGeometry(layout).margins;
  const unit = marginUnitOf(layout.paper);
  const linked = marginsLinked(layout) && equalMargins(margins);
  const same = equalMargins(margins) ? String(margins.top) : "custom";
  // The number box counts in the unit on show.
  const limit = (inches: number) => (unit === "cm" ? inches * 2.54 : inches);

  // A change starts from the layout the project has when it is made, and new margins move the export's with them.
  const setLayout = (row: string, patch: (now: PageLayout) => Partial<PageLayout>) =>
    write.step(row, (p) => {
      const now = layoutOf(p);
      const change = patch(now);
      return applyLayoutChange(p, { ...now, ...change }, change.margins && exportMarginsFromScreen(change.margins));
    });

  return (
    <div className="stack gap-1">
      <DropdownRow
        field="paper"
        label="Paper"
        value={layout.paper}
        options={Object.entries(PAPERS).map(([value, paper]) => ({ value, label: paper.label }))}
        set={(paper) => setLayout("Paper", () => ({ paper: paper as PaperId }))}
      />
      <DropdownRow
        field="margins"
        label="Margins"
        value={same}
        options={withCurrent(marginPresets(unit), same, same === "custom" ? "Custom" : formatMargin(margins.top, unit))}
        set={(value) => {
          const px = Number(value);
          if (px) setLayout("Margins", () => ({ margins: allSides(px), marginsLinked: true }));
        }}
      />
      <CheckRow
        field="marginsLinked"
        label="Same on all sides"
        checked={linked}
        set={(on) =>
          setLayout("Same on all sides", (now) =>
            on ? { margins: allSides(paperGeometry(now).margins.top), marginsLinked: true } : { marginsLinked: false })}
      />
      {!linked && PAGE_MARGIN_SIDES.map((side) => (
        <NumberRow
          key={side}
          field={sideFields[side]}
          label={sideNames[side]}
          name={`${sideNames[side]} margin`}
          unit={unit}
          value={Number(formatMargin(margins[side], unit).split(" ")[0])}
          min={limit(MARGIN_MIN_INCHES)}
          max={limit(MARGIN_MAX_INCHES)}
          step={0.01}
          set={(value) =>
            setLayout(sideNames[side], (now) => ({ margins: updateScreenMargins(paperGeometry(now).margins, side, marginFromUnit(value, unit), false), marginsLinked: false }))}
        />
      ))}
    </div>
  );
}
