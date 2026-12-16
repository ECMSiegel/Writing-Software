import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Dropdown } from "../components/Dropdown";
import { watchScrollFade } from "../components/scrollFade";
import { Tabs } from "../components/Tabs";
import { ModalFrame } from "../app/ProjectDialogs";
import { DEFAULT_FONT, setInterfaceFont } from "../fonts/registry";
import { formatDate } from "../dates";
import type { Project } from "../model";
import type { WritingTemplate } from "../templates";
import { TemplatePicker } from "../research/TemplatePicker";
import type { ShortcutOverrides } from "../shortcuts/store";
import { defaultSidebarPreferences, readSidebarPreferences, writeSidebarPreferences } from "../sidebarPreferences";
import { UpdateBlock } from "../updates/UpdateBlock";
import { PALETTE_HELP, StorageSettings, ThemeSettings } from "./GeneralSettings";
import { SettingRow, drawsRow } from "./SettingRow";
import { focusByKey } from "../components/focusByKey";
import { ShortcutsSettings } from "./ShortcutsSettings";
import { appearance as appearanceSetting } from "./defs/appearance";
import { DateField } from "../components/controls/DateField";
import { RESET_LABELS } from "./defs/defaults";
import { allSettings, readSetting, resetSetting, useSetting, writeSetting, type SettingDef, type TabId } from "./store";
// Loads every file in ./defs, so the whole list exists in the running app.
import "./registry";
import "./settings-page.css";

const TABS: { id: TabId; label: string }[] = [
  { id: "general", label: "General" },
  { id: "appearance", label: "Appearance" },
  { id: "writing", label: "Writing" },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "goals", label: "Goals" },
  { id: "storage", label: "Storage" },
];
/** Tabs whose own blocks need an open project: with no project (the Projects-page dialog) such a tab
 *  shows only if it has rows that reach every project. A new tab that is all project-only goes here. */
