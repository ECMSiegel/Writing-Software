import { useEffect, useRef, type CSSProperties } from "react";
import { X } from "lucide-react";

export type NoticeAction = { label: string; run: () => void };
type NoticeProps = {
  text: string;
  action?: NoticeAction;
  style?: CSSProperties;
  onDismiss: () => void;
};

export default function Notice({ text, action, style, onDismiss }: NoticeProps) {
  const dismiss = useRef(onDismiss);
  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss.current(), action ? 10_000 : 6_000);
    return () => window.clearTimeout(timer);
  }, [!!action, text]);

  return (
    <div className="notice" role="status" style={style}>
      <span>{text}</span>
      {action && <button onClick={action.run}>{action.label}</button>}
      <button aria-label="Dismiss notification" onClick={onDismiss}>
        <X size={16} />
      </button>
    </div>
  );
}
