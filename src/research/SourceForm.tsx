import { FoldSection } from "../components/FoldSection";
import { ChevronRight } from "lucide-react";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { asPerson, authorsTyped, carriedAuthor } from "./authorLines";
import { MAX_ASSET_BYTES } from "../assets/assets";
import { useOptionalAppContext } from "../actions/context";
import { Dropdown, type DropdownOption } from "../components/Dropdown";
import { DropTarget, type DropItem } from "../components/DropTarget";
import { readDroppedPdf } from "../import/dropImport";
import { Field } from "./Cite";
import { naturalName } from "./chicago/names";
import { hasDateBox, hasEventDateBox } from "./chicago/text";
import { kindLabels } from "./citationActions";
import type { Source, SourceCreator } from "./types";

type TextKey = "container" | "publisher" | "year" | "pages" | "institution" | "archive" | "archiveLocation" | "reportNumber" | "event" | "eventPlace" | "eventDate";
type Box = [TextKey, string, string?];
// New boxes by kind (labels never repeat one in "More details").
const kindBoxes: Partial<Record<Source["kind"], Box[]>> = {
  chapter: [["container", "Book title"], ["publisher", "Publisher"], ["year", "Year"], ["pages", "Pages"]],
  thesis: [["institution", "Institution"], ["year", "Year"], ["archive", "Database"], ["archiveLocation", "Database number"]],
  report: [["reportNumber", "Report number"], ["publisher", "Publisher"], ["institution", "Institution"], ["year", "Year"]],
  conference: [["event", "Meeting"], ["eventPlace", "Place"], ["eventDate", "Meeting date", "yyyy, yyyy-mm or yyyy-mm-dd"], ["container", "Proceedings title"], ["publisher", "Publisher"], ["year", "Year"]],
};
const workTypes = ["PhD diss.", "master's thesis", "unpublished manuscript"];
const workTypeOptions: DropdownOption<string>[] = [
  { value: "PhD diss.", label: "PhD diss." }, { value: "master's thesis", label: "Master's thesis" },
  { value: "unpublished manuscript", label: "Unpublished manuscript" }, { value: "other", label: "Other" },
];
const publishedOptions: DropdownOption<string>[] = [{ value: "published", label: "Published" }, { value: "unpublished", label: "Not published" }];

function WorkType({ source, patch, fieldId }: { source: Source; patch: (value: Partial<Source>) => void; fieldId: (key: string) => string }) {
  const genre = source.genre ?? "";
  const [other, setOther] = useState(false);
  const preset = workTypes.find((type) => type.toLowerCase() === genre.trim().toLowerCase());
  const isOther = other || (!!genre.trim() && !preset);
  return <>
    <Pick label="Type of work" value={isOther ? "other" : preset ?? ""} placeholder="Choose" options={workTypeOptions}
      onChange={(value) => { if (value === "other") { setOther(true); if (preset) patch({ genre: "" }); } else { setOther(false); patch({ genre: value }); } }} />
    {isOther && <Field id={fieldId("genreOther")} label="Type of work (your words)" value={preset ? "" : genre} onChange={(genreText) => patch({ genre: genreText })} />}
  </>;
}

export const acceptPdf = (file: DropItem) => {
  if (!file.name) return !file.type || file.type === "application/pdf" ? null : "Only PDF files can be attached.";
  if (!/\.pdf$/i.test(file.name)) return "Only PDF files can be attached.";
  return file.size > MAX_ASSET_BYTES ? "PDFs must be 25 MB or smaller." : null;
};
const kindOptions: DropdownOption<Source["kind"]>[] = Object.entries(kindLabels).map(([value,label])=>({value:value as Source["kind"],label}));
type Patch = (value: Partial<Source>) => void;
const mediumOptions: DropdownOption<string>[] = [{ value: "video", label: "Video" }, { value: "audio", label: "Audio" }, { value: "film", label: "Film" }, { value: "podcast", label: "Podcast" }];
const interviewMediumOptions: DropdownOption<string>[] = [{ value: "audio", label: "Audio" }, { value: "video", label: "Video" }, { value: "", label: "None" }];
const periodicalOptions: DropdownOption<string>[] = [{ value: "newspaper", label: "Newspaper" }, { value: "magazine", label: "Magazine" }];

