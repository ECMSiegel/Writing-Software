import {
  useEffect,
  useId,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Dropdown } from "../components/Dropdown";
import {
  PROPERTY_KINDS,
  valueText,
  type PropertyDef,
  type PropertyValue,
} from "./properties";

const choicesFor = (property: PropertyDef, value: string) => {
  const choices = property.options ?? [];
  return [
    { value: "", label: "--" },
    ...(value && !choices.includes(value) ? [{ value, label: value }] : []),
    ...choices.map((option) => ({ value: option, label: option })),
  ];
};

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function PropertyCell({
  property,
  value,
  projectTitle,
  onChange,
  style,
}: {
  property: PropertyDef;
  value: PropertyValue | undefined;
  projectTitle: string;
  onChange: (value: PropertyValue | undefined) => void;
  style: CSSProperties;
}) {
  const shown = valueText(value);
  const editable =
    value === undefined ||
    typeof value === "string" ||
    (property.kind === "tags" &&
      Array.isArray(value) &&
      value.every((item) => typeof item === "string"));
  const knownKind = PROPERTY_KINDS.includes(
    property.kind as (typeof PROPERTY_KINDS)[number],
  );
  const [draft, setDraft] = useState(shown);
  const [invalidDate, setInvalidDate] = useState(false);
  const dateHelpId = useId();
  useEffect(() => {
    setDraft(shown);
    setInvalidDate(false);
  }, [shown]);

  const commit = () => {
    if (property.kind === "tags") {
      const tags = draft
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);
      onChange(tags.length ? tags : undefined);
    } else if (property.kind === "date") {
      if (!draft) {
        setInvalidDate(false);
        onChange(undefined);
      } else if (validIsoDate(draft)) {
        setInvalidDate(false);
        onChange(draft);
      } else {
        setInvalidDate(true);
      }
    } else onChange(draft || undefined);
  };
  const common = {
    className: "outline-property-input",
    "aria-label": `${property.name} for ${projectTitle}`,
    "data-prop": property.id,
    onClick: (event: MouseEvent) => event.stopPropagation(),
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
    event.stopPropagation();
  };

  return (
    <span
      className="outline-cell col-prop cell-inset"
      data-prop={property.id}
      title={shown || undefined}
      style={style}
      onClick={(event) => event.stopPropagation()}
    >
      {!knownKind || !editable ? (
        <span className="outline-property-value">{shown}</span>
      ) : property.kind === "choice" ? (
        <Dropdown
          label={`${property.name} for ${projectTitle}`}
          value={draft}
          options={choicesFor(property, draft)}
          onChange={(next) => {
            setDraft(next);
            onChange(next || undefined);
          }}
          className="outline-property-dropdown"
        />
      ) : (
        <>
          <input
            {...common}
            type="text"
            value={draft}
            className={
              "outline-property-input" +
              (property.kind === "date" ? " outline-property-date-input" : "")
            }
            placeholder={
              property.kind === "tags"
                ? "Tags"
                : property.kind === "date"
                  ? "YYYY-MM-DD"
                  : undefined
            }
            inputMode={property.kind === "date" ? "numeric" : undefined}
            aria-describedby={property.kind === "date" ? dateHelpId : undefined}
            aria-invalid={
              property.kind === "date" && invalidDate ? true : undefined
            }
            title={
              property.kind === "date" && invalidDate
                ? "Enter a valid date in YYYY-MM-DD format."
                : undefined
            }
            onChange={(event) => {
              setDraft(event.target.value);
              if (invalidDate) setInvalidDate(false);
            }}
            onBlur={commit}
            onKeyDown={onKeyDown}
          />
          {property.kind === "date" && (
            <span id={dateHelpId} className="visually-hidden">
              {invalidDate
                ? "Invalid date. Enter YYYY-MM-DD."
                : "Enter a valid date in YYYY-MM-DD format."}
            </span>
          )}
        </>
      )}
    </span>
  );
}
