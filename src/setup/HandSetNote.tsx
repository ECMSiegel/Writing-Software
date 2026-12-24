// Under the Text rows: how many sections were given a look of their own, and the button that takes it off. Only after
// the writer changed the text look in this visit: an import would otherwise say it at every opening.
import { useRef, useState } from "react";
import { useOptionalAppContext } from "../actions/context";
import type { Project } from "../model";
import { handSetKinds, handSetSentence, handSetSummary, makeThemMatch } from "../page/handSet";
import { editorSettings } from "../research/documentSettingsDefaults";
import { paragraphsOf } from "./rows";

export function HandSetNote({ project }: { project: Project }) {
  const app = useOptionalAppContext();
  const look = editorSettings(project.documentSettings);
  const rows = [look.font, look.fontSize, look.lineSpacing, paragraphsOf(look)].join("|");
  const [opened] = useState(rows);
  const [touched, setTouched] = useState(false);
  if (!touched && rows !== opened) setTouched(true);
  const working = useRef(false);
  if (!app || !touched) return null;
  const summary = handSetSummary(project, look);
  if (!summary.total) return null;

  const press = async () => {
    if (working.current) return; // a second press would find the project changed by the first
    working.current = true;
    const result = await makeThemMatch({
      snapshot: app.snapshot,
      mutate: app.mutate,
      current: () => app.project,
      kinds: handSetKinds(summary),
    });
    working.current = false;
    if (result === "not-saved") app.notify("Could not save a copy first, so nothing was changed.");
    if (result === "changed") app.notify("The project changed while a copy was being saved, so nothing was changed. Try again.");
  };

  return (
    <div className="stack gap-2" data-doc-setup-field="handSet">
      <p className="quiet-note">{handSetSentence(summary)}</p>
      <div className="cluster">
        <button type="button" className="settings-text-action" onClick={() => void press()}>Make them match</button>
      </div>
    </div>
  );
}
