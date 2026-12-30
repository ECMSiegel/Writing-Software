import { Dropdown } from "../../components/Dropdown";
import { FoldSection } from "../../components/FoldSection";
import { citationStyleSetting } from "../../settings/defs/citationStyle";
import { noteNumbering, notePlacement } from "../../settings/defs/notes";
import { useSetting, type SettingDef } from "../../settings/store";
import { citationGuidance } from "../citations";
import { CitationRules } from "./CitationRules";
import { useResearchPanel } from "./useResearchPanel";

/** A choice that Settings search shows too: the same options, the same value. */
function ChoiceRow({ def, label = def.label }: { def: SettingDef<any>; label?: string }) {
  const [value, set] = useSetting(def);
  if (def.control.kind !== "choice") return null;
  return (
    <div className="field-row">
      <span>{label}</span>
      <Dropdown label={label} value={String(value)} options={def.control.options} onChange={set} />
    </div>
  );
}

/** The last section of the Sources tab: how this document cites and places its notes, the repeat-citation rules and
 * the chosen style's own guides. */
export function CitationStyle() {
  const { isApa, collapsed, toggleCollapsed } = useResearchPanel();
  const guide = isApa ? citationGuidance.apa : citationGuidance.chicago;
  return (
    <>
      <div className="menu-rule" role="separator" />
      <FoldSection id="citations" title="Citation style" open={!collapsed.citations} onOpenChange={() => toggleCollapsed("citations")}>
        <div className="stack gap-4">
          <div className="stack gap-1 field-list">
            <ChoiceRow def={citationStyleSetting} label="Style" />
            <ChoiceRow def={notePlacement} />
            <ChoiceRow def={noteNumbering} />
          </div>
          <CitationRules />
          <p className="research-help">
            {guide.name} --{" "}
            <a href={guide.citation} target="_blank" rel="noreferrer">
              citation guide
            </a>
            {" "}--{" "}
            <a href={guide.layout} target="_blank" rel="noreferrer">
              Student paper layout
            </a>
          </p>
        </div>
      </FoldSection>
    </>
  );
}
