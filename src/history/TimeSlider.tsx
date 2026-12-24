import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Project, Version } from "../model";
import { ReadDocument } from "../components/ReadDocument";
import { formatDate } from "../dates";
import { citationStyleOf } from "../research/citationStyle";
import { apaInput } from "../research/apa/input";
import { useApaFormatted } from "../research/apa/useApaFormatted";
import { apaInputKey } from "../research/apa/types";
import { inlineFor, numberNotes } from "./VersionPages";

/** The saved state closest in time to `at` (a time or a date). Needs at least one version. */
export function nearestVersion(versions: Version[], at: number | string | Date): Version {
  const target = new Date(at).getTime();
  let best = versions[0];
  for (const v of versions)
    if (Math.abs(new Date(v.createdAt).getTime() - target) < Math.abs(new Date(best.createdAt).getTime() - target)) best = v;
  return best;
}

/** Oldest first. `versions` come newest first and the stores keep whole seconds, so saves of one second need turning round. */
export function oldestFirst(versions: Version[]): Version[] {
  return [...versions].reverse().sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

const LOAD_DELAY = 150;
const PAGE_STEP = 5;

/** The save nearest a pointer: `left` and `width` are the rail's, `count` the number of saves. */
export function indexFromPointer(x: number, left: number, width: number, count: number): number {
  if (count < 2 || !(width > 0)) return 0;
  const ratio = Math.min(1, Math.max(0, (x - left) / width));
  return Math.round(ratio * (count - 1));
}

/** Where a key moves the slider, or null when the key is not one of its keys. */
export function stepIndex(index: number, key: string, count: number): number | null {
  const last = Math.max(0, count - 1);
  const to = (n: number) => Math.min(last, Math.max(0, n));
  switch (key) {
    case "ArrowLeft": case "ArrowDown": return to(index - 1);
    case "ArrowRight": case "ArrowUp": return to(index + 1);
    case "PageDown": return to(index - PAGE_STEP);
    case "PageUp": return to(index + PAGE_STEP);
    case "Home": return 0;
    case "End": return last;
    default: return null;
  }
}

/** The sections of one saved state, read-only, with its footnote numbers and (under APA) its in-text citations. */
function SavedStatePreview({ version }: { version: Project }) {
  const input = useMemo(() => (citationStyleOf(version.research) === "apa" ? apaInput(version) : undefined), [version]);
  const apa = useApaFormatted(input);
  const numbers = numberNotes(version);
  const inline = inlineFor(version, input && apa?.key === apaInputKey(input) ? apa : undefined);
  return (
    <>
      {version.order.map((id) => {
        const e = version.entries.find((x) => x.id === id);
        return e ? (
          <section key={e.id}>
            <h3>{e.title}</h3>
            <ReadDocument content={e.content} numbers={numbers} inline={inline} />
          </section>
        ) : null;
      })}
    </>
  );
}

/** A slider over the automatic saves, oldest to newest. Moving it shows that state read-only; nothing is opened or changed. */
export function TimeSlider({ versions, load, onRestore, onCompare }: {
  versions: Version[];
  load: (v: Version) => Promise<Project>;
  onRestore: (state: Project, name: string) => void;
  onCompare: (state: Project, name: string, createdAt: string) => void;
}) {
  const ordered = useMemo(() => oldestFirst(versions), [versions]);
  const [index, setIndex] = useState(ordered.length - 1);
  const [shown, setShown] = useState<{ id: string; name: string; state: Project } | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const request = useRef(0);
  const rail = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const at = ordered[Math.min(index, ordered.length - 1)];

  useEffect(() => { setIndex(ordered.length - 1); }, [ordered.length]);

  useEffect(() => {
    if (!at) return;
    const mine = ++request.current;
    setFailedId(null);
    const timer = window.setTimeout(() => {
      void load(at).then((state) => {
        if (mine !== request.current) return;
        setFailedId(null);
        setShown({ id: at.id, name: at.name, state });
      }, () => {
        if (mine === request.current) setFailedId(at.id);
      });
    }, LOAD_DELAY);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at?.id]);

  if (!at) return null;
  const count = ordered.length;
  const enabled = count > 1;
  const percent = count > 1 ? (index / (count - 1)) * 100 : 100;
  const pointTo = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = rail.current?.getBoundingClientRect();
    if (box) setIndex(indexFromPointer(event.clientX, box.left, box.width, count));
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!enabled || event.button !== 0) return;
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
    pointTo(event);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging.current) pointTo(event);
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!enabled || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = stepIndex(index, event.key, count);
    if (next === null) return;
    event.preventDefault();
    setIndex(next);
  };
  const state = shown && shown.id === at.id ? shown : null;
  return (
    <div className="time-slider stack gap-4">
      <div className="stack gap-2">
        <small id="time-slider-caption">Slide through your automatic saves</small>
        <div
          className="time-slider-control row"
          role="slider"
          aria-labelledby="time-slider-caption"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={count - 1}
          aria-valuenow={index}
          aria-valuetext={formatDate(new Date(at.createdAt), true)}
          aria-disabled={!enabled || undefined}
          tabIndex={enabled ? 0 : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onLostPointerCapture={() => { dragging.current = false; }}
          onKeyDown={onKeyDown}
        >
          <div className="time-slider-rail" ref={rail}>
            {count <= 60 && ordered.map((v, i) => (
              <span key={v.id} className="time-slider-tick" aria-hidden="true" style={{ left: `${count > 1 ? (i / (count - 1)) * 100 : 100}%` }} />
            ))}
            <span className="time-slider-thumb" aria-hidden="true" style={{ left: `${percent}%` }} />
          </div>
        </div>
      </div>
      <small className="time-slider-when">{formatDate(new Date(at.createdAt), true)}</small>
      <div className="time-slider-preview" aria-label="Read-only saved state" aria-live="polite">
        {state ? (
          <SavedStatePreview version={state.state} />
        ) : failedId === at.id ? (
          <p className="panel-help">Could not load this state</p>
        ) : (
          <p className="panel-help">Loading…</p>
        )}
      </div>
      <div className="row">
        <button disabled={!state} onClick={() => state && onCompare(state.state, state.name, at.createdAt)}>Compare</button>
        <button className="primary" disabled={!state} onClick={() => state && onRestore(state.state, state.name)}>Restore this</button>
      </div>
    </div>
  );
}
