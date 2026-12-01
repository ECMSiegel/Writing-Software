import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Dropdown } from "../components/Dropdown";
import { watchScrollFade } from "../components/scrollFade";
import { Tabs } from "../components/Tabs";
import { ExportPanel } from "../export/ExportPanel";
import { BUILT_IN_FONTS, setInterfaceFont } from "../fonts/registry";
import type { Project } from "../model";
import { changedSettings, exportSettings } from "../research/documentSettingsDefaults";
import type { WritingTemplate } from "../templates";
import { TemplatePicker } from "../research/TemplatePicker";
import type { ShortcutOverrides } from "../shortcuts/store";
import { StorageSettings, ThemeSettings } from "./GeneralSettings";
import { SettingRow, drawsRow } from "./SettingRow";
import { ShortcutsSettings } from "./ShortcutsSettings";
import { appearance as appearanceSetting } from "./defs/appearance";
import { allSettings, readSetting, resetSetting, useSetting, writeSetting, type SettingDef, type TabId } from "./store";
// Loads every file in ./defs, so the whole list exists in the running app.
import "./registry";
import "./settings-page.css";

const TABS: { id: TabId; label: string }[] = [
  { id: "general", label: "General" },
  { id: "appearance", label: "Appearance" },
  { id: "writing", label: "Writing" },
  { id: "page", label: "Page" },
  { id: "sidebar", label: "Sidebar" },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "goals", label: "Goals" },
  { id: "storage", label: "Storage" },
];
/** Tabs whose own blocks need an open project: with no project (the Projects-page dialog) such a tab
 *  shows only if it has rows that reach every project. A new tab that is all project-only goes here. */
const NEEDS_PROJECT = new Set<TabId>(["page", "goals", "writing"]);
/** Declared in the list but not drawn as plain rows: they have their own block, or a decision still open with the owner.
 *  Focus mode and Prose check are toolbar states, like the rulers: showing them is the owner's call. */
const NOT_ROWS = new Set([
  "general.interfaceFont",
  "page.ruler.top",
  "page.ruler.side",
  "page.splitRatio",
  "page.asideWidth",
  "writing.focusMode",
  "writing.proseCheck",
]);
/** What "Reset all settings" leaves alone, besides every project's own settings: saved things, not settings
 *  (custom looks), and the interface font, which goes back by its own step. Add an id here to keep a setting. */
const RESET_ALL_KEEPS = new Set(["look.custom", "general.interfaceFont"]);
/** Blocks that are not plain rows, so a search can still send a person to them. */
const BLOCKS: { label: string; tab: TabId; keywords: string[]; needsProject?: true }[] = [
  { label: "Theme", tab: "appearance", keywords: ["appearance", "light", "dark", "system", "palette", "color", "colour"] },
  { label: "Interface font", tab: "appearance", keywords: ["font", "typeface", "add font"] },
  { label: "Templates", tab: "writing", keywords: ["template", "new project"], needsProject: true },
  { label: "Export document", tab: "page", keywords: ["export", "pdf", "docx", "margin", "footnotes", "typeface", "line spacing"] },
  { label: "Bottom rows", tab: "sidebar", keywords: ["read", "comments", "history", "hide"], needsProject: true },
  { label: "Keyboard shortcuts", tab: "shortcuts", keywords: ["keys", "chord", "keyboard"] },
  { label: "Goals", tab: "goals", keywords: ["word goal", "daily", "deadline"] },
  { label: "Storage location", tab: "storage", keywords: ["folder", "path", "where"] },
];

