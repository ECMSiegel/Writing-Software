// The running text at the top and foot of the page.
import { FOOTER_TEXT_MAX } from "../../export/pageLabel";
import { editorSettings } from "../../research/documentSettingsDefaults";
import { withDocumentSettings } from "../rows";
import { CheckRow, type SectionProps } from "./fields";
import { wholeText } from "../../wholeText";

function TextRow({ field, label, name, value, set }: { field: string; label: string; name: string; value: string; set: (value: string) => void }) {
  return (
    <div className="field-row" data-doc-setup-field={field}>
      <span className="row-label">{label}</span>
      <input type="text" aria-label={name} placeholder="Empty" maxLength={FOOTER_TEXT_MAX} value={value} onChange={(event) => set(event.target.value)} />
    </div>
  );
}

export function HeaderFooterSection({ project, write }: SectionProps) {
  const settings = editorSettings(project.documentSettings);
  return (
    <div className="stack gap-1">
      <TextRow
        field="pageHeaderText"
        label="Page header"
        name="Page header text"
        value={settings.pageHeaderText ?? ""}
        set={(pageHeaderText) => write.typing("Page header text", (p) => withDocumentSettings(p, { pageHeaderText }))}
      />
      <TextRow
        field="pageFooterText"
        label="Page footer"
        name="Page footer text"
        value={settings.pageFooterText ?? ""}
        set={(typed) =>
          write.typing("Page footer text", (p) => {
            // As Settings stored it: cut to length, and an empty footer leaves no key.
            const pageFooterText = wholeText(typed.slice(0, FOOTER_TEXT_MAX));
            return pageFooterText ? withDocumentSettings(p, { pageFooterText }) : withDocumentSettings(p, {}, ["pageFooterText"]);
          })}
      />
      <CheckRow
        field="pageFirstDifferent"
        label="Different first page"
        checked={!!settings.pageFirstDifferent}
        set={(pageFirstDifferent) => write.step("Different first page", (p) => withDocumentSettings(p, { pageFirstDifferent }))}
      />
    </div>
  );
}
