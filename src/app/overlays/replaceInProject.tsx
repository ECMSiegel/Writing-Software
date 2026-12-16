import { useEffect, useRef, useState } from "react";
import { ModalFrame } from "../ProjectDialogs";
import { defineOverlay } from "../overlays";
import type { AppContext } from "../../actions/context";
import { undoLast } from "../../undo/stack";
import { REPLACE_IN_PROJECT_EVENT, replaceInProject } from "../../organization/replaceAll";

function ReplaceInProject({ ctx }: { ctx: AppContext }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [titles, setTitles] = useState(false);
  // The safety snapshot saves first, so the change is applied to the freshest project and undo uses the latest context.
  const latest = useRef(ctx);
  latest.current = ctx;

  useEffect(() => {
    const show = (e: Event) => {
      setQuery((e as CustomEvent<{ query: string }>).detail.query);
      setReplacement("");
      setOpen(true);
    };
    window.addEventListener(REPLACE_IN_PROJECT_EVENT, show);
    return () => window.removeEventListener(REPLACE_IN_PROJECT_EVENT, show);
  }, []);

  if (!open || !ctx.project) return null;
  const opts = { caseSensitive, wholeWord, titles };
  const counted = query ? replaceInProject(ctx.project, query, replacement, opts) : null;
  const preview = counted?.replaced ?? 0;
  const hidden = counted?.hidden ?? 0;

  const replace = async () => {
    const found = latest.current;
    if (!found.project || !query) return;
    await found.snapshot(`Before replacing “${query}” in project`);
    const live = latest.current;
    if (!live.project) return;
    const n = replaceInProject(live.project, query, replacement, opts).replaced;
    if (n === 0) {
      live.notify("Nothing to replace");
      return;
    }
    live.mutate((p) => replaceInProject(p, query, replacement, opts).project, { label: `Replace “${query}”`, undo: true });
    live.notify(`Replaced ${n}`, { label: "Undo", run: () => { undoLast(latest.current); } });
    setOpen(false);
  };

  return (
    <ModalFrame title="Replace in project" onCancel={() => setOpen(false)}>
      <div className="stack">
        <label className="stack gap-2">Find<input value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <label className="stack gap-2">Replace with<input value={replacement} onChange={(e) => setReplacement(e.target.value)} /></label>
        <label className="cluster gap-2"><input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} /> Match case</label>
        <label className="cluster gap-2"><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> Whole word</label>
        <label className="cluster gap-2"><input type="checkbox" checked={titles} onChange={(e) => setTitles(e.target.checked)} /> Titles too</label>
        <p>{query ? `${preview} ${preview === 1 ? "match" : "matches"} in the project${hidden > 0 ? ` (${hidden} in places the page does not show, such as fragment origins and comment quotes)` : ""}` : "Type what to find."}</p>
      </div>
      <div className="dialog-actions cluster gap-4">
        <button type="button" onClick={() => setOpen(false)}>Cancel</button>
        <button type="button" className="primary" disabled={preview === 0} onClick={() => void replace()}>Replace all</button>
      </div>
    </ModalFrame>
  );
}

defineOverlay({ id: "replaceInProject", render: (ctx) => <ReplaceInProject ctx={ctx} /> });
