import { useEffect, useRef, useState, type RefObject } from "react";
import { lookupIdentifier } from "./lookup";
import { addLookedUpSource, patchSource } from "./citationActions";
import { runLookupFlow, sameRun } from "./lookupFlow";
import { keepPageCopy } from "./pageCopy";
import type { ResearchData } from "./types";

/** The lookup hands back text only, so a web page is recognised by its markup: a PDF or other file is never kept as a page copy. */
const looksLikeHtml = (text: string) => /^\s*<(?:!doctype\s+html|html|head|body)\b/i.test(text.slice(0, 2048));

export function useLookup(latest: RefObject<ResearchData>, onChange: (data: ResearchData) => void, projectId?: string, flush?: () => Promise<void>) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", error: false });
  const notify = (text: string, error = false) => setStatus({ text, error });
  // A lookup outlives its panel: once the panel closes or another project is open, it writes nothing.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const projectNow = useRef(projectId);
  projectNow.current = projectId;
  const run = async (): Promise<string | null> => {
    const value = input.trim();
    if (!value || busy) return null;
    setBusy(true); notify("Looking up...");
    const alive = sameRun(mounted, projectNow, projectId);
    try {
      const result = await lookupIdentifier(value);
      const id = crypto.randomUUID();
      const source = result.source;
      const html = result.html;
      const wantsCopy = !!(flush && projectId && source.kind === "website" && html && looksLikeHtml(html));
      // Metadata lookup still succeeds if the optional readable page copy cannot be stored.
      const outcome = await runLookupFlow({
        alive,
        addSource: () => onChange(addLookedUpSource(latest.current, source, () => id).data),
        flush: () => flush!(),
        keep: () => keepPageCopy(projectId!, id, html!),
        stillThere: () => latest.current.sources.some((s) => s.id === id),
        patch: (snapshot) => onChange(patchSource(latest.current, id, { snapshot })),
      }, wantsCopy);
      if (outcome === "stopped") {
        notify("The lookup stopped because another project is open.");
        return null;
      }
      setInput("");
      notify(outcome === "kept"
        ? `Found on ${result.provider}; saved a copy -- review the details`
        : outcome === "failed"
          ? `Found on ${result.provider} -- review the details. A saved copy of the page could not be kept.`
          : outcome === "removed"
            ? `Found on ${result.provider} -- the source was removed, so no copy was saved.`
            : `Found on ${result.provider} -- review the details`);
      return id;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Lookup failed", true);
      return null;
    } finally { setBusy(false); }
  };
  return { input, setInput, busy, status, notify, run, mounted };
}