const NEEDS_PROJECT = new Set<TabId>(["goals", "writing"]);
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
const RESET_ALL_KEEPS = new Set(["look.custom", "general.interfaceFont", "prose.ignore", "prose.projectIgnore", "newProject.defaults"]);
/** "Reset everything" keeps custom looks (saved things) and the ignored words and phrases (typed by the person). */
const EVERYTHING_KEEPS = new Set(["look.custom", "prose.ignore"]);
/** Sent after the sidebar's stored width and pin change, so an open sidebar reads them again. */
const SIDEBAR_PREFS_EVENT = "personal-word:sidebar-prefs-changed";
/** Writing ends with this group; its rows sit under three small headings, in this order. */
const THIS_DOCUMENT = "This document";
const DOCUMENT_PARTS = ["Type", "Page numbers and notes", "Contents"];
/** Blocks that are not plain rows, so a search can still send a person to them. */
const BLOCKS: { label: string; tab: TabId; reach: "app" | "project"; keywords: string[]; help?: string[]; needsProject?: true }[] = [
  { label: "Theme", reach: "app", tab: "appearance", keywords: ["appearance", "light", "dark", "system", "palette", "color", "colour"], help: [PALETTE_HELP] },
  { label: "Interface font", reach: "app", tab: "appearance", keywords: ["font", "typeface", "add font"] },
  { label: "Templates", reach: "app", tab: "writing", keywords: ["template", "new project"], needsProject: true },
  { label: "Bottom rows", reach: "project", tab: "appearance", keywords: ["read", "comments", "history", "hide"], needsProject: true },
  { label: "Keyboard shortcuts", reach: "app", tab: "shortcuts", keywords: ["keys", "chord", "keyboard"] },
  { label: "Goals", reach: "project", tab: "goals", keywords: ["word goal", "daily", "deadline"] },
  { label: "Storage location", reach: "app", tab: "storage", keywords: ["folder", "path", "where"] },
];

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
function byGroup(defs: SettingDef<unknown>[]): [string, SettingDef<unknown>[]][] {
  const out = new Map<string, SettingDef<unknown>[]>();
  for (const def of defs) out.set(def.group, [...(out.get(def.group) ?? []), def]);
  return [...out];
}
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
  const [resetNote, setResetNote] = useState("");
  const [askReset, setAskReset] = useState(false);
  const undo = useRef<(() => void) | null>(null);
  const needle = query.trim().toLowerCase();

  const resetAll = () => {
    // Only what Settings shows goes back to its default (not the hidden values, not file-button rows). Custom looks
    // and the saved new-project defaults are saved things, not rows' values: they stay.
    const defs = allSettings().filter(
      (def) => def.reach === "app" && !RESET_ALL_KEEPS.has(def.id) && !NOT_ROWS.has(def.id) && !def.buttonsOnly && drawsRow(def),
    );
    const before = defs.map((def) => [def, readSetting(def)] as const);
    const font = document.documentElement.style.getPropertyValue("--ui-font");
    for (const def of defs) resetSetting(def);
    setInterfaceFont(DEFAULT_FONT);
    undo.current = () => {
      for (const [def, value] of before) {
        if (value === null) resetSetting(def);
        else writeSetting(def, value);
      }
      if (font) setInterfaceFont(font);
      setResetNote("");
    };
    setResetNote(RESET_LABELS.allDone);
  };

  // Everything the app keeps as a setting (hidden values too) goes back, with the shortcuts; the look the person
  // made, and the writing, projects and templates, are not settings and stay. Undo brings all of it back.
  const resetEverything = () => {
    setAskReset(false);
    const defs = allSettings().filter((def) => def.reach === "app" && !EVERYTHING_KEEPS.has(def.id));
    const before = defs.map((def) => [def, readSetting(def)] as const);
    const font = document.documentElement.style.getPropertyValue("--ui-font");
    const priorShortcuts = shortcuts;
    // The sidebar's width and pin sit in the sidebar's own stored object (not a setting); the open sidebar is told.
    const priorSidebar = readSidebarPreferences(localStorage);
    for (const def of defs) resetSetting(def);
    setInterfaceFont(DEFAULT_FONT);
    onShortcuts({});
    const setSidebar = (width: number, pinned: boolean) => {
      writeSidebarPreferences(localStorage, { width, pinned });
      window.dispatchEvent(new Event(SIDEBAR_PREFS_EVENT));
    };
    setSidebar(defaultSidebarPreferences.width, defaultSidebarPreferences.pinned);
    undo.current = () => {
      for (const [def, value] of before) {
        if (value === null) resetSetting(def);
        else writeSetting(def, value);
      }
      if (font) setInterfaceFont(font);
      onShortcuts(priorShortcuts);
      setSidebar(priorSidebar.width, priorSidebar.pinned);
      setResetNote("");
    };
    setResetNote(RESET_LABELS.done);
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
              <span className="settings-label" aria-hidden="true" />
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

  // Every goal is this project's own: the same mark and Reset as the other rows.
  const formatLocalDay = (iso: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return match ? formatDate(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : iso;
  };
  const goalTrail = (atDefault: boolean, reset: () => void) => (
    <span className="row-trail cluster gap-3">
      <span className="settings-reach">This project</span>
      <button type="button" className="settings-text-action settings-reset" disabled={atDefault} onClick={reset}>Reset</button>
    </span>
  );
  const goals: ReactNode = project ? (
    <section className="settings-section stack gap-4">
      <h2>Goals</h2>
      <div className="settings-form stack gap-3">
        <div className="settings-field row gap-3"><span className="settings-label">Total word goal</span>
          <input type="number" min="1" step="1" aria-label="Total word goal" placeholder="Not set" value={project.goals?.totalWords ?? ""}
            onChange={(event) => onPatchGoal("totalWords", event.target.value)} />
          <span className="settings-unit row">words</span>
          {goalTrail(project.goals?.totalWords === undefined, () => onPatchGoal("totalWords", ""))}
        </div>
        <div className="settings-field row gap-3"><span className="settings-label">Daily word goal</span>
          <input type="number" min="1" step="1" aria-label="Daily word goal" placeholder="Not set" value={project.goals?.dailyWords ?? ""}
            onChange={(event) => onPatchGoal("dailyWords", event.target.value)} />
          <span className="settings-unit row">words</span>
          {goalTrail(project.goals?.dailyWords === undefined, () => onPatchGoal("dailyWords", ""))}
        </div>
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
          {goalTrail(goalScope === "manuscript", () => onPatchGoalPreference("scope", "manuscript"))}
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
          {goalTrail(goalMode === "local", () => onPatchGoalPreference("dayMode", "local"))}
        </div>
        <div className="settings-field row gap-3"><span className="settings-label">Deadline</span>
          <DateField label="Deadline" value={project.goals?.deadline ?? ""}
            set={(iso) => onPatchGoal("deadline", iso)} />
          {goalTrail(!project.goals?.deadline, () => onPatchGoal("deadline", ""))}
        </div>
      </div>
      <p className="settings-help">Current baseline: {baselineWords.toLocaleString()} words on {formatLocalDay(goalDay)}.</p>
    </section>
  ) : null;

  // After a tab's registered settings (grouped), the blocks only it has.
  const bespoke = (id: TabId): ReactNode => {
    switch (id) {
      case "general":
        return (
          <>
            <UpdateBlock />
            <section className="settings-section stack gap-4">
              <h2>Reset</h2>
              <div className="settings-field row gap-3">
                <span className="settings-label" aria-hidden="true" />
                <div className="settings-actions cluster gap-2">
                  <button type="button" className="settings-button" onClick={resetAll}>{RESET_LABELS.all}</button>
                  <button type="button" className="settings-button" onClick={() => setAskReset(true)}>{RESET_LABELS.everything}</button>
                </div>
              </div>
              {resetNote && (
                <p className="settings-status cluster gap-2" role="status">
                  {resetNote}
                  <button type="button" className="settings-text-action" onClick={() => undo.current?.()}>Undo</button>
                </p>
              )}
            </section>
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
        return goals;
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
            {id === "appearance" && entry[0] === "Sidebar" ? sidebarRows : null}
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
      {askReset && (
        <ModalFrame title={RESET_LABELS.title} onCancel={() => setAskReset(false)}>
          <p className="dialog-body">{RESET_LABELS.body}</p>
          <div className="dialog-actions cluster gap-4">
            <button type="button" onClick={() => setAskReset(false)}>{RESET_LABELS.cancel}</button>
            <button type="button" className="primary destructive" onClick={resetEverything}>{RESET_LABELS.confirm}</button>
          </div>
        </ModalFrame>
      )}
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
