import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { watchScrollFade } from "../components/scrollFade";
import { Tabs } from "../components/Tabs";
import type { Project } from "../model";
import type { WritingTemplate } from "../templates";
import { TemplatePicker } from "../research/TemplatePicker";
import type { ShortcutOverrides } from "../shortcuts/store";
import { UpdateBlock } from "../updates/UpdateBlock";
import { StorageSettings, ThemeSettings } from "./GeneralSettings";
import { SettingRow, drawsRow } from "./SettingRow";
import { focusByKey } from "../components/focusByKey";
import { ShortcutsSettings } from "./ShortcutsSettings";
import { appearance as appearanceSetting } from "./defs/appearance";
import { allSettings, useSetting, type SettingDef, type TabId } from "./store";
import { byGroup } from "./layout";
import { BLOCKS, DOCUMENT_PARTS, NEEDS_PROJECT, NOT_ROWS, TABS, THIS_DOCUMENT } from "./pageConfig";
import { GoalsBlock } from "./GoalsBlock";
import { SidebarRowsBlock } from "./SidebarRowsBlock";
import { ResetBlock, ResetConfirm, useReset } from "./ResetBlock";
// Loads every file in ./defs, so the whole list exists in the running app.
import "./registry";
import "./settings-page.css";

// The tab last opened lasts for the window session; openSettingsTab also moves an open page.
let lastTab: TabId = "general";
/** The heading to scroll into view once the chosen tab has drawn. */
let landOn: string | null = null;
const listeners = new Set<() => void>();
/** Shows this tab the next time Settings is on screen (and now, if it is). */
export function openSettingsTab(id: TabId | "page" | "sidebar"): void {
  // The Page and Sidebar tabs are gone: a remembered or requested "page" lands on Writing > This document,
  // "sidebar" on Appearance > Sidebar.
  lastTab = id === "page" ? "writing" : id === "sidebar" ? "appearance" : id;
  landOn = id === "page" ? THIS_DOCUMENT : id === "sidebar" ? "Sidebar" : null;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

const rowsOf = (tab: TabId, project: Project | null) =>
  allSettings().filter(
    (def) => def.tab === tab && (def.reach === "app" || !!project) && !NOT_ROWS.has(def.id) && drawsRow(def),
  );
const tabShows = (tab: TabId, project: Project | null) => !!project || !NEEDS_PROJECT.has(tab) || rowsOf(tab, null).length > 0;
const rows = (defs: SettingDef<unknown>[], extra?: ReactNode) => (
  <div className="settings-form stack gap-3">
    {defs.map((def) => (
      <SettingRow key={def.id} def={def} />
    ))}
    {extra}
  </div>
);
/** "This document": the rows under their small headings. */
const documentRows = (defs: SettingDef<unknown>[]) => (
  <>
    {DOCUMENT_PARTS.map((part) => {
      const mine = defs.filter((def) => def.subgroup === part);
      return mine.length ? (
        <div className="stack gap-3" key={part}>
          <div role="heading" aria-level={3} className="settings-subheading">{part}</div>
          {rows(mine)}
        </div>
      ) : null;
    })}
    {rows(defs.filter((def) => !def.subgroup || !DOCUMENT_PARTS.includes(def.subgroup)))}
  </>
);

// Settings, in the Settings destination of an open project and (with no project) in the
// dialog the Projects page opens: the same tabs, minus the ones that need a project.
export default function SettingsPage({
  project,
  mutate,
  storagePath,
  onShowPath,
  shortcuts,
  onShortcuts,
  onRowHidden,
  goalScope,
  goalMode,
  goalDay,
  baselineWords,
  onPatchGoal,
  onPatchGoalPreference,
  customTemplates,
  onChooseTemplate,
  onSaveTemplate,
  onDeleteTemplate,
}: {
  project: Project | null;
  mutate: (change: (p: Project) => Project) => void;
  storagePath: string | null;
  onShowPath: (path: string) => void;
  shortcuts: ShortcutOverrides;
  onShortcuts: (next: ShortcutOverrides) => void;
  /** A bottom sidebar row was just hidden: leave it if it is on screen. */
  onRowHidden: (id: string) => void;
  goalScope: string;
  goalMode: string;
  goalDay: string;
  baselineWords: number;
  onPatchGoal: (key: "totalWords" | "dailyWords" | "deadline", value: string) => void;
  onPatchGoalPreference: (key: "scope" | "dayMode", value: string) => void;
  customTemplates: WritingTemplate[];
  onChooseTemplate: (id: string) => void;
  onSaveTemplate: () => void;
  onDeleteTemplate: (id: string) => void;
}) {
  const [appearance, setAppearance] = useSetting(appearanceSetting);
  const asked = useSyncExternalStore(subscribe, () => lastTab, () => lastTab);
  const tabs = TABS.filter((tab) => tabShows(tab.id, project));
  const tab = tabs.some((t) => t.id === asked) ? asked : tabs[0].id;
  const [query, setQuery] = useState("");
  const reset = useReset({ shortcuts, onShortcuts });
  const needle = query.trim().toLowerCase();

  // After a tab's registered settings (grouped), the blocks only it has.
  const bespoke = (id: TabId): ReactNode => {
    switch (id) {
      case "general":
        return (
          <>
            <UpdateBlock />
            <ResetBlock reset={reset} />
          </>
        );
      case "writing":
        return project ? (
          <TemplatePicker
            onChoose={(template) => onChooseTemplate(template.id)}
            customTemplates={customTemplates}
            onSaveCurrent={onSaveTemplate}
            onDeleteCustom={onDeleteTemplate}
          />
        ) : null;
      case "shortcuts":
        return (
          <section className="settings-section stack gap-4">
            <ShortcutsSettings overrides={shortcuts} onChange={onShortcuts} />
          </section>
        );
      case "goals":
        return (
          <GoalsBlock
            project={project}
            goalScope={goalScope}
            goalMode={goalMode}
            goalDay={goalDay}
            baselineWords={baselineWords}
            onPatchGoal={onPatchGoal}
            onPatchGoalPreference={onPatchGoalPreference}
          />
        );
      case "storage":
        return <StorageSettings storagePath={storagePath} onShowPath={onShowPath} />;
    }
  };

  const content = (id: TabId): ReactNode => {
    const groups = byGroup(rowsOf(id, project));
    const section = ([group, defs]: [string, SettingDef<unknown>[]]) => (
      <section className="settings-section stack gap-4" key={group}>
        <h2>{group}</h2>
        {group === THIS_DOCUMENT
          ? documentRows(defs)
          : rows(defs, group === "Look" ? <ThemeSettings appearance={appearance} onAppearance={setAppearance} /> : undefined)}
      </section>
    );
    return (
      <>
        {groups.filter(([group]) => group !== THIS_DOCUMENT).map((entry) => (
          <Fragment key={entry[0]}>
            {section(entry)}
            {id === "appearance" && entry[0] === "Sidebar" ? (
              <SidebarRowsBlock project={project} mutate={mutate} onRowHidden={onRowHidden} />
            ) : null}
          </Fragment>
        ))}
        {bespoke(id)}
        {groups.filter(([group]) => group === THIS_DOCUMENT).map(section)}
      </>
    );
  };

  const found = useMemo(() => {
    if (!needle) return null;
    const has = (parts: string[]) => parts.some((part) => part.toLowerCase().includes(needle));
    const visible = (id: TabId) => tabs.some((t) => t.id === id);
    const label = (id: TabId) => TABS.find((t) => t.id === id)!.label;
    const settings = allSettings().filter(
      (def) => visible(def.tab) && (def.reach === "app" || !!project) && !NOT_ROWS.has(def.id) && drawsRow(def) && has([def.label, def.group, ...(def.keywords ?? []), ...(def.help ? [def.help] : [])]),
    );
    const blocks = BLOCKS.filter((b) => visible(b.tab) && (!b.needsProject || !!project) && has([b.label, ...b.keywords, ...(b.help ?? [])]));
    return tabs
      .map((t) => ({ tab: t, settings: settings.filter((d) => d.tab === t.id), blocks: blocks.filter((b) => b.tab === t.id), name: label(t.id) }))
      .filter((entry) => entry.settings.length || entry.blocks.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needle, project]);

  // The row (or block's tab) last used in the results: clearing the search returns to it.
  const lastUsed = useRef<{ tab: TabId; id?: string } | null>(null);
  const landRow = useRef<{ id: string; focus: boolean } | null>(null);
  const noteUse = (target: EventTarget) => {
    const el = target instanceof Element ? target : null;
    const row = el?.closest<HTMLElement>("[data-setting]");
    const block = el?.closest<HTMLElement>("[data-block-tab]");
    if (row) {
      const def = allSettings().find((d) => d.id === row.dataset.setting);
      if (def) lastUsed.current = { tab: def.tab, id: def.id };
    } else if (block) lastUsed.current = { tab: block.dataset.blockTab as TabId };
  };
  /** Leaves the search: the tab of the row last used opens and the row is scrolled into view (and focused, by Escape). */
  const leaveSearch = (focus: boolean) => {
    setQuery("");
    const used = lastUsed.current;
    if (!used) return;
    openSettingsTab(used.tab);
    landRow.current = used.id ? { id: used.id, focus } : null;
  };
  const search = (
    <input
      type="search"
      className="settings-search"
      aria-label="Search settings"
      placeholder="Search settings"
      value={query}
      onChange={(e) => {
        setQuery(e.target.value);
        if (e.target.value.trim() === "") leaveSearch(false);
      }}
      onKeyDown={(e) => {
        // Escape with words typed clears the field (Settings stays open); with the field empty it closes Settings as before.
        if (e.key !== "Escape" || query === "") return;
        e.preventDefault();
        e.stopPropagation();
        leaveSearch(true);
      }}
    />
  );
  // The panel that scrolls (the chosen tab's, or the search results) fades at a cut edge.
  const panel = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  // A request for "page" or "sidebar" scrolls to its new heading once the tab has drawn.
  useEffect(() => {
    if (!landOn || needle) return;
    const wanted = landOn;
    const heading = [...(panel.current?.querySelectorAll<HTMLElement>("h2") ?? [])].find((h) => h.textContent === wanted);
    if (!heading) return;
    landOn = null;
    heading.scrollIntoView({ block: "start" });
  }, [asked, needle, tab, project]);
  // Clearing the search lands on the row last used.
  useEffect(() => {
    const want = landRow.current;
    if (!want || needle) return;
    const row = panel.current?.querySelector<HTMLElement>(`[data-setting="${CSS.escape(want.id)}"]`);
    if (!row) return;
    landRow.current = null;
    row.scrollIntoView({ block: "nearest" });
    if (want.focus) focusByKey(row.querySelector<HTMLElement>("button, input, [tabindex]"));
  }, [asked, needle, tab, project]);
  useEffect(() => {
    const el = needle ? results.current : panel.current;
    return el ? watchScrollFade(el) : undefined;
  }, [needle, tab, project]);
  return (
    <div className="settings-page stack gap-4 project-settings">
      {reset.askReset && <ResetConfirm reset={reset} />}
      {search}
      <Tabs
        tabs={tabs}
        value={needle ? "" : tab}
        onChange={(id) => { setQuery(""); openSettingsTab(id as TabId); }}
        label="Settings tabs"
        className="settings-nav"
        panelRef={panel}
        panelClassName="row gap-0 flush-start flush-end"
        extra={needle ? (
          <div className="tabs-panel settings-panel stack row gap-0 flush-start flush-end" role="region" aria-label="Search results" ref={results} onFocusCapture={(e) => noteUse(e.target)} onPointerDownCapture={(e) => noteUse(e.target)}>
            {found && found.length === 0 && <p className="settings-help">No settings match.</p>}
            {found?.map((entry) => (
              <section className="settings-section stack gap-4" key={entry.tab.id}>
                <h2>{entry.name}</h2>
                <div className="settings-form stack gap-3">
                  {entry.settings.map((def) => <SettingRow key={def.id} def={def} showScope />)}
                  {entry.blocks.map((b) => (
                    <div className="row gap-3" key={b.label} data-block-tab={b.tab}>
                      <button
                        type="button"
                        className="settings-text-action"
                        onClick={() => { setQuery(""); openSettingsTab(b.tab); }}
                      >
                        {b.label}
                      </button>
                      <span className="settings-reach">{b.reach === "app" ? "All projects" : "This project"}</span>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : undefined}
      >
        {needle ? undefined : project ? (
          // The page's panel scrolls down to the footer: the stack's --space-5 gap before an empty end
          // mark keeps that space under the last control when scrolled to the end (the dialog has its own padding).
          <div className="stack gap-5">
            <div className="settings-panel stack gap-0">{content(tab)}</div>
            <span aria-hidden="true" />
          </div>
        ) : (
          <div className="settings-panel stack gap-5">{content(tab)}</div>
        )}
      </Tabs>
    </div>
  );
}
