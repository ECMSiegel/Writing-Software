import { useEffect, useMemo, useState, type RefObject } from "react";
import { watchScroller } from "../components/scrollFade";
import { sourceSummary } from "./citationActions";
import type { Source } from "./types";

export type SourceIdentity = { text: string; reveal: () => void };

const toggleOf = (body: HTMLElement, id: string) =>
  body.querySelector<HTMLElement>(`.source-item[data-research-row="${CSS.escape(id)}"] > .source-toggle`);

/**
 * The open source's name while its own row has scrolled out above the Research body (the row's toggle
 * ends above the body's top while the open source still reaches below it), on the Sources tab only; otherwise null.
 * `reveal` scrolls that row back into view and gives its toggle focus. State only: nothing is saved. The object stays
 * the same while the source, its name and whether it shows are unchanged.
 */
export function useSourceIdentity({ body, tab, source }: { body: RefObject<HTMLElement | null>; tab: string; source: Source | undefined }): SourceIdentity | null {
  const [away, setAway] = useState(false);
  const id = source?.id;
  useEffect(() => {
    const el = body.current;
    if (!el || !id || tab !== "sources") { setAway(false); return; }
    const measure = () => {
      const toggle = toggleOf(el, id);
      const item = toggle?.parentElement;
      const top = el.getBoundingClientRect().top;
      setAway(!!toggle && !!item && toggle.getBoundingClientRect().bottom <= top && item.getBoundingClientRect().bottom > top);
    };
    return watchScroller(el, measure);
  }, [body, id, tab]);
  const text = source ? sourceSummary(source) : "";
  return useMemo(() => (away && id ? {
    text,
    reveal: () => {
      const toggle = body.current && toggleOf(body.current, id);
      toggle?.scrollIntoView({ block: "start" });
      toggle?.focus({ preventScroll: true });
    },
  } : null), [away, id, text, body]);
}
