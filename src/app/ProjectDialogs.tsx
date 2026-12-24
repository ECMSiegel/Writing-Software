import { useEffect, useLayoutEffect, useRef, useId, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { flushArrival } from "../editor/arrival";
import { focusMounted } from "../editor/restorePlace";
import { LogoMark } from "../components/LogoMark";
import "./modal-frame.css";

export type NameDialog = { title: string; label: string; value: string; quote?: string; confirm?: { label: string; busy: string }; action: (name: string) => Promise<void> | void };
export type ChoiceRow = { id: string; name: string; note?: string; actions: { label: string; run: () => void; disabled?: boolean; destructive?: boolean }[] };
export type ChoiceDialog = { title: string; body: string; list?: ChoiceRow[]; result?: string; actions: { label: string; run: () => Promise<void> | void; primary?: boolean; destructive?: boolean; keep?: boolean }[] };

/** The open dialogs, oldest first: with focus outside every dialog, Escape closes only the newest one. */
const openFrames: HTMLElement[] = [];
const frameListeners = new Set<() => void>();
/** Whether a dialog, the preview or Settings is open: each is a `ModalFrame`. */
export const frameOpen = (): boolean => openFrames.length > 0;
export function onFramesChange(listener: () => void): () => void {
  frameListeners.add(listener);
  return () => void frameListeners.delete(listener);
}
const framesChanged = () => frameListeners.forEach((listener) => listener());

/** Owns dialog focus only; project mutations and asynchronous state remain in App. The two large sizes,
 *  "grand" and "preview", have one header row: `lead`, the title, `aside`, then the X. `pinned` holds the window's
 *  top where the tallest one would start, so a short one does not sit lower. */
export function ModalFrame({ title, busy = false, size = "normal", focusClose = false, pinned = false, lead, aside, onCancel, children }: { title: string; busy?: boolean; size?: "normal" | "medium" | "wide" | "grand" | "preview"; focusClose?: boolean; pinned?: boolean; lead?: ReactNode; aside?: ReactNode; onCancel: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLElement | null>(document.activeElement as HTMLElement);
  const label = useId();
  // Opened while another dialog is open: drawn above it.
  const [over] = useState(() => openFrames.length > 0);
  useLayoutEffect(() => {
    const prior = previous.current;
    // First focus goes to the first control in the body; the X only when asked for or when nothing else can take it.
    const focus = (focusClose ? box.current?.querySelector<HTMLElement>(".dialog-close") : null)
      ?? box.current?.querySelector<HTMLElement>("input:not([disabled]), button:not([disabled]):not(.dialog-close), [tabindex='0']")
      ?? box.current?.querySelector<HTMLElement>(".dialog-close:not([disabled])");
    (focus ?? box.current)?.focus();
    const self = box.current;
    if (self) openFrames.push(self);
    framesChanged();
    return () => {
      if (self) openFrames.splice(openFrames.indexOf(self), 1);
      framesChanged();
      const text = (prior as { editor?: Editor } | null)?.editor;
      if (prior?.isConnected) text ? focusMounted(text) : prior.focus(); // the text: its caret and its view as they were
      queueMicrotask(flushArrival); // once the dialog has left the page: what was made behind it takes the keyboard
    };
  }, []);
  // The pressed button rests while the dialog is busy, and a resting button loses the focus to the page. If the dialog
  // is still here afterwards, the button gets it back, or the first control when that button is gone.
  const pressed = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (busy) {
      const at = document.activeElement;
      pressed.current = at?.matches(":disabled") && box.current?.contains(at) ? at : null;
    } else if (pressed.current && document.activeElement === document.body) {
      const back = pressed.current.isConnected ? pressed.current : box.current?.querySelector("button:not([disabled]):not(.dialog-close)");
      (back as HTMLElement | null)?.focus();
    }
  }, [busy]);
  // Escape must close the dialog even when focus has left it (a click on the backdrop drops focus to the page).
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || box.current?.contains(document.activeElement)) return;
      if (openFrames.at(-1) !== box.current) return;
      event.preventDefault();
      if (!busyRef.current) cancelRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const large = size === "grand" || size === "preview";
  const heading = <h2 id={label}>{title}</h2>;
  const close = <button type="button" className={large ? "dialog-close icon-grow slot flush-end" : "dialog-close icon-grow"} aria-label="Close" disabled={busy} onClick={onCancel}><X size={16} aria-hidden="true" /></button>;
  return <div className={`modal-backdrop${over ? " modal-over" : ""}${pinned ? " is-pinned" : ""}`}><div className={`dialog dialog-${size} stack gap-5`} ref={box} role="dialog" aria-modal="true" aria-labelledby={label} tabIndex={-1}
    onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!busy) onCancel(); }
      if (event.key !== "Tab") return;
      const controls = [...(box.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex='0']") ?? [])].filter((e) => e.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (!first) { event.preventDefault(); box.current?.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
    {/* The logo, small and in the muted grey, where the words "WRITING SOFTWARE" were (owner, 2026-12-07). */}
    <div className="eyebrow dialog-brand" role="img" aria-label="Writing Software"><LogoMark height={16} /></div>
    {large ? <div className="dialog-head">{lead}{heading}<div className="dialog-aside">{aside}</div>{close}</div> : heading}{children}
    {/* Last in the tab order, so Tab still starts on the dialog's own first control; drawn at the top right.
        The large sizes have it in their header row instead, so Tab goes through the header first, then the body. */}
    {!large && close}
  </div></div>;
}

