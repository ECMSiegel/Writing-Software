import { Dropdown } from "../../components/Dropdown";
import { FoldSection } from "../../components/FoldSection";
import { citationStyleSetting } from "../../settings/defs/citationStyle";
import { noteNumbering, notePlacement } from "../../settings/defs/notes";
import { useSetting, type SettingDef } from "../../settings/store";
import { CitationRules } from "./CitationRules";
import { useResearchPanel } from "./useResearchPanel";

/** A choice that Settings shows too: the same name, the same options, the same value. */
function ChoiceRow({ def }: { def: SettingDef<any> }) {
  const [value, set] = useSetting(def);
  if (def.control.kind !== "choice") return null;
  return (
    <div className="field-row">
      <span>{def.label}</span>
      <Dropdown label={def.label} value={String(value)} options={def.control.options} onChange={set} />
    </div>
  );
}

/** The last block on every tab: how this document cites and places its notes, a footnote with no source, and
 * after it the repeat-citation rules. */
export function CitationsAndNotes() {
  const { tab, collapsed, toggleCollapsed, onInsertFootnote, insertTextOnly } = useResearchPanel();
  return (
    <>
      <div className="menu-rule" role="separator" />
      <FoldSection id="citations" title="Citations and notes" open={!collapsed.citations} onOpenChange={() => toggleCollapsed("citations")}>
        <div className="stack gap-1 field-list">
          <ChoiceRow def={citationStyleSetting} />
          <ChoiceRow def={notePlacement} />
          <ChoiceRow def={noteNumbering} />
          {/* The Notes tab has this button itself: no screen shows it twice. */}
          {tab !== "notes" && (
            <div className="research-actions">
              <button
                type="button"
                className="settings-text-action"
                disabled={!onInsertFootnote}
                title={onInsertFootnote ? undefined : "Open a section to cite"}
                onClick={insertTextOnly}
              >
                Insert footnote at cursor
              </button>
            </div>
          )}
          {tab !== "notes" && !onInsertFootnote && <p className="research-hint touch-reason">Open a section to cite</p>}
        </div>
      </FoldSection>
      <CitationRules />
    </>
  );
}
