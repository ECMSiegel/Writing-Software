import { useState } from "react";
import { ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import type { JSONContent } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { entryWords, type Entry, type Project } from "../model";
import { hintFor } from "../actions/registry";
import { Dropdown } from "../components/Dropdown";
import { FragmentEditor } from "./FragmentEditor";
import { fragmentLabel, fragmentRest } from "./fragmentLabel";
import "./fragments.css";

type Section = { id: string; title: string };

export function FragmentLibrary({
  project,
  onOpen,
  onTags,
  activeIds,
  onEdit,
  onInsert,
  onAppend,
  sections,
  onDelete,
}: {
  project: Project;
  onOpen: (id: string) => void;
  onTags: (id: string, tags: string[]) => void;
  /** Entries currently open in an editor pane; shown read-only here. */
  activeIds?: string[];
  onEdit?: (id: string, content: JSONContent, text: string, change?: Transaction) => void;
  onInsert?: (fragment: Entry) => void;
  onAppend?: (fragment: Entry, sectionId: string) => void;
  sections?: Section[];
  onDelete?: (fragment: Entry) => void;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const scope = project.entries.filter((e) => e.kind === "fragment");
  const needle = query.trim().toLowerCase();
  const rows = scope.filter((e) =>
    (e.title + " " + e.text + " " + (e.tags ?? []).join(" "))
      .toLowerCase()
      .includes(needle),
  );
  const count = `${rows.length} ${rows.length === 1 ? "fragment" : "fragments"}`;
  return (
    <section className="stack gap-3 fragment-library">
      <div className="cluster gap-3 fragment-controls">
        <input
          className="fragment-search"
          aria-label="Search fragments"
          placeholder="Search words or tags"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <p className="fragment-count">{count}</p>
      {rows.map((e) => (
        <FragmentItem
          key={e.id}
          projectTitle={project.title}
          entry={e}
          active={!!activeIds?.includes(e.id)}
          open={!!expanded[e.id]}
          onToggle={() => setExpanded((x) => ({ ...x, [e.id]: !x[e.id] }))}
          onOpen={onOpen}
          onTags={onTags}
          onEdit={onEdit}
          onInsert={onInsert}
          onAppend={onAppend}
          sections={sections}
          onDelete={onDelete}
        />
      ))}
      {!rows.length && (
        <p className="fragment-empty">
          {needle
            ? `No fragments match “${query.trim()}”.`
            : `No fragments yet. Select text in a section and choose Move to Fragments${hintFor("keepAsFragment") && ` (${hintFor("keepAsFragment")})`}.`}
        </p>
      )}
    </section>
  );
}

function FragmentItem({
  projectTitle,
  entry,
  active,
  open,
  onToggle,
  onOpen,
  onTags,
  onEdit,
  onInsert,
  onAppend,
  sections,
  onDelete,
}: {
  projectTitle: string;
  entry: Entry;
  active: boolean;
  open: boolean;
  onToggle: () => void;
  onOpen: (id: string) => void;
  onTags: (id: string, tags: string[]) => void;
  onEdit?: (id: string, content: JSONContent, text: string, change?: Transaction) => void;
  onInsert?: (fragment: Entry) => void;
  onAppend?: (fragment: Entry, sectionId: string) => void;
  sections?: Section[];
  onDelete?: (fragment: Entry) => void;
}) {
  const [appendTo, setAppendTo] = useState("");
  const target = sections?.some((s) => s.id === appendTo)
    ? appendTo
    : (sections?.[0]?.id ?? "");
  const editable = !active;
  const commitTags = (value: string) => {
    const tags = value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (tags.join(",") !== (entry.tags ?? []).join(",")) onTags(entry.id, tags);
  };
  return (
    <article className="stack gap-2 fragment-item">
      <div className="row fragment-head">
        <h2 className="row-label">
          <button
            type="button"
            className="fragment-title"
            aria-expanded={open}
            onClick={onToggle}
          >
            {fragmentLabel(entry)}
          </button>
        </h2>
        <button
          type="button"
          className="slot row-trail fragment-icon"
          aria-expanded={open}
          aria-label={(open ? "Collapse " : "Expand ") + entry.title}
          onClick={onToggle}
        >
          {open ? (
            <ChevronDown size={14} aria-hidden="true" />
          ) : (
            <ChevronRight size={14} aria-hidden="true" />
          )}
        </button>
      </div>
      {!open && fragmentRest(entry) && <p className="fragment-preview">{fragmentRest(entry)}</p>}
      {open && (
        <>
          <small className="fragment-meta">
            {projectTitle} --{" "}
            {entry.uses?.length
              ? `Used ${entry.uses.length} times`
              : "Not yet placed"}{" "}
            -- {entryWords(entry).toLocaleString()} words
          </small>
          {active && (
            <p className="fragment-note">
              Open in the main editor. Edit it there.
            </p>
          )}
          <div className="fragment-body">
            <FragmentEditor
              title={entry.title}
              content={entry.content}
              editable={editable}
              onEdit={
                editable && onEdit
                  ? (content, text, change) => onEdit(entry.id, content, text, change)
                  : undefined
              }
            />
          </div>
          <div className="row gap-3 fragment-actions">
            {onInsert && (
              <button
                type="button"
                className="fragment-link"
                aria-label={`Insert ${entry.title} at cursor`}
                onClick={() => onInsert(entry)}
              >
                Insert at cursor
              </button>
            )}
            {onAppend && sections && sections.length > 0 && (
              <>
                <Dropdown
                  className="fragment-section"
                  label={"Section to append " + entry.title + " to"}
                  width={150}
                  value={target}
                  options={sections.map((s) => ({
                    value: s.id,
                    label: s.title,
                  }))}
                  onChange={setAppendTo}
                />
                <button
                  type="button"
                  className="fragment-link"
                  aria-label={`Append ${entry.title} to section`}
                  onClick={() => onAppend(entry, target)}
                >
                  Append
                </button>
              </>
            )}
            <button
              type="button"
              className="fragment-link"
              onClick={() => onOpen(entry.id)}
            >
              Open in editor
            </button>
            {onDelete && (
              <button
                type="button"
                className="slot row-trail fragment-icon fragment-danger"
                aria-label={`Delete ${entry.title}`}
                title="Delete fragment"
                onClick={() => onDelete(entry)}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          <label className="cluster gap-2 fragment-tags">
            <span>Tags</span>
            <input
              key={(entry.tags ?? []).join(",")}
              aria-label={"Tags for " + entry.title}
              defaultValue={(entry.tags ?? []).join(", ")}
              onBlur={(event) => commitTags(event.target.value)}
            />
          </label>
        </>
      )}
    </article>
  );
}
