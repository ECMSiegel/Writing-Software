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

type Actions = {
  onOpen: (id: string) => void;
  onTags: (id: string, tags: string[]) => void;
  onEdit: (id: string, content: JSONContent, text: string, change?: Transaction) => void;
  onInsert: (fragment: Entry) => void;
  onAppend: (fragment: Entry, sectionId: string) => void;
  sections: Section[];
  onDelete: (fragment: Entry) => void;
};

export function FragmentLibrary({
  project,
  activeIds,
  ...actions
}: Actions & {
  project: Project;
  /** Entries currently open in an editor pane; shown read-only here. */
  activeIds: string[];
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // Fragments worked in since the last search stay, even when the edit takes the searched word away.
  const [held, setHeld] = useState<string[]>([]);
  const scope = project.entries.filter((e) => e.kind === "fragment");
  const needle = query.trim().toLowerCase();
  const rows = scope.filter((e) =>
    held.includes(e.id) ||
    (e.title + " " + e.text + " " + (e.tags ?? []).join(" "))
      .toLowerCase()
      .includes(needle),
  );
  const count = `${rows.length} ${rows.length === 1 ? "fragment" : "fragments"}`;
  return (
    <section className="stack gap-3 fragment-library">
      <input
        aria-label="Search fragments"
        placeholder="Search words or tags"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setHeld([]);
        }}
      />
      <p className="fragment-count">{count}</p>
      {rows.map((e) => (
        <FragmentItem
          key={e.id}
          project={project}
          entry={e}
          active={activeIds.includes(e.id)}
          open={!!expanded[e.id]}
          onFocus={() => setHeld((x) => (x.includes(e.id) ? x : [...x, e.id]))}
          onToggle={() => setExpanded((x) => ({ ...x, [e.id]: !x[e.id] }))}
          {...actions}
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
  project,
  entry,
  active,
  open,
  onFocus,
  onToggle,
  onOpen,
  onTags,
  onEdit,
  onInsert,
  onAppend,
  sections,
  onDelete,
}: Actions & {
  project: Project;
  entry: Entry;
  active: boolean;
  open: boolean;
  onFocus: () => void;
  onToggle: () => void;
}) {
  const [appendTo, setAppendTo] = useState("");
  const target = sections.some((s) => s.id === appendTo)
    ? appendTo
    : (sections[0]?.id ?? "");
  const editable = !active;
  const commitTags = (value: string) => {
    const tags = value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (tags.join(",") !== (entry.tags ?? []).join(",")) onTags(entry.id, tags);
  };
  return (
    <article className="stack gap-2 fragment-item" onFocus={onFocus}>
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
          className="slot row-trail flush-end fragment-icon"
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
            {project.title} --{" "}
            {entry.uses?.length
              ? `Used ${entry.uses.length} ${entry.uses.length === 1 ? "time" : "times"}`
              : "Not yet placed"}{" "}
            -- {entryWords(entry).toLocaleString()} {entryWords(entry) === 1 ? "word" : "words"}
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
              project={project}
              onEdit={
                editable
                  ? (content, text, change) => onEdit(entry.id, content, text, change)
                  : undefined
              }
            />
          </div>
          <div className="row gap-3 fragment-actions">
            <button
              type="button"
              className="fragment-link"
              aria-label={`Insert ${entry.title} at cursor`}
              onClick={() => onInsert(entry)}
            >
              Insert at cursor
            </button>
            {sections.length > 0 && (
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
            <button
              type="button"
              className="slot row-trail flush-end fragment-icon fragment-danger"
              aria-label={`Delete ${entry.title}`}
              title="Delete fragment"
              onClick={() => onDelete(entry)}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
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
