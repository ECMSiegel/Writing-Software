import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Dropdown } from "../components/Dropdown";
import type { CitationPart } from "./citations";
import type { Footnote, NoteForm, ResolvedNoteForm } from "./types";

export function Cite({ parts }: { parts: CitationPart[] }) {
  return <>{parts.map((part, index) => part.italic ? <em key={index}>{part.text}</em> : <span key={index}>{part.text}</span>)}</>;
}

export function Preview({ label, parts, collapsed = false, onToggle }: {
  label: string;
  parts: CitationPart[];
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  return <div className="preview">
    {onToggle ? (
      <button
        type="button"
        className="research-collapse-toggle cluster gap-1"
        aria-expanded={!collapsed}
        onClick={onToggle}
      >
        <span>{label}</span>
        <ChevronRight size={14} aria-hidden="true" />
      </button>
    ) : (
      <span className="field-label">{label}</span>
    )}
    {!collapsed && <p className="citation-preview"><Cite parts={parts} /></p>}
  </div>;
}

export function Field({ id, label, value, onChange, help, wide, multiline, placeholder, rows }: {
  id: string; label: string; value: string; onChange: (value: string) => void;
  help?: string; wide?: boolean; multiline?: boolean; placeholder?: string;
  /** RS-5: a text area exactly this many lines high, with no resize grip (the Authors box: one line per name). */
  rows?: number;
}): ReactNode {
  const describedBy = help ? `${id}-help` : undefined;
  return <div className={"field" + (wide ? " is-wide" : "")}>
    <label htmlFor={id}>{label}</label>
    {multiline ? <textarea id={id} rows={rows ?? 3} className={rows ? "is-fit" : undefined} value={value} placeholder={placeholder} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} /> :
      <input id={id} type="text" value={value} placeholder={placeholder} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />}
    {help && <p id={describedBy} className="field-help">{help}</p>}
  </div>;
}

/** Page, Narrative and Note form of one citation of a source: in the panel's rows and on the floating card. */
export function CitationOptions({ idPrefix, note, form, inline, isApa, patch }: {
  idPrefix: string; note: Footnote; form: ResolvedNoteForm | undefined; inline: boolean; isApa: boolean;
  patch: (value: Partial<Footnote>) => void;
}) {
  return <>
    <Field id={`${idPrefix}-locator`} label="Page" value={note.locator ?? ""} onChange={(locator) => patch({ locator })} />
    {inline && (
      <label className="check cluster gap-2">
        <input type="checkbox" checked={note.narrative === true} onChange={(event) => patch({ narrative: event.target.checked ? true : undefined })} />
        Narrative (Author (year))
      </label>
    )}
    {!isApa && <div className="field">
      <span className="field-label">Note form</span>
      <Dropdown<NoteForm>
        label="Note form" width="100%" value={note.form ?? (note.shortened ? "short" : "auto")}
        options={[
          { value: "auto", label: `Automatic (${form === "ibid" ? "Ibid." : form ?? "full"})` },
          { value: "full", label: "Always full" },
          { value: "short", label: "Always short" },
        ]}
        onChange={(form) => patch({ form, shortened: undefined })}
      />
    </div>}
  </>;
}