function Pick<T extends string>({ label, value, options, onChange, placeholder }: { label: string; value: T; options: DropdownOption<T>[]; onChange: (value: T) => void; placeholder?: string }) {
  return <div className="field">
    <span className="field-label">{label}</span>
    <Dropdown<T> label={label} value={value} width="100%" placeholder={placeholder} options={options} onChange={onChange} />
  </div>;
}

// Newspaper, interview, media and other: the boxes that fit each kind.
function LaterKinds({ source, patch, fieldId }: { source: Source; patch: Patch; fieldId: (key: string) => string }) {
  const text = (key: TextKey | "publishedDate" | "section" | "duration" | "genre" | "season" | "episode", label: string, help?: string, wide?: boolean) =>
    <Field key={key} id={fieldId(key)} label={label} help={help} wide={wide} value={source[key] ?? ""} onChange={(value) => patch({ [key]: value })} />;
  const notPublished = (label: string) => <Pick label={label} value={source.unpublished ? "unpublished" : "published"} options={publishedOptions}
    onChange={(value) => patch({ unpublished: value === "unpublished" ? true : undefined })} />;
  if (source.kind === "newspaper") return <>
    {text("container", "Publication", undefined, true)}
    {text("publishedDate", "Date", "yyyy-mm-dd, or yyyy-mm for a magazine")}
    {text("section", "Section")}
    <Pick label="Magazine" value={source.periodicalKind ?? "newspaper"} options={periodicalOptions} onChange={(value) => patch({ periodicalKind: value === "magazine" ? "magazine" : undefined })} />
  </>;
  if (source.kind === "interview") return <>
    {notPublished("Not published (I did this interview)")}
    {text("container", "Programme or publication", undefined, true)}
    {text("publisher", "Broadcaster or publisher", undefined, true)}
    {text("publishedDate", "Date")}
    {text("eventPlace", "Place")}
    <Pick label="Medium" value={source.medium ?? ""} options={interviewMediumOptions} placeholder="None" onChange={(value) => patch({ medium: value || undefined })} />
    {text("duration", "Length", "37:58")}
  </>;
  if (source.kind === "media") {
    const medium = (source.medium ?? "").toLowerCase();
    return <>
      <Pick label="Medium" value={medium} options={mediumOptions} placeholder="Choose" onChange={(value) => patch({ medium: value })} />
      {text("container", "Show, series or platform", undefined, true)}
      {text("event", "Event", undefined, true)}
      {text("eventPlace", "Place")}
      {medium === "podcast" ? text("publishedDate", "Release date") : medium === "film" ? text("year", "Year") : text("eventDate", "Date")}
      {text("duration", "Length", "9 min., 15 sec. or 37:58")}
      {medium === "podcast" && <>{text("season", "Season")}{text("episode", "Episode")}</>}
      {text("publisher", "Company", undefined, true)}
    </>;
  }
  if (source.kind === "other") return <>
    {text("container", "Container title", undefined, true)}
    {text("publisher", "Publisher")}
    {text("year", "Year")}
    {text("genre", "Type of work")}
    {text("archive", "Archive")}
    {text("archiveLocation", "Archive number")}
    {notPublished("Not published")}
  </>;
  return null;
}
const nameTypeOptions: DropdownOption<string>[] = [{ value: "person", label: "Person" }, { value: "organization", label: "Organisation" }];
type Add = [string, SourceCreator];
const person = (role: string): SourceCreator => ({ role, given: "", family: "" });
// RS-4: a role is shown with a capital ("Author 1"); the stored role stays lower case.
const capital = (role: string) => role.charAt(0).toUpperCase() + role.slice(1);
function addButtons(source: Source): Add[] {
  const buttons: Add[] = [];
  if (source.kind === "book" || source.kind === "chapter") buttons.push(["Add editor", person("editor")], ["Add translator", person("translator")]);
  if (source.kind === "interview") buttons.push(["Add interviewer", person("interviewer")]);
  if (source.kind === "media") {
    const medium = (source.medium ?? "").toLowerCase();
    if (medium !== "film") buttons.push(["Add host", person("host")]);
    if (medium !== "podcast") buttons.push(["Add director", person("director")]);
  }
  buttons.push(["Add organisation author", { role: "author", literal: "", organization: true }]);
  return buttons;
}
export function SourceForm({ source, patch: write, idPrefix, onError, onAttachPdf, beforeAttach, onOpenPdf, variant = "full", citationStyle = "chicago", details, children }: { source: Source; patch: (value: Partial<Source>) => void; idPrefix: string; onError: (text: string, error?: boolean) => void; onAttachPdf?: (id: string, file: File) => Promise<void>; beforeAttach?: () => void; onOpenPdf?: (id: string) => void; variant?: "full" | "card"; citationStyle?: "chicago" | "apa"; /** The fold of the full form's own fields. */ details?: { open: boolean; onOpenChange: (open: boolean) => void }; children?: ReactNode }) {
 const fieldId=(key:string)=>`${idPrefix}-${key}`;
 // An emptied date box also drops the date an import, or another box, kept unseen behind it, or that would still print.
 const patch: Patch = (value) => write(
  value.year?.trim() === "" && !hasDateBox(source) ? { ...value, publishedDate: undefined }
  : value.publishedDate?.trim() === "" && hasDateBox(source) ? { ...value, year: undefined }
  : value.eventDate?.trim() === "" && hasEventDateBox(source) ? { ...value, year: undefined, publishedDate: undefined }
  : value);
 const authorsSeen = useRef({ id: source.id, names: new Map<string, SourceCreator>() });
 if (authorsSeen.current.id !== source.id) authorsSeen.current = { id: source.id, names: new Map() };
 const describeBeside = useOptionalAppContext()?.app.describeBeside;
 const besideHint = variant === "full" && source.pdf ? describeBeside?.({ kind: "pdf", sourceId: source.id }) : null;
 // The plain authors list follows the author creators; removing the last one leaves it as it was.
 const changeCreators = (creators: SourceCreator[]) => {
  const authorsNow = creators.filter((person) => person.role === "author");
  patch({ creators, authors: authorsNow.length ? authorsNow.map((person) => person.literal || [person.given, person.family].filter(Boolean).join(" ")) : source.authors });
 };
 // The first author row takes over the names typed in the Authors box, so none is lost.
 const addCreator = (creator: SourceCreator) => {
  const creators = source.creators ?? [];
  const carried = creator.role === "author" && !creators.some((person) => person.role === "author")
    ? source.authors.map((name) => name.trim()).filter(Boolean).map(carriedAuthor)
    : [];
  patch({ creators: [...creators, ...carried, creator] });
 };
 const missing = [
  !source.title.trim() && "title",
  !source.authors.some((name) => name.trim()) && !source.creators?.some((creator) => creator.role === "author" && [creator.literal, creator.given, creator.family].some((value) => value?.trim())) && "creator or intentional no-author entry",
  !source.year && !source.publishedDate && "publication date or intentional no-date entry",
 ].filter(Boolean) as string[];
 const fields = <>
        <Pick label="Source type" value={source.kind} options={kindOptions} onChange={(kind) => patch({ kind })} />
        <div className="research-fields">
          {variant === "full" && source.creators?.map((creator, index) => (
            <Fragment key={index}>
            {/* RS-5: the row's title and Remove on one line, then the name fields (side by side when they fit). */}
            <div className="row">
              <span className="row-label">{capital(creator.role)} {index + 1}</span>
              <button type="button" aria-label={`Remove ${capital(creator.role)} ${index + 1}`} onClick={() => changeCreators(source.creators!.filter((_, i) => i !== index))}>Remove</button>
            </div>
            <div className="field-group names">
              {(creator.literal !== undefined ? ["literal"] : ["given", "family"]).map((key) => (
                <Field key={key} id={fieldId(`creator-${index}-${key}`)} label={`${capital(creator.role)} ${index + 1} ${key === "literal" ? "organisation or literal name" : key + " name"}`}
                  value={creator[key as "given" | "family" | "literal"] ?? ""}
                  onChange={(value) => changeCreators(source.creators!.map((person, i) => i === index ? { ...person, [key]: value } : person))} />
              ))}
              {(creator.literal !== undefined || creator.role === "author" || creator.role === "editor") && <Pick label={`${capital(creator.role)} ${index + 1} name type`} value={creator.organization ? "organization" : creator.literal !== undefined ? "" : "person"} placeholder="Choose" options={nameTypeOptions}
                onChange={(value) => changeCreators(source.creators!.map((person, i) => i !== index ? person : value === "organization" ? { role: person.role, literal: naturalName(person), organization: true } : asPerson(person)))} />}
            </div>
            </Fragment>
          ))}
          {(!source.creators?.some((creator) => creator.role === "author") || variant === "card") && <Field
            id={fieldId("authors")} label="Authors" multiline wide rows={Math.max(1, source.authors.length)}
            placeholder="One name per line, first name first" value={source.authors.join("\n")}
            onChange={(value) => patch(authorsTyped(source, value.split("\n"), authorsSeen.current.names))}
          />}
          <Field
            id={fieldId("title")}
            label="Title"
            wide
            value={source.title}
            onChange={(title) => patch({ title })}
          />
          {source.kind === "book" && (
            <>
              <Field
                id={fieldId("publisher")}
                label="Publisher"
                wide
                value={source.publisher ?? ""}
                onChange={(publisher) => patch({ publisher })}
              />
              <Field
                id={fieldId("year")}
                label="Year"
                wide={variant === "card"}
                value={source.year ?? ""}
                onChange={(year) => patch({ year })}
              />
            </>
          )}
          {source.kind === "journal" && (
            <>
              <Field
                id={fieldId("journal")}
                label="Journal"
                wide
                value={source.journal ?? ""}
                onChange={(journal) => patch({ journal })}
              />
              <div className="field-group">
                <Field
                  id={fieldId("volume")}
                  label="Volume"
                  value={source.volume ?? ""}
                  onChange={(volume) => patch({ volume })}
                />
                <Field
                  id={fieldId("issue")}
                  label="Issue"
                  value={source.issue ?? ""}
                  onChange={(issue) => patch({ issue })}
                />
                <Field
                  id={fieldId("pages")}
                  label="Pages"
                  value={source.pages ?? ""}
                  onChange={(pages) => patch({ pages })}
                />
              </div>
              {/* RS-5: Year and Article number in the same columns as Volume and Issue; RS-8: the card's Year is full width. */}
              {variant === "full" ? <div className="field-group">
                <Field
                  id={fieldId("year")}
                  label="Year"
                  value={source.year ?? ""}
                  onChange={(year) => patch({ year })}
                />
                <Field id={fieldId("articleNumber")} label="Article number" value={source.articleNumber ?? ""} onChange={(articleNumber) => patch({ articleNumber })} />
              </div> : <Field id={fieldId("year")} label="Year" wide value={source.year ?? ""} onChange={(year) => patch({ year })} />}
            </>
          )}
          {source.kind === "website" && (
            <>
              <Field
                id={fieldId("website")}
                label="Website name"
                wide
                value={source.website ?? ""}
                onChange={(website) => patch({ website })}
              />
              <Field
                id={fieldId("published")}
                label="Published"
                help="yyyy-mm-dd or a year"
                value={source.year ?? ""}
                onChange={(year) => patch({ year })}
              />
              <Field
                id={fieldId("accessed")}
                label="Accessed"
                help="yyyy-mm-dd"
                value={source.accessed ?? ""}
                onChange={(accessed) => patch({ accessed })}
              />
            </>
          )}
          {variant === "full" && source.kind === "thesis" && <WorkType source={source} patch={patch} fieldId={fieldId} />}
          {variant === "full" && kindBoxes[source.kind]?.map(([key, label, help]) =>
            <Field key={key} id={fieldId(key)} label={label} help={help} wide={key === "container" || key === "event"} value={source[key] ?? ""} onChange={(value) => patch({ [key]: value })} />)}
          {variant === "full" && source.kind === "thesis" && <Pick label="Not published" value={source.unpublished ? "unpublished" : "published"} options={publishedOptions}
            onChange={(value) => patch({ unpublished: value === "unpublished" ? true : undefined })} />}
          {/* The card's date box is the one the full form has for the kind: a Year box would change nothing for some. */}
          {variant === "card" && !["book", "journal", "website"].includes(source.kind) && (["container", source.kind === "thesis" ? "institution" : "publisher", hasDateBox(source) ? "publishedDate" : hasEventDateBox(source) ? "eventDate" : "year"] as const).map((key) =>
            <Field key={key} id={fieldId(key)} label={{ container: "Container title", publisher: "Publisher", institution: "Institution", year: "Year", publishedDate: "Date", eventDate: "Date" }[key]} wide value={source[key] ?? ""} onChange={(value) => patch({ [key]: value })} />)}
          {variant === "full" && <LaterKinds source={source} patch={patch} fieldId={fieldId} />}
          {variant === "full" && <div className="field is-wide"><div className="item-actions source-add-names">
            {addButtons(source).map(([label, creator]) => <button key={label} type="button" onClick={() => addCreator(creator)}>{label}</button>)}
          </div></div>}
          {variant === "card" && <>
            <Field id={fieldId("doi")} label="DOI" wide value={source.doi ?? ""} onChange={(doi) => patch({ doi })} />
            {source.kind === "book" && <Field id={fieldId("isbn")} label="ISBN" wide value={source.isbn ?? ""} onChange={(isbn) => patch({ isbn })} />}
            <Field id={fieldId("url")} label="URL" wide value={source.url ?? ""} onChange={(url) => patch({ url })} />
          </>}
          {variant === "full" && missing.length > 0 && <p className="research-hint">Review required details: {missing.join("; ")}.</p>}
        </div>
        {variant === "full" && (
          <details className="source-more">
            <summary className="research-collapse-toggle cluster gap-1">
              <span>More details</span>
              <ChevronRight size={14} aria-hidden="true" />
            </summary>
            <div className="research-fields">
              <Field id={fieldId("shortTitle")} label="Short title" wide value={source.shortTitle ?? ""} placeholder="Used in shortened notes" onChange={(shortTitle) => patch({ shortTitle: shortTitle || undefined })} />
              <Field id={fieldId("edition")} label="Edition" wide value={source.edition ?? ""} onChange={(edition) => patch({ edition })} />
              <Field id={fieldId("doi")} label="DOI" wide value={source.doi ?? ""} onChange={(doi) => patch({ doi })} />
              {source.kind === "book" && <Field id={fieldId("isbn")} label="ISBN" value={source.isbn ?? ""} onChange={(isbn) => patch({ isbn })} />}
              <Field id={fieldId("url")} label="URL" wide value={source.url ?? ""} onChange={(url) => patch({ url })} />
              {(citationStyle !== "apa" || source.kind === "other") && <p className="research-hint">When supplied, this exact text overrides automatic formatting.</p>}
              {(citationStyle === "apa"
                ? source.kind === "other" ? [["manualBibliography", "Manual reference entry"]] as const : []
                : [["manualFull", "Manual full note"], ["manualShort", "Manual short note"], ["manualBibliography", "Manual bibliography entry"]] as const
              ).map(([key, label]) =>
                <Field key={key} id={fieldId(key)} label={label} wide multiline value={source[key] ?? ""} onChange={(value) => patch({ [key]: value })} />)}
              {source.cslData && <details><summary>Original imported CSL fields</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(source.cslData, null, 2)}</pre></details>}
              <div className="field source-pdf-field">
                  <span className="field-label">PDF</span>
                  {source.pdf ? (
                    <>
                      <span className="source-pdf-name">{source.pdf.name}</span>
                      <span className="source-pdf-size">{source.pdf.byteLength < 1024
                        ? `${source.pdf.byteLength} B`
                        : source.pdf.byteLength < 1024 * 1024
                          ? `${(source.pdf.byteLength / 1024).toFixed(1)} KB`
                          : `${(source.pdf.byteLength / (1024 * 1024)).toFixed(1)} MB`}</span>
                      <div className="item-actions">
                        <button type="button" aria-describedby={besideHint ? `${idPrefix}-beside` : undefined} onClick={() => onOpenPdf?.(source.id)}>Open beside</button>
                        <button type="button" className="is-danger" onClick={() => patch({ pdf: undefined })}>Remove PDF</button>
                      </div>
                      {besideHint && <p className="quiet-note" id={`${idPrefix}-beside`}>{besideHint}</p>}
                    </>
                  ) : (
                    <DropTarget
                      accept={acceptPdf}
                      label="Drop to attach"
                      onReject={(reason) => onError(reason, true)}
                      onFiles={(files) => {
                        if (files.length !== 1) return onError("Attach one PDF at a time.", true);
                        onError("");
                        // At the drop, not after the read: by then the writer may be somewhere else.
                        beforeAttach?.();
                        const [file] = files;
                        if (typeof file !== "string") return void onAttachPdf?.(source.id, file);
                        readDroppedPdf(file).then(
                          (read) => onAttachPdf?.(source.id, read),
                          (error) => onError(String(error), true),
                        );
                      }}
                    />
                  )}
                </div>
            </div>
          </details>
        )}
 </>;
 const body = variant === "card" ? fields : <>
          {source.lookupNote && (
            <p className="research-hint">{source.lookupNote} -- review the details</p>
          )}
          <FoldSection id="details" title="Details" open={details?.open ?? true} onOpenChange={(open) => details?.onOpenChange(open)}>
            <div className="stack gap-4">{fields}</div>
          </FoldSection>
          {children}
      </>;
 return variant === "card" ? <div className="research-fields-source stack gap-3">{body}</div> : body;
}
