import { Dropdown } from "../../components/Dropdown";
import type { CitationPolicy } from "../types";
import { useResearchPanel } from "./useResearchPanel";

/** The "Citation rules" fold under the sources (Chicago only): repeat-citation rules. APA has no such box. */
export function CitationRules() {
  const { data, onChange, isApa } = useResearchPanel();
  if (isApa) return null;
  return (
    <details className="citation-rules">
      <summary>Citation rules</summary>
      {!data.citationPolicy && (
        <label className="check cluster gap-2">
          <input
            type="checkbox"
            checked={data.autoShortNotes ?? false}
            onChange={(event) => onChange({ ...data, autoShortNotes: event.target.checked })}
          />
          Shorten repeat citations automatically
        </label>
      )}
      <label className="check cluster gap-2">
        <input
          type="checkbox"
          checked={Boolean(data.citationPolicy)}
          onChange={(event) => {
            const { citationPolicy: _removed, ...rest } = data;
            onChange(event.target.checked ? { ...rest, citationPolicy: { scope: "manuscript", repeats: "short" } } : rest);
          }}
        />
        Use repeat citation rules
      </label>
      {data.citationPolicy && (
        <div className="repeat-rules stack gap-3">
          <div className="field">
            <span className="field-label">Full citation again</span>
            <Dropdown<CitationPolicy["scope"]>
              label="Full citation again"
              value={data.citationPolicy.scope}
              width="100%"
              options={[
                { value: "manuscript", label: "Never -- once per manuscript" },
                { value: "section", label: "In each section (one manuscript entry)" },
              ]}
              onChange={(scope) => onChange({ ...data, citationPolicy: { ...data.citationPolicy!, scope } })}
            />
          </div>
          <div className="field">
            <span className="field-label">Back-to-back repeat</span>
            <Dropdown<CitationPolicy["repeats"]>
              label="Back-to-back repeat"
              value={data.citationPolicy.repeats}
              width="100%"
              options={[
                { value: "short", label: "Short note" },
                { value: "ibid", label: "Ibid." },
              ]}
              onChange={(repeats) => onChange({ ...data, citationPolicy: { ...data.citationPolicy!, repeats } })}
            />
          </div>
        </div>
      )}
    </details>
  );
}
