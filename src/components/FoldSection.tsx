// The app's one folding section: Document setup, Settings and Research all use it.
import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

/** The stored folds under `key`, true meaning folded. Missing, unreadable or blocked storage gives none. */
export function readFoldMap(store: Pick<Storage, "getItem">, key: string): Record<string, boolean> {
  try {
    const raw: unknown = JSON.parse(store.getItem(key) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter((pair): pair is [string, boolean] => typeof pair[1] === "boolean"));
  } catch {
    return {};
  }
}

export function writeFoldMap(store: Pick<Storage, "setItem">, key: string, map: Record<string, boolean>): void {
  try {
    store.setItem(key, JSON.stringify(map));
  } catch {
    // Storage can be unavailable; the folds still work until the app is quit.
  }
}

/** The one memory of folds. Each surface calls it once, with its own key. */
export function useFoldMap(key: string, defaults: Record<string, boolean> = {}) {
  const [folded, setFolded] = useState<Record<string, boolean>>(() => {
    // Reaching for localStorage can itself throw (and it does not exist where tests draw markup).
    try {
      return { ...defaults, ...readFoldMap(localStorage, key) };
    } catch {
      return { ...defaults };
    }
  });
  const change = (next: (current: Record<string, boolean>) => Record<string, boolean>) => {
    setFolded((current) => {
      const map = next(current);
      if (map !== current) {
        try {
          writeFoldMap(localStorage, key, map);
        } catch {
          // As above.
        }
      }
      return map;
    });
  };
  const toggle = (id: string) => change((current) => ({ ...current, [id]: !current[id] }));
  const unfold = (id: string) => change((current) => (current[id] ? { ...current, [id]: false } : current));
  return { folded, toggle, unfold };
}

export function FoldSection({ id, title, open, onOpenChange, headingLevel = 3, railId, action, children }: {
  id: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  headingLevel?: 2 | 3;
  /** Gives the heading a line of its own on Research's rail. */
  railId?: string;
  /** A button at the end of the heading's row; it stays when the section is folded. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const heading = (
    <Heading data-research-row={railId} data-research-title={railId && title}>
      <button type="button" className="fold-row" id={`${id}-heading`} aria-expanded={open} aria-controls={`${id}-body`} onClick={() => onOpenChange(!open)}>
        <span className="fold-title">{title}</span>
        <ChevronDown size={14} className="group-chevron" data-collapsed={open ? undefined : "true"} />
      </button>
    </Heading>
  );
  return (
    <div className="fold-section stack" data-fold={id}>
      {action ? <div className="fold-head">{heading}{action}</div> : heading}
      {/* No class here: an author `display` would beat `hidden` and leave folded controls in the Tab order. */}
      <div id={`${id}-body`} role="region" aria-labelledby={`${id}-heading`} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