/** The chosen words as the dialog shows them: white space collapsed, cut at 160 characters with a real ellipsis. */
function shownQuote(quote: string) {
  const text = quote.replace(/\s+/g, " ").trim();
  return "\u201C" + (text.length > 160 ? text.slice(0, 160) + "\u2026" : text) + "\u201D";
}

/** Rows of a choice: a name, one quiet line and its buttons, flush with the dialog's title. */
export function ChoiceList({ rows }: { rows: ChoiceRow[] }) {
  return <div className="choice-list stack gap-2" role="list">
    {rows.map((row) => <div key={row.id} className="choice-row" role="listitem">
      <div className="choice-text"><span>{row.name}</span>{row.note && <span className="quiet-note">{row.note}</span>}</div>
      <div className="choice-actions">{row.actions.map((a) => <button key={a.label} type="button" className={a.destructive ? "text-danger" : "settings-text-action"} disabled={a.disabled} onClick={a.run}>{a.label}</button>)}</div>
    </div>)}
  </div>;
}

/** The one line that says it did not work. It is always in the page, so that what is written into it is read out. */
export function DialogResult({ text }: { text: string }) {
  return <p role="status" className={`dialog-result ${text ? "quiet-note" : "visually-hidden"}`}>{text}</p>;
}

export function ProjectDialogs({ name, choice, busy, setName, setChoice, setBusy, run }: {
  name: NameDialog | null; choice: ChoiceDialog | null; busy: boolean;
  setName: (value: NameDialog | null) => void; setChoice: (value: ChoiceDialog | null) => void;
  setBusy: (value: boolean) => void; run: (action: () => Promise<void>) => Promise<void>;
}) {
  return <>
    {name && <ModalFrame key="name" title={name.title} busy={busy} onCancel={() => setName(null)}>
      <form className="stack gap-5" onSubmit={(e) => { e.preventDefault(); if (!name.value.trim() || busy) return; setBusy(true); void run(async () => { await name.action(name.value.trim()); setName(null); }).finally(() => setBusy(false)); }}>
        {name.quote?.trim() && <p className="panel-help">{shownQuote(name.quote)}</p>}
        <label className="stack gap-2">{name.label}<input value={name.value} onChange={(e) => setName({ ...name, value: e.target.value })} /></label>
        <div className="dialog-actions cluster gap-4"><button type="button" disabled={busy} onClick={() => setName(null)}>Cancel</button><button className="primary" type="submit" disabled={!name.value.trim() || busy}>{busy ? (name.confirm?.busy ?? "Saving…") : (name.confirm?.label ?? "Save")}</button></div>
      </form>
    </ModalFrame>}
    {choice && <ModalFrame key="choice" title={choice.title} busy={busy} onCancel={() => setChoice(null)}>
      <p className="dialog-body">{choice.body}</p>{choice.list && <ChoiceList rows={choice.list} />}<DialogResult text={choice.result ?? ""} /><div className="dialog-actions cluster gap-4"><button type="button" disabled={busy} onClick={() => setChoice(null)}>Cancel</button>
        {choice.actions.map((a) => <button key={a.label} type="button" className={a.primary ? "primary" + (a.destructive ? " destructive" : "") : ""} disabled={busy} onClick={() => { setBusy(true); void run(async () => { await a.run(); if (!a.keep) setChoice(null); }).finally(() => setBusy(false)); }}>{a.label}</button>)}
      </div>
    </ModalFrame>}
  </>;
}
