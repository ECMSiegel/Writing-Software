import { CheckboxListRow } from "../../components/CheckboxListRow";
import { Dropdown } from "../../components/Dropdown";
import { FoldSection } from "../../components/FoldSection";
import type { CitationPolicy } from "../types";
import { useResearchPanel } from "./useResearchPanel";

const rules = { label: "Citation rules", discrete: true };

/** The "Citation rules" fold after the block (Chicago only): repeat-citation rules. APA has no such box. */
export function CitationRules() {
  const { data, onChange, isApa, collapsed, toggleCollapsed } = useResearchPanel();
  if (isApa) return null;
  return (
    <>
      <div className="menu-rule" role="separator" />
      <section className="citation-rules">
        <FoldSection id="citationRules" title="Citation rules" open={!collapsed.citationRules} onOpenChange={() => toggleCollapsed("citationRules")}>
          <div className="stack gap-1 field-list">
            <div className="stack gap-1" role="list">
              {!data.citationPolicy && (
                <CheckboxListRow
                  grip="none"
                  label="Shorten repeat citations automatically"
                  checked={data.autoShortNotes ?? false}
                  onChange={(autoShortNotes) => onChange({ ...data, autoShortNotes }, { label: "Short notes", discrete: true })}
                />
              )}
              <CheckboxListRow
                grip="none"
                label="Use repeat citation rules"
                checked={Boolean(data.citationPolicy)}
                onChange={(on) => {
                  const { citationPolicy: _removed, ...rest } = data;
                  onChange(on ? { ...rest, citationPolicy: { scope: "manuscript", repeats: "short" } } : rest, rules);
                }}
              />
            </div>
            {data.citationPolicy && (
              <>
                <div className="field-row">
                  <span>Full citation again</span>
                  <Dropdown<CitationPolicy["scope"]>
                    label="Full citation again"
                    value={data.citationPolicy.scope}
                    // Both lines are too long for the box; shut, it says the answer alone.
                    triggerText={data.citationPolicy.scope === "section" ? "In each section" : "Never"}
                    options={[
                      { value: "manuscript", label: "Never -- once per manuscript" },
                      { value: "section", label: "In each section (one manuscript entry)" },
                    ]}
                    onChange={(scope) => onChange({ ...data, citationPolicy: { ...data.citationPolicy!, scope } }, rules)}
                  />
                </div>
                <div className="field-row">
                  <span>Back-to-back repeat</span>
                  <Dropdown<CitationPolicy["repeats"]>
                    label="Back-to-back repeat"
                    value={data.citationPolicy.repeats}
                    options={[
                      { value: "short", label: "Short note" },
                      { value: "ibid", label: "Ibid." },
                    ]}
                    onChange={(repeats) => onChange({ ...data, citationPolicy: { ...data.citationPolicy!, repeats } }, rules)}
                  />
                </div>
              </>
            )}
          </div>
        </FoldSection>
      </section>
    </>
  );
}
