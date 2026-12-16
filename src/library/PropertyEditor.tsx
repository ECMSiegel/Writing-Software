import { useState, type FormEvent } from "react";
import { ModalFrame } from "../app/ProjectDialogs";
import { Dropdown } from "../components/Dropdown";
import type { PropertyDef, PropertyKind } from "./properties";

const propertyKinds: { value: PropertyKind; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "choice", label: "Choice" },
  { value: "date", label: "Date" },
  { value: "tags", label: "Tags" },
];

export function PropertyEditor({
  mode,
  property,
  initialFilter = "",
  columnName,
  onSave,
  onCancel,
}: {
  mode: "add" | "edit" | "choices" | "filter";
  property?: PropertyDef;
  initialFilter?: string;
  columnName?: string;
  onSave: (value: PropertyDef | string | undefined) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(property?.name ?? "");
  const [kind, setKind] = useState<PropertyKind>(property?.kind ?? "text");
  const [choices, setChoices] = useState((property?.options ?? []).join("\n"));
  const [filter, setFilter] = useState(initialFilter);
  const title =
    mode === "filter"
      ? `Filter by ${columnName ?? "column"}`
      : mode === "add"
        ? "Add column"
        : mode === "choices"
          ? "Edit choices"
          : "Rename column";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mode === "filter") return onSave(filter.trim() || undefined);
    if (!name.trim() && mode !== "choices") return;
    const saved: PropertyDef = {
      ...(property ?? { id: "" }),
      name: mode === "choices" ? (property?.name ?? "") : name.trim(),
      kind: mode === "add" ? kind : (property?.kind ?? kind),
      ...(mode === "choices" || (mode === "add" && kind === "choice")
        ? {
            options: choices
              .split("\n")
              .map((option) => option.trim())
              .filter(Boolean),
          }
        : property?.options
          ? { options: property.options }
          : {}),
    };
    onSave(saved);
  };

  return (
    <ModalFrame title={title} onCancel={onCancel}>
      <form className="stack gap-5 property-editor" onSubmit={submit}>
        {mode === "filter" ? (
          <label className="stack gap-2">
            Contains
            <input
              autoFocus
              aria-label={`Filter by ${columnName ?? "column"}`}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
        ) : (
          <>
            {mode !== "choices" && (
              <label className="stack gap-2">
                Name
                <input
                  autoFocus
                  aria-label="Column name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
            )}
            {mode === "add" && (
              <label className="stack gap-2">
                Type
                <Dropdown
                  label="Column type"
                  value={kind}
                  options={propertyKinds}
                  onChange={setKind}
                  className="property-editor-type"
                />
              </label>
            )}
            {(mode === "choices" || (mode === "add" && kind === "choice")) && (
              <label className="stack gap-2">
                Choices, one per line
                <textarea
                  aria-label="Column choices"
                  value={choices}
                  onChange={(event) => setChoices(event.target.value)}
                />
              </label>
            )}
          </>
        )}
        <div className="dialog-actions cluster gap-4">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          {mode === "filter" && initialFilter && (
            <button type="button" onClick={() => onSave(undefined)}>
              Clear filter
            </button>
          )}
          <button
            type="submit"
            className="primary"
            disabled={mode !== "filter" && mode !== "choices" && !name.trim()}
          >
            {mode === "filter" ? "Apply" : "Save"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
