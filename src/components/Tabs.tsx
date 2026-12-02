import { useId, useRef } from "react";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import "./tabs.css";
import "./scroll-fade.css";
import { useScrollFade } from "./scrollFade";

export type TabItem = { id: string; label: string };

/** A row of tabs: roving focus, the arrow keys, Home and End move and choose. The chosen tab is weight and colour. */
export function Tabs({
  tabs,
  value,
  onChange,
  label,
  className,
  panelRef,
  panelClassName,
  extra,
  children,
}: {
  tabs: TabItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  className?: string;
  /** The chosen tab's content element, for a caller that scrolls or fades it. */
  panelRef?: Ref<HTMLDivElement>;
  /** Extra classes for the chosen tab's content element. */
  panelClassName?: string;
  /** Something shown under the strip that is not a tab's content (a search's results). */
  extra?: ReactNode;
  /** The chosen tab's content. Left out, the tabs are not tied to a panel (a search shows its own). */
  children?: ReactNode;
}) {
  const prefix = useId();
  // The strip scrolls sideways below about 900 px; the cut side fades (scroll-fade, horizontal).
  const strip = useRef<HTMLDivElement>(null);
  useScrollFade(strip, "x");
  const panelled = children !== undefined;
  const hasChoice = tabs.some((tab) => tab.id === value);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : event.key === "ArrowRight"
            ? (at + 1) % buttons.length
            : event.key === "ArrowLeft"
              ? (at - 1 + buttons.length) % buttons.length
              : -1;
    if (next < 0) return;
    event.preventDefault();
    buttons[next].focus();
    // The strip scrolls when the tabs do not fit (850 px): bring the chosen tab, ring and all, into view.
    buttons[next].scrollIntoView({ block: "nearest", inline: "nearest" });
    onChange(tabs[next].id);
  };
  return (
    <div className="tabs-set stack gap-5">
      <div
        ref={strip}
        role="tablist"
        aria-label={label}
        className={`tabs bar bar-compact gap-2 flush-start${className ? ` ${className}` : ""}`}
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            className="row gap-0"
            id={`${prefix}-tab-${tab.id}`}
            aria-selected={tab.id === value}
            aria-controls={panelled ? `${prefix}-panel` : undefined}
            tabIndex={tab.id === value || (!hasChoice && index === 0) ? 0 : -1}
            data-label={tab.label}
            onClick={(event) => {
              // A clicked tab that is cut at the strip's edge scrolls fully into view, as a keyed one does.
              event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
              onChange(tab.id);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {panelled && (
        <div role="tabpanel" id={`${prefix}-panel`} aria-labelledby={`${prefix}-tab-${value}`} className={`tabs-panel${panelClassName ? ` ${panelClassName}` : ""}`} ref={panelRef}>
          {children}
        </div>
      )}
      {extra}
    </div>
  );
}