// The tab last opened lasts for the window session; openSettingsTab also moves an open page.
let lastTab: TabId = "general";
const listeners = new Set<() => void>();
/** Shows this tab the next time Settings is on screen (and now, if it is). */
export function openSettingsTab(id: TabId): void {
  lastTab = id;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

const rowsOf = (tab: TabId, project: Project | null) =>
  allSettings().filter(
    (def) => def.tab === tab && (def.reach === "app" || !!project) && !NOT_ROWS.has(def.id) && drawsRow(def),
  );
const tabShows = (tab: TabId, project: Project | null) => !!project || !NEEDS_PROJECT.has(tab) || rowsOf(tab, null).length > 0;
function byGroup(defs: SettingDef<unknown>[]): [string, SettingDef<unknown>[]][] {
  const out = new Map<string, SettingDef<unknown>[]>();
  for (const def of defs) out.set(def.group, [...(out.get(def.group) ?? []), def]);
  return [...out];
}
const rows = (defs: SettingDef<unknown>[]) => (
  <div className="settings-form stack gap-3">
    {defs.map((def) => (
      <SettingRow key={def.id} def={def} />
    ))}
  </div>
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
  const [resetNote, setResetNote] = useState("");
  const undo = useRef<(() => void) | null>(null);
  const needle = query.trim().toLowerCase();

  const resetAll = () => {
    // Every app setting goes back to its default. Custom looks are saved things, not settings: they stay.
    const defs = allSettings().filter((def) => def.reach === "app" && !RESET_ALL_KEEPS.has(def.id));
    const before = defs.map((def) => [def, readSetting(def)] as const);
    const font = document.documentElement.style.getPropertyValue("--ui-font");
    for (const def of defs) resetSetting(def);
    setInterfaceFont(BUILT_IN_FONTS[0]!.stack);
    undo.current = () => {
      for (const [def, value] of before) {
        if (value === null) resetSetting(def);
        else writeSetting(def, value);
      }
      if (font) setInterfaceFont(font);
      setResetNote("");
    };
    setResetNote("All settings reset. Your custom looks and every project's own settings were kept.");
  };

  const sidebarRows: ReactNode = project ? (
    <section className="settings-section stack gap-4">
      <h2>Bottom rows</h2>
      <div className="settings-form stack gap-3">
        {([ ["read", "Show Read manuscript"], ["comments", "Show Comments"], ["history", "Show Snapshots & history"] ] as const).map(([id, label]) => {
          const shown = !(project.sidebarHidden ?? []).includes(id);
          const setShown = (on: boolean) => {
            const hidden = new Set(project.sidebarHidden ?? []);
            if (on) hidden.delete(id);
            else hidden.add(id);
            const next = ["read", "comments", "history"].filter((group) => hidden.has(group));
            mutate((p) => ({ ...p, sidebarHidden: next }));
            if (!on) onRowHidden(id);
          };
          return (
            <div className="settings-row row gap-3" key={id}>
              <label className="settings-check cluster gap-2">
                <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
                {label}
              </label>
              <span className="row-trail cluster gap-3">
                <span className="settings-reach">This project</span>
                <button type="button" className="settings-text-action settings-reset" disabled={shown} onClick={() => setShown(true)}>
                  Reset
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  ) : null;

  const goals: ReactNode = project ? (
    <section className="settings-section stack gap-4">
      <h2>Goals</h2>
      <div className="settings-form stack gap-3">
        <label className="settings-field row gap-3"><span className="settings-label">Total word goal</span>
          <input type="number" min="1" step="1" value={project.goals?.totalWords ?? ""}
            onChange={(event) => onPatchGoal("totalWords", event.target.value)} />
        </label>
        <label className="settings-field row gap-3"><span className="settings-label">Daily word goal</span>
          <input type="number" min="1" step="1" value={project.goals?.dailyWords ?? ""}
            onChange={(event) => onPatchGoal("dailyWords", event.target.value)} />
        </label>
        <div className="settings-field row gap-3">
          <span className="settings-label">Goal scope</span>
          <Dropdown
            label="Goal scope"
            value={goalScope}
            options={[
              { value: "manuscript", label: "Manuscript" },
              { value: "manuscript-and-fragments", label: "Manuscript and fragments" },
            ]}
            onChange={(value) => onPatchGoalPreference("scope", value)}
          />
        </div>
        <div className="settings-field row gap-3">
          <span className="settings-label">Goal day</span>
          <Dropdown
            label="Goal day"
            value={goalMode}
            options={[
              { value: "local", label: "Local day" },
              { value: "utc", label: "UTC day" },
            ]}
            onChange={(value) => onPatchGoalPreference("dayMode", value)}
          />
        </div>
        <label className="settings-field row gap-3"><span className="settings-label">Deadline</span>
          <input type="date" value={project.goals?.deadline ?? ""}
            onChange={(event) => onPatchGoal("deadline", event.target.value)} />
        </label>
      </div>
      <p className="settings-help">Current baseline: {baselineWords.toLocaleString()} words on {goalDay}.</p>
    </section>
  ) : null;

  const exportForm: ReactNode = project ? (
    <ExportPanel
      project={project}
      onSettingsChange={(documentSettings) =>
        mutate((p) => ({
          ...p,
          documentSettings: {
            ...p.documentSettings,
            ...changedSettings(exportSettings(p.documentSettings), documentSettings),
          },
          pageLayout: p.pageLayout
            ? { ...p.pageLayout, margin: documentSettings.marginInches * 96 }
            : p.pageLayout,
        }))
      }
    />
  ) : null;

  // After a tab's registered settings (grouped), the blocks only it has.
  const bespoke = (id: TabId): ReactNode => {
    switch (id) {
      case "general":
        return (
          <section className="settings-section stack gap-4">
            <h2>Reset</h2>
            <div className="settings-actions cluster gap-2">
              <button type="button" className="settings-button" onClick={resetAll}>Reset all settings</button>
            </div>
            {resetNote && (
              <p className="settings-status cluster gap-2" role="status">
                {resetNote}
                <button type="button" className="settings-text-action" onClick={() => undo.current?.()}>Undo</button>
              </p>
            )}
          </section>
        );
      case "appearance":
        return <ThemeSettings appearance={appearance} onAppearance={setAppearance} />;
      case "writing":
        return project ? (
          <TemplatePicker
            onChoose={(template) => onChooseTemplate(template.id)}
            customTemplates={customTemplates}
            onSaveCurrent={onSaveTemplate}
            onDeleteCustom={onDeleteTemplate}
          />
        ) : null;
      case "page":
        return exportForm;
      case "sidebar":
        return sidebarRows;
      case "shortcuts":
        return (
          <section className="settings-section stack gap-4">
            <ShortcutsSettings overrides={shortcuts} onChange={onShortcuts} />
          </section>
        );
      case "goals":
        return goals;
      case "storage":
        return <StorageSettings storagePath={storagePath} onShowPath={onShowPath} />;
    }
  };

  const content = (id: TabId): ReactNode => (
    <>
      {byGroup(rowsOf(id, project)).map(([group, defs]) => (
        <section className="settings-section stack gap-4" key={group}>
          <h2>{group}</h2>
          {rows(defs)}
        </section>
      ))}
      {bespoke(id)}
    </>
  );

  const found = useMemo(() => {
    if (!needle) return null;
    const has = (parts: string[]) => parts.some((part) => part.toLowerCase().includes(needle));
    const visible = (id: TabId) => tabs.some((t) => t.id === id);
    const label = (id: TabId) => TABS.find((t) => t.id === id)!.label;
    const settings = allSettings().filter(
      (def) => visible(def.tab) && (def.reach === "app" || !!project) && !NOT_ROWS.has(def.id) && drawsRow(def) && has([def.label, def.group, ...(def.keywords ?? [])]),
    );
    const blocks = BLOCKS.filter((b) => visible(b.tab) && (!b.needsProject || !!project) && has([b.label, ...b.keywords]));
    return tabs
      .map((t) => ({ tab: t, settings: settings.filter((d) => d.tab === t.id), blocks: blocks.filter((b) => b.tab === t.id), name: label(t.id) }))
      .filter((entry) => entry.settings.length || entry.blocks.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needle, project]);

  const heading = project ? <h1>Project settings</h1> : null;
  const search = (
    <input
      type="search"
      className="settings-search"
      aria-label="Search settings"
      placeholder="Search settings"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
    />
  );
  // The panel that scrolls (the chosen tab's, or the search results) fades at a cut edge.
  const panel = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = needle ? results.current : panel.current;
    return el ? watchScrollFade(el) : undefined;
  }, [needle, tab, project]);
  return (
    <div className={`settings-page stack gap-4${project ? " project-settings" : ""}`}>
      {heading}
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
          <div className="tabs-panel settings-panel stack row gap-0 flush-start flush-end" role="region" aria-label="Search results" ref={results}>
            {found && found.length === 0 && <p className="settings-help">No settings match.</p>}
            {found?.map((entry) => (
              <section className="settings-section stack gap-4" key={entry.tab.id}>
                <h2>{entry.name}</h2>
                <div className="settings-form stack gap-3">
                  {entry.settings.map((def) => <SettingRow key={def.id} def={def} />)}
                  {entry.blocks.map((b) => (
                    <button
                      key={b.label}
                      type="button"
                      className="settings-text-action"
                      onClick={() => { setQuery(""); openSettingsTab(b.tab); }}
                    >
                      {b.label}
                    </button>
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
