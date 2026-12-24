// The text look of the whole manuscript. A row writes its own key only, over what the project stored.
import { exportKeywordOptions } from "../../editor/documentFont";
import { useDocumentFontOptions } from "../../fonts/registry";
import { editorSettings } from "../../research/documentSettingsDefaults";
import { withCurrent } from "../../toolbar/core";
import { HandSetNote } from "../HandSetNote";
import { lineSpacingOptions, paragraphsOf, withDocumentSettings, withParagraphs, withTypeface, type ParagraphsMode } from "../rows";
import { CheckRow, DropdownRow, NumberRow, type SectionProps } from "./fields";

const paragraphOptions = [
  { value: "indent", label: "First-line indent" },
  { value: "space", label: "Space between" },
  { value: "none", label: "None" },
];

export function TextSection({ project, write }: SectionProps) {
  const look = editorSettings(project.documentSettings);
  const families = useDocumentFontOptions().map((font) => ({ value: font.label, label: font.label }));
  return (
    <div className="stack gap-1">
      <DropdownRow
        field="font"
        label="Typeface"
        value={look.font}
        options={withCurrent([...exportKeywordOptions, ...families], look.font, look.font)}
        set={(font) => write.step("Typeface", (p) => withTypeface(p, font))}
      />
      <NumberRow
        field="fontSize"
        label="Size"
        unit="pt"
        value={look.fontSize}
        min={8}
        max={36}
        step={1}
        set={(fontSize) => write.step("Size", (p) => withDocumentSettings(p, { fontSize }))}
      />
      <DropdownRow
        field="lineSpacing"
        label="Line spacing"
        value={String(look.lineSpacing)}
        options={lineSpacingOptions(look.lineSpacing)}
        set={(value) => write.step("Line spacing", (p) => withDocumentSettings(p, { lineSpacing: Number(value) }))}
      />
      <DropdownRow
        field="paragraphs"
        label="Paragraphs"
        value={paragraphsOf(look)}
        options={paragraphOptions}
        set={(mode) => write.step("Paragraphs", (p) => withParagraphs(p, mode as ParagraphsMode))}
      />
      <CheckRow
        field="hyphenate"
        label="Hyphenate words"
        checked={!!look.hyphenate}
        set={(hyphenate) => write.step("Hyphenate words", (p) => withDocumentSettings(p, { hyphenate }))}
      />
      <HandSetNote key={project.id} project={project} />
    </div>
  );
}
