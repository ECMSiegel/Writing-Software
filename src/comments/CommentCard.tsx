import { memo, useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { formatDate } from "../dates";
import { animatesNow } from "../inputMode";
import { play } from "../motion";
import "./comments.css";

/** What the buttons of a card do; made once by the layer, so a card is drawn again only for its own changes. */
export type CommentActions = {
  choose(id: string): void;
  tick(id: string, resolved: boolean): void;
  remove(id: string): void;
  /** New text of a draft or of a comment being edited; null opens Edit. */
  type(id: string, text: string | null): void;
  save(id: string): void;
  cancel(id: string): void;
  attach(id: string): void;
  /** Words are selected in the section that is being written in. */
  hasWords(): boolean;
};

export type CommentBodyProps = {
  id: string;
  mode: "view" | "edit" | "draft";
  /** What it says; in "edit" and "draft" what is typed. */
  text: string;
  createdAt: string;
  resolved: boolean;
  /** Its words, where the page cannot show them. */
  quote?: string;
  /** Why it does not stand beside its words. */
  line?: string;
  chosen: boolean;
  /** Offers "Attach to selection". */
  attach: boolean;
  act: CommentActions;
};

export const commentName = (quote: string) => (quote ? `Comment on “${quote}”` : "Comment on the whole section");

const onSelection = (changed: () => void) => {
  // After the editor has read the same event. In a split the keyboard's pane says whose words count: focus tells too.
  const later = () => setTimeout(changed);
  const events = ["selectionchange", "focusin"];
  for (const name of events) document.addEventListener(name, later);
  return () => events.forEach((name) => document.removeEventListener(name, later));
};

function Attach({ id, act }: Pick<CommentBodyProps, "id" | "act">) {
  const words = useSyncExternalStore(onSelection, act.hasWords);
  return (
    <button type="button" className="settings-text-action" disabled={!words} onMouseDown={(event) => event.preventDefault()} onClick={() => act.attach(id)}>
      Attach to selection
    </button>
  );
}

/** The inside of a card and of a row of the card for deleted sections: date and tick, text, its line, buttons. */
export function CommentBody({ id, mode, text, createdAt, resolved, quote, line, chosen, attach, act }: CommentBodyProps) {
  const actions = useRef<HTMLDivElement>(null);
  const writing = mode !== "view";
  const open = writing || chosen;
  useLayoutEffect(() => {
    if (chosen && actions.current && animatesNow())
      play(actions.current, [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0)" }], { speed: "base", easing: "out" });
  }, [chosen]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") act.cancel(id);
    else if (event.key === "Enter" && !event.shiftKey) act.save(id);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <>
      <div className="row">
        <span className="row-label comment-date">{formatDate(new Date(createdAt))}</span>
        {mode !== "draft" && (
          <span className="row-trail">
            <input type="checkbox" aria-label="Mark as done" checked={resolved} onChange={(event) => act.tick(id, event.currentTarget.checked)} />
          </span>
        )}
      </div>
      {writing
        ? <textarea className="text-box" rows={3} aria-label="Comment" value={text} onChange={(event) => act.type(id, event.currentTarget.value)} onKeyDown={onKeyDown} />
        : <p className="comment-text">{text}</p>}
      {quote && <p className="quiet-note">{`“${quote}”`}</p>}
      {line && <p className="quiet-note">{line}</p>}
      {open && (
        <div ref={actions} className="choice-actions">
          {writing ? (
            <>
              <button type="button" className="settings-text-action" disabled={!text.trim()} onClick={() => act.save(id)}>Save</button>
              <button type="button" className="settings-text-action" onClick={() => act.cancel(id)}>Cancel</button>
            </>
          ) : (
            <>
              <button type="button" className="settings-text-action" onClick={() => act.type(id, null)}>Edit</button>
              {/* Not a click on the card too: that would choose the comment that has just gone. */}
              <button type="button" className="text-danger" onClick={(event) => { event.stopPropagation(); act.remove(id); }}>Delete</button>
            </>
          )}
          {attach && <Attach id={id} act={act} />}
        </div>
      )}
    </>
  );
}

/** What makes a card or a row take the keyboard: a click or Enter on it chooses its comment. */
export const chooses = (id: string, chosen: boolean, act: CommentActions) => ({
  tabIndex: 0,
  "data-comment": id,
  "aria-current": chosen || undefined,
  onClick: () => act.choose(id),
  onKeyDown: (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.target !== event.currentTarget) return;
    event.preventDefault();
    act.choose(id);
  },
});

export type CommentCardProps = CommentBodyProps & {
  name: string;
  /** Its place in the column. `held`: it stays that far under the top of the pane. */
  top: number;
  held: boolean;
};

export const CommentCard = memo(function CommentCard({ name, top, held, ...body }: CommentCardProps) {
  const { id, chosen, resolved, mode, act } = body;
  return (
    <article
      className={"panel comment-card" + (held ? " is-held" : "") + (chosen ? " is-chosen" : "") + (resolved ? " is-done" : "")}
      aria-label={name}
      style={{ "--measured-top": `${top}px` } as CSSProperties}
      {...(mode === "draft" ? { "data-comment": id } : chooses(id, chosen, act))}
    >
      <CommentBody {...body} />
    </article>
  );
});

/** Draws each card once out of sight, at the column's width, and answers its height (K8.6). */
export function MeasureCards({ boxRef, cards }: { boxRef: RefObject<HTMLDivElement | null>; cards: CommentCardProps[] }) {
  return <div ref={boxRef} className="offscreen comment-measure" aria-hidden="true">{cards.map((card) => <CommentCard key={card.id} {...card} />)}</div>;
}
