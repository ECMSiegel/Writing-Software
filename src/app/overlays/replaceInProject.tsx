import { useEffect, useMemo, useRef, useState } from "react";
import { DialogResult, ModalFrame } from "../ProjectDialogs";
import { defineOverlay } from "../overlays";
import type { AppContext } from "../../actions/context";
import { REPLACE_IN_PROJECT_EVENT, countedWith, replaceInProject } from "../../organization/replaceAll";
import { wordsWithoutPath } from "../../save-queue";

function ReplaceInProject({ ctx }: { ctx: AppContext }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [titles, setTitles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const running = useRef(false); // two presses can come before `busy` is drawn
  // The safety snapshot saves first, so the change is applied to the freshest project.
  const latest = useRef(ctx);
  latest.current = ctx;

  useEffect(() => {
    const show = (e: Event) => {
      setQuery((e as CustomEvent<{ query: string }>).detail.query);
      setReplacement("");
      setFailed("");
      setOpen(true);
    };
    window.addEventListener(REPLACE_IN_PROJECT_EVENT, show);
    return () => window.removeEventListener(REPLACE_IN_PROJECT_EVENT, show);
  }, []);

  const opts = { caseSensitive, wholeWord, titles };
  // Counting goes through the whole project, so the count stays while a letter in "Replace with" cannot change it.
  const [preview, hidden] = useMemo(() => {
    if (!open || !ctx.project) return [0, 0];
    const counted = replaceInProject(ctx.project, query, replacement, opts);
    return [counted.replaced, counted.hidden];
  }, [open, ctx.project, query, countedWith(query, replacement, opts), caseSensitive, wholeWord, titles]);
  if (!open || !ctx.project) return null;

  const replace = async () => {
    const found = latest.current;
    if (!found.project || !query || running.current) return;
    running.current = true;
    setBusy(true);
    setFailed("");
    try {
      await found.snapshot(`Before replacing “${query}” in project`, { quiet: true });
      const live = latest.current;
      if (!live.project) return;
      const n = replaceInProject(live.project, query, replacement, opts).replaced;
      if (n === 0) {
        live.notify("Nothing to replace");
        return;
      }
      const step = live.mutate((p) => replaceInProject(p, query, replacement, opts).project, { label: `Replace “${query}”`, undo: true, discrete: true, keepEditors: true });
      // Refused while edits are held: the notice that says so waits behind this window, so the window says it too.
      if (step === null) return setFailed("Your writing was being saved. Nothing was replaced; try again.");
      live.notifyUndo(`Replaced ${n}`, step);
      setOpen(false);
    } catch (error) {
      setFailed(`${wordsWithoutPath(error).replace(/\.$/, "")}. Nothing was replaced.`);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Replace in project" busy={busy} onCancel={() => setOpen(false)}>
      <div className="stack">
        <label className="stack gap-2">Find<input value={query} onChange={(e) => setQuery(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} /></label>
        <label className="stack gap-2">Replace with<input value={replacement} onChange={(e) => setReplacement(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} /></label>
        <label className="cluster gap-2"><input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} /> Match case</label>
        <label className="cluster gap-2"><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> Whole word</label>
        <label className="cluster gap-2"><input type="checkbox" checked={titles} onChange={(e) => setTitles(e.target.checked)} /> Titles too</label>
        <p>{query ? `${preview} ${preview === 1 ? "match" : "matches"} in the project${hidden > 0 ? ` (${hidden} in places the page does not show, such as fragment origins and comment quotes)` : ""}` : "Type what to find."}</p>
      </div>
      <DialogResult text={failed} />
      <div className="dialog-actions cluster gap-4">
        <button type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
        <button type="button" className="primary" disabled={busy || preview === 0} onClick={() => void replace()}>Replace all</button>
      </div>
    </ModalFrame>
  );
}

defineOverlay({ id: "replaceInProject", render: (ctx) => <ReplaceInProject ctx={ctx} /> });
