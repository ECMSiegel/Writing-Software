import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useCommentView } from "../comments/commentViewStore";
import { words as countWords } from "../model";
import { DEFAULT_FOOTER_ITEMS, type FooterItem } from "../settings/defs/footer";
import { focusMode } from "../settings/defs/writing";
import { useSetting } from "../settings/store";
import { OverflowTip } from "./OverflowTip";

const PAUSED = "Scrolling through sections is paused while more than one pane is open";

// The words currently selected in the page (0 when nothing is selected).
function useSelectedWords(enabled: boolean): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const onChange = () => {
      const text = window.getSelection()?.toString() ?? "";
      setCount(text.trim() ? countWords(text) : 0);
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, [enabled]);
  return count;
}

/** The strip under a writing pane. Shows the chosen items (Settings > Writing > Footer) in their order. */
export function PaneFooter({
  status,
  words,
  characters,
  goals,
  side = "single",
  items = DEFAULT_FOOTER_ITEMS,
  sessionWords,
  paused,
}: {
  status?: { current: number; total: number };
  words?: number;
  characters?: number;
  goals?: ReactNode;
  side?: "left" | "middle" | "right" | "single";
  items?: FooterItem[];
  /** Words added to the project since it was opened in this run. */
  sessionWords?: number;
  /** Scroll through sections is on, but a second writing pane holds it back. Not one of the chosen items. */
  paused?: boolean;
}) {
  const selected = useSelectedWords(items.includes("selection"));
  const { on: commentsOn, hereCount } = useCommentView();
  const [focused] = useSetting(focusMode);
  const shown = (item: FooterItem): ReactNode => {
    switch (item) {
      case "pages":
        return status && (
          <span key={item} className="pane-footer-pages" aria-label="Page count" aria-live="polite">
            Section page {status.current} of {status.total}
          </span>
        );
      case "goal":
        return <Fragment key={item}>{goals}</Fragment>;
      case "words":
        if (words === undefined) return null;
        return (
          <span key={item} className="pane-footer-words" title={characters === undefined ? undefined : `${characters} ${characters === 1 ? "character" : "characters"}`}>
            {words.toLocaleString()} {words === 1 ? "word" : "words"}
          </span>
        );
      case "characters":
        if (words === undefined || characters === undefined) return null;
        return <span key={item}>{characters.toLocaleString()} {characters === 1 ? "character" : "characters"}</span>;
      case "selection":
        if (words === undefined) return null;
        return selected > 0 && <span key={item}>{selected.toLocaleString()} selected</span>;
      case "readingTime":
        if (words === undefined) return null;
        return words > 0 && <span key={item}>{Math.ceil(words / 250)} min read</span>;
      case "session":
        return sessionWords !== undefined && <span key={item}>{sessionWords.toLocaleString()} this session</span>;
    }
  };
  const list = items.map((item) => shown(item));
  // Comment view's own item, after the word count. Not one of the chosen items.
  if (side === "single" && commentsOn && hereCount) {
    const at = items.indexOf("words");
    list.splice(at < 0 ? list.length : at + 1, 0, <span key="comments">{hereCount === 1 ? "1 comment here" : `${hereCount.toLocaleString()} comments here`}</span>);
  }
  // Just before the word count, which .pane-footer-words holds at the far end: after it, the line would push it inward.
  if (paused) {
    const at = items.indexOf("words");
    list.splice(at < 0 ? list.length : at, 0, (
      <OverflowTip key="paused" label={PAUSED}>
        {/* A Tab stop, so that the tip can be had by key; not in Focus mode, where nothing but the writing asks for it. */}
        <span className="pane-footer-paused" tabIndex={focused ? undefined : 0}>{PAUSED}</span>
      </OverflowTip>
    ));
  }
  return (
    <footer className="pane-footer bar bar-compact bar-main work-column" data-side={side}>
      {list}
    </footer>
  );
}
