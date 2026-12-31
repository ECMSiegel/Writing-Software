import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { frameOpen, onFramesChange } from "../app/ProjectDialogs";
import { animatesNow } from "../inputMode";
import { keyboard, onKeyboard } from "../keyboardViewport";
import { usePresence } from "../motion";
import Notice from "./Notice";
import { current, finishNotice, isUndo, stay, subscribe } from "./noticeQueue";

/** The app's one place for a notice. While a dialog, the preview or Settings covers the page, or an on-screen keyboard
 *  leaves no room for one beside the toolbar and what is being typed, none is drawn and so none is counted down: the
 *  queue keeps it, and it starts again, whole, when that is over. An error of saving is no notice (app/ErrorBanner.tsx). */
export default function NoticeSlot({ style }: { style?: CSSProperties }) {
  const covered = useSyncExternalStore(onFramesChange, frameOpen);
  const typing = useSyncExternalStore(onKeyboard, () => keyboard > 0);
  return covered || typing ? null : <Shown style={style} />;
}

function Shown({ style }: { style?: CSSProperties }) {
  const head = useSyncExternalStore(subscribe, current);
  const lingerMs = useSyncExternalStore(subscribe, stay);
  // The one drawn: it stays, fading out, after the queue has moved on.
  const [shown, setShown] = useState(head);
  const box = useRef<HTMLDivElement>(null);
  const moves = useRef(false);
  // An undo notice for an undo notice changes in place; any other waits for the one drawn to leave.
  if (shown && head && head !== shown && isUndo(shown) && isUndo(head)) setShown(head);
  const open = !!head && head === shown;
  const { mounted, closing } = usePresence(open, box, { opacity: 0 }, {
    showSpeed: "fast", hideSpeed: "fast", showEasing: "out", hideEasing: "in",
    // Asked when it appears, and held: a time running out has no pointer of its own to answer with.
    animate: () => (open ? (moves.current = animatesNow()) : moves.current),
  });
  useLayoutEffect(() => {
    if (!mounted && shown !== head) setShown(head);
  }, [mounted, shown, head]);
  // On its way out nothing in it can be pressed.
  useLayoutEffect(() => void box.current?.toggleAttribute("inert", closing), [closing, mounted]);
  if (!mounted || !shown) return null;
  const { id, text, action } = shown;
  return (
    <Notice
      boxRef={box}
      turn={id}
      text={text}
      lingerMs={lingerMs}
      action={action && { label: action.label, run: () => { action.run(); finishNotice(id); } }}
      style={style}
      // Pushed aside by an answer it is still in the queue: its old time must not end it while it fades.
      onDismiss={() => { if (open) finishNotice(id); }}
    />
  );
}
