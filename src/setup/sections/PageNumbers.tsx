// Page numbers. A choice that is the default leaves no key, as its Settings row did.
import type { PageNumberStyle } from "../../export/pageLabel";
import { editorSettings } from "../../research/documentSettingsDefaults";
import { pageNumberPositionOptions, type PageNumberPosition } from "../../research/types";
import { withCurrent } from "../../toolbar/core";
import { withDocumentSettings } from "../rows";
import { CheckRow, DropdownRow, type SectionProps } from "./fields";

const styleOptions = [
  { value: "n", label: "3" },
  { value: "n-of-total", label: "page 3 of 12" },
];

export function PageNumbersSection({ project, write }: SectionProps) {
  const settings = editorSettings(project.documentSettings);
  const sections = project.order.flatMap((id) => project.entries.filter((e) => e.id === id && e.kind === "section"));
  const title = (id: string) => sections.find((e) => e.id === id)?.title.trim() || "Untitled";
  const body = settings.frontMatterEnd ?? "";
  // The first section cannot start the body: there would be nothing before it.
  const starts = [{ value: "", label: "No front matter" }, ...sections.slice(1).map((e) => ({ value: e.id, label: title(e.id) }))];
  return (
    <div className="stack gap-1">
      <CheckRow
        field="pageNumbers"
        label="Show page numbers"
        checked={settings.pageNumbers}
        set={(pageNumbers) => write.step("Show page numbers", (p) => withDocumentSettings(p, { pageNumbers }))}
      />
      {(settings.pageNumbers || !!settings.pageHeaderText?.trim()) && (
        <DropdownRow
          field="pageNumberPosition"
          label="Position"
          value={settings.pageNumberPosition ?? "bottom-right"}
          options={pageNumberPositionOptions}
          set={(value) => write.step("Position", (p) => withDocumentSettings(p, { pageNumberPosition: value as PageNumberPosition }))}
        />
      )}
      <DropdownRow
        field="pageNumberStyle"
        label="Style"
        value={settings.pageNumberStyle ?? "n"}
        options={styleOptions}
        set={(value) =>
          write.step("Style", (p) =>
            value === "n" ? withDocumentSettings(p, {}, ["pageNumberStyle"]) : withDocumentSettings(p, { pageNumberStyle: value as PageNumberStyle }))}
      />
      <DropdownRow
        field="frontMatterEnd"
        label="Body starts at"
        value={body}
        // A stored section that is no longer in the list (moved first, or deleted) still shows.
        options={withCurrent(starts, body, sections.some((e) => e.id === body) ? title(body) : "No front matter")}
        set={(value) =>
          write.step("Body starts at", (p) =>
            value ? withDocumentSettings(p, { frontMatterEnd: value }) : withDocumentSettings(p, {}, ["frontMatterEnd"]))}
      />
    </div>
  );
}
