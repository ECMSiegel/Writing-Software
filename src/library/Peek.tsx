import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { Popover } from "../components/Popover";
import { peekProject, type Peek as PeekData } from "../native/peek";
import "./peek.css";

export type { Peek as PeekData } from "../native/peek";

export function PeekContent({ data }: { data: PeekData }) {
  return (
    <div className="project-peek stack">
      <div className="peek-title" role="heading" aria-level={2}>
        {data.title}
      </div>
      {data.sections.length > 0 ? (
        <div className="peek-sections stack" role="list">
          {data.sections.map((section, index) => (
            <div
              className="peek-section row"
              role="listitem"
              key={`${index}:${section.title}`}
            >
              <span className="row-label">
                {section.title || "Untitled section"}
              </span>
              <span className="row-trail">
                {section.words} {section.words === 1 ? "word" : "words"}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="peek-empty">No sections yet</div>
      )}
      {data.opening && (
        <section className="peek-opening stack">
          <div role="heading" aria-level={3}>
            Opening
          </div>
          <div className="peek-opening-text">{data.opening}</div>
        </section>
      )}
    </div>
  );
}

/** A small, read-only window into a project. MY48 supplies the focused row's anchor and trigger. */
export function Peek({
  projectId,
  anchor,
  onClose,
}: {
  projectId: string;
  anchor: DOMRect;
  onClose: () => void;
}) {
  const anchorElement = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<PeekData | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(false);
    setData(null);
    peekProject(projectId)
      .then((result) => {
        if (current) setData(result);
      })
      .catch(() => {
        if (current) setError(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [projectId]);

  useEffect(() => {
    popup.current?.focus();
  }, []);

  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };
  const anchorStyle = {
    left: anchor.left,
    top: anchor.top,
    width: anchor.width,
    height: anchor.height,
  } as CSSProperties;

  return (
    <div ref={anchorElement} className="peek-anchor" style={anchorStyle}>
      <Popover
        open
        anchor={anchorElement}
        onDismiss={onClose}
        role="dialog"
        label={data ? `Peek at ${data.title}` : "Peek at project"}
        tabIndex={-1}
        className="project-peek-popover panel"
        ref={popup}
        onKeyDown={keyDown}
      >
        {loading ? (
          <div className="peek-state">Loading project…</div>
        ) : error ? (
          <div className="peek-state">Project preview is unavailable.</div>
        ) : data ? (
          <PeekContent data={data} />
        ) : null}
      </Popover>
    </div>
  );
}
