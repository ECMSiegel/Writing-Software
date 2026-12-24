import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { FoldSection, useFoldMap } from "../components/FoldSection";
import { watchScrollFade } from "../components/scrollFade";
import { Tabs } from "../components/Tabs";
import type { Project } from "../model";
import type { WritingTemplate } from "../templates";
import { MyTemplates } from "./MyTemplates";
import type { ShortcutOverrides } from "../shortcuts/store";
import { UpdateBlock } from "../updates/UpdateBlock";
import { StorageSettings, ThemeSettings } from "./GeneralSettings";
import { SettingRow, drawsRow } from "./SettingRow";
import { focusByKey } from "../components/focusByKey";
import { ShortcutsSettings } from "./ShortcutsSettings";
import { appearance as appearanceSetting } from "./defs/appearance";
import { allSettings, useSetting, type SettingDef, type TabId } from "./store";
import { byGroup, groupKey } from "./layout";
import { BLOCKS, DOCUMENT_PARTS, NEEDS_PROJECT, NOT_ROWS, TABS, THIS_DOCUMENT } from "./pageConfig";
import { GoalsBlock } from "./GoalsBlock";
import { SidebarRowsBlock } from "./SidebarRowsBlock";
import { ResetBlock, ResetConfirm, useReset } from "./ResetBlock";
// Loads every file in ./defs, so the whole list exists in the running app.
import "./registry";
import "./settings-page.css";
import { SettingsWindow } from "./SettingsDialog";
import { useOptionalAppContext } from "../actions/context";
import { getAction, runAction } from "../actions/registry";
import { rankSettings, type Result } from "./search";

// The tab last opened lasts for the window session; openSettingsTab also moves an open page.
let lastTab: TabId = "general";
/** The heading to scroll into view once the chosen tab has drawn. */
let landOn: string | null = null;
/** That heading also takes keyboard focus (a link in the search results pressed by key). */
let landFocus = false;
const listeners = new Set<() => void>();
/** Shows this tab the next time Settings is on screen (and now, if it is). */
export function openSettingsTab(id: TabId | "page" | "sidebar"): void {
  // The Page and Sidebar tabs are gone: a remembered or requested "page" lands on Writing > This document,
  // "sidebar" on Appearance > Sidebar.
  lastTab = id === "page" ? "writing" : id === "sidebar" ? "appearance" : id;
  landOn = id === "page" ? THIS_DOCUMENT : id === "sidebar" ? "Sidebar" : null;
  landFocus = false;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

const rowsOf = (tab: TabId, project: Project | null) =>
  allSettings().filter(
    (def) => def.tab === tab && (def.reach === "app" || !!project) && !NOT_ROWS.has(def.id) && drawsRow(def),
  );
const tabShows = (tab: TabId, project: Project | null) => !!project || !NEEDS_PROJECT.has(tab) || rowsOf(tab, null).length > 0;
/** Toggles are tick rows, and each run of them is one list. */
const settingRows = (defs: SettingDef<unknown>[], showScope?: boolean, more?: ReactNode) => {
  const runs: SettingDef<unknown>[][] = [];
  for (const def of defs) {
    const last = runs.at(-1);
    if (def.control.kind === "toggle" && last?.[0].control.kind === "toggle") last.push(def);
    else runs.push([def]);
  }
  return runs.map((run) => {
    const drawn = run.map((def) => <SettingRow key={def.id} def={def} showScope={showScope} />);
    // `more` are tick rows that join the last list.
    return run[0].control.kind === "toggle" ? <div className="stack gap-0" role="list" key={run[0].id}>{drawn}{run === runs.at(-1) && more}</div> : drawn[0];
  });
};
const rows = (defs: SettingDef<unknown>[], before?: ReactNode, more?: ReactNode) => (
  <div className="settings-form stack gap-1">
    {before}
    {settingRows(defs, undefined, more)}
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

/** A block whose name in the search results is not the name of the group it stands in. */
const BLOCK_GROUPS: Record<string, string> = { "Interface font": "Font and size", "Storage location": "Storage", "Sidebar rows": "Sidebar" };

const Folds = createContext<ReturnType<typeof useFoldMap> | null>(null);

/** J2: .columns-2 (layout.css) wraps into its second column at the height set here: the least the taller column can
 *  be with the groups kept in their order. Computed heights, which no transform on the window changes. Set at once,
 *  then again, before the frame is painted, whenever a group changes height (the window's width, the text size). */
function balanceColumns(box: HTMLElement) {
  const balance = () => {
    const heights = Array.from(box.children, (group) => parseFloat(getComputedStyle(group).height));
    const all = heights.reduce((sum, height) => sum + height, 0);
    let first = 0;
    const least = heights.reduce((best, height) => Math.min(best, Math.max((first += height), all - first)), all);
    // A pixel to spare: a box a fraction short would start a third column.
    box.style.setProperty("--measured-height", `${Math.ceil(least) + 1}px`);
  };
  balance();
  const sizes = new ResizeObserver(balance);
  for (const group of box.children) sizes.observe(group);
  return () => sizes.disconnect();
}

/** One group of a tab: its name folds it, and Settings remembers that. The id is "<tab>:<group>". */
function SettingsGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const folds = useContext(Folds)!;
  // A space in an id would break the names of the heading and its region for a screen reader.
  const fold = id.replace(/\s+/g, "-");
  const toggle = () => {
    flushSync(() => folds.toggle(id));
    // The columns have balanced again, which can carry the pressed name out of view: scroll just enough to show it. Not
    // scrollIntoView, which also moves a name in view down past the panel's scroll-padding, away from the pointer.
    const heading = document.getElementById(`${fold}-heading`)!;
    const scroller = heading.closest(".tabs-panel")!;
    const [at, view] = [heading.getBoundingClientRect(), scroller.getBoundingClientRect()];
    scroller.scrollTop += Math.min(at.top - view.top, 0) || Math.max(at.bottom - view.bottom, 0);
  };
  return (
    <section className="settings-section stack gap-4" data-group={id}>
      <FoldSection id={fold} title={title} headingLevel={2} open={!folds.folded[id]} onOpenChange={toggle}>
        <div className="stack gap-4">{children}</div>
      </FoldSection>
    </section>
  );
}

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
  goalDay,
  baselineWords,
  onPatchGoal,
  onPatchGoalPreference,
  customTemplates,
  onSaveTemplate,
  onDeleteTemplate,
}: {
  project: Project | null;
  mutate: (change: (p: Project) => Project) => void;
  storagePath: string | null;
  onShowPath: (path: string) => void;
  shortcuts: ShortcutOverrides;
  onShortcuts: (next: ShortcutOverrides) => void;
  /** A sidebar row was just hidden: leave it if it is on screen. */
  onRowHidden: (id: string) => void;
  goalScope: string;
  goalDay: string;
  baselineWords: number;
  onPatchGoal: (key: "totalWords" | "dailyWords" | "deadline", value: string) => void;
  onPatchGoalPreference: (key: "scope" | "dayMode", value: string) => void;
  customTemplates: WritingTemplate[];
  onSaveTemplate: () => void;
  onDeleteTemplate: (id: string) => void;
}) {
  const [appearance, setAppearance] = useSetting(appearanceSetting);
  const asked = useSyncExternalStore(subscribe, () => lastTab, () => lastTab);
  const tabs = TABS.filter((tab) => tabShows(tab.id, project));
  const tab = tabs.some((t) => t.id === asked) ? asked : tabs[0].id;
  const [query, setQuery] = useState("");
  const reset = useReset({ shortcuts, onShortcuts });
  const folds = useFoldMap("personal-word.settingsFolded");
  const needle = query.trim().toLowerCase();

  // After a tab's registered settings (grouped), the blocks only it has.
  const bespoke = (id: TabId): ReactNode => {
    switch (id) {
      case "general":
        return (
          <>
            <SettingsGroup id="general:Updates" title="Updates">
              <UpdateBlock />
            </SettingsGroup>
            <SettingsGroup id="general:Reset" title="Reset">
              <ResetBlock reset={reset} />
            </SettingsGroup>
          </>
        );
      case "shortcuts":
        return (
          <section className="settings-section stack gap-4">
            <ShortcutsSettings overrides={shortcuts} onChange={onShortcuts} />
          </section>
        );
      case "goals":
        return project ? (
          <SettingsGroup id="goals:Goals" title="Goals">
            <GoalsBlock
              project={project}
              goalScope={goalScope}
              goalDay={goalDay}
              baselineWords={baselineWords}
              onPatchGoal={onPatchGoal}
              onPatchGoalPreference={onPatchGoalPreference}
            />
          </SettingsGroup>
        ) : null;
      case "storage":
        return (
          <SettingsGroup id="storage:Storage" title="Storage">
            <StorageSettings storagePath={storagePath} onShowPath={onShowPath} />
          </SettingsGroup>
        );
    }
  };

  const myTemplates = <MyTemplates templates={customTemplates} onSave={project ? onSaveTemplate : undefined} onDelete={onDeleteTemplate} />;

  const content = (id: TabId): ReactNode => {
    const groups = byGroup(rowsOf(id, project));
    const section = ([group, defs]: [string, SettingDef<unknown>[]]) => {
      const part = group === "Theme" ? "theme" : group === "Font and size" ? "font" : null;
      const ticks = groupKey(defs[0]) === "appearance:Sidebar" ? <SidebarRowsBlock project={project} mutate={mutate} onRowHidden={onRowHidden} /> : null;
      return (
        <SettingsGroup id={groupKey(defs[0])} title={group} key={group}>
          {group === THIS_DOCUMENT
            ? documentRows(defs)
            : rows(defs, part ? <ThemeSettings part={part} appearance={appearance} onAppearance={setAppearance} /> : undefined, ticks)}
          {groupKey(defs[0]) === "general:My setup" && myTemplates}
        </SettingsGroup>
      );
    };
    const drawn = (
      <>
        {groups.filter(([group]) => group !== THIS_DOCUMENT).map(section)}
        {bespoke(id)}
        {groups.filter(([group]) => group === THIS_DOCUMENT).map(section)}
      </>
    );
    // Two balanced columns where the window has room for them, else one (layout.css). The Shortcuts list is one column.
    return id === "shortcuts" ? drawn : <div className="columns-host"><div className="columns-2" ref={columns}>{drawn}</div></div>;
  };

  const app = useOptionalAppContext();
  const found = useMemo(() => {
    if (!needle) return null;
    const visible = (id: TabId) => tabs.some((t) => t.id === id);
    const settings = allSettings().filter(
      (def) => visible(def.tab) && (def.reach === "app" || !!project) && !NOT_ROWS.has(def.id) && drawsRow(def),
    );
    const blocks = BLOCKS.filter((b) => visible(b.tab) && (!b.needsProject || !!project));
    const ranked = rankSettings(settings, blocks, needle);
    const byTab = (results: Result[]) => tabs
      .map((t) => ({
        tab: t,
        settings: results.flatMap((r) => ("def" in r && r.def.tab === t.id ? [r.def] : [])),
        blocks: results.flatMap((r) => ("block" in r && r.block.tab === t.id ? [r.block] : [])),
      }))
      .filter((entry) => entry.settings.length || entry.blocks.length);
    const mentioned = byTab(ranked.mentioned);
    return {
      answers: byTab(ranked.answers),
      // Every pointer leads into a project, and only where a press would do something (not to a hidden row).
      pointers: ranked.answers.flatMap((r) =>
        "pointer" in r && project && app && (getAction(r.pointer.actionId)?.enabled?.(app) ?? true) ? [r.pointer] : []),
      mentioned: { settings: mentioned.flatMap((entry) => entry.settings), blocks: mentioned.flatMap((entry) => entry.blocks) },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needle, project]);
  const mentionedCount = found ? found.mentioned.settings.length + found.mentioned.blocks.length : 0;

  // The row (or block's tab) last used in the results: clearing the search returns to it.
  const lastUsed = useRef<{ tab: TabId; id?: string; now?: boolean } | null>(null);
  const landRow = useRef<{ id: string; focus: boolean; unfold: boolean } | null>(null);
  const noteUse = (target: EventTarget) => {
    const el = target instanceof Element ? target : null;
    const row = el?.closest<HTMLElement>("[data-setting]");
    const block = el?.closest<HTMLElement>("[data-block-tab]");
    if (row) {
      const def = allSettings().find((d) => d.id === row.dataset.setting);
      if (def) lastUsed.current = { tab: def.tab, id: def.id, now: true };
    } else if (block) lastUsed.current = { tab: block.dataset.blockTab as TabId };
  };
  /** Leaves the search: the tab of the row last used opens and the row is scrolled into view (and focused, by Escape).
   *  Only a row used in this search opens its folded group. */
  const leaveSearch = (focus: boolean) => {
    setQuery("");
    const used = lastUsed.current;
    if (!used) return;
    openSettingsTab(used.tab);
    landRow.current = used.id ? { id: used.id, focus, unfold: !!used.now } : null;
  };
  const search = (
    <input
      type="search"
      className="settings-search"
      aria-label="Search settings"
      placeholder="Search settings"
      value={query}
      onChange={(e) => {
        // A new search, however the last one was left, has used no row yet.
        if (query.trim() === "" && lastUsed.current) lastUsed.current.now = false;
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
  // In the Settings window the box stands in the header row, beside the title.
  const settingsWindow = useContext(SettingsWindow);
  // The panel that scrolls (the chosen tab's, or the search results) fades at a cut edge.
  const panel = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  // After every redraw, which is when groups come, go and fold, and before the effects below: they scroll to a heading
  // or a row, so the columns must stand by then.
  const columns = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => (columns.current ? balanceColumns(columns.current) : undefined));
  /** Opens the folded group around `el`. True while it is still shut: the effect runs again once it is open. */
  const opening = (el: Element) => {
    const id = el.closest<HTMLElement>("[data-group]")?.dataset.group;
    if (!id || !folds.folded[id]) return false;
    folds.unfold(id);
    return true;
  };
  // A request for "page" or "sidebar", and a link in the search results, scroll to their heading once the tab has drawn.
  useEffect(() => {
    if (!landOn || needle) return;
    const wanted = landOn;
    // A group's name, or the small heading of a list inside a group (the person's templates).
    const heading = [...(panel.current?.querySelectorAll<HTMLElement>("h2, .settings-subheading") ?? [])].find((h) => h.textContent === wanted);
    if (!heading || opening(heading)) return;
    landOn = null;
    heading.scrollIntoView({ block: "start" });
    // The keyboard goes to the group's fold button; the view stays where the heading put it.
    if (landFocus) focusByKey(heading.closest("[data-group]")!.querySelector("button"), { preventScroll: true });
  }, [asked, needle, tab, project, folds.folded]);
  // Clearing the search lands on the row last used.
  useEffect(() => {
    const want = landRow.current;
    if (!want || needle) return;
    const row = panel.current?.querySelector<HTMLElement>(`[data-setting="${CSS.escape(want.id)}"]`);
    if (!row || (want.unfold && opening(row))) return;
    landRow.current = null;
    row.scrollIntoView({ block: "nearest" });
    if (want.focus) focusByKey(row.querySelector<HTMLElement>("button, input, [tabindex]"));
  }, [asked, needle, tab, project, folds.folded]);
  useEffect(() => {
    const el = needle ? results.current : panel.current;
    // Folds change the content's height by an attribute, so the fade watches for that too.
    return el ? watchScrollFade(el, "y", true) : undefined;
  }, [needle, tab, project]);
  const resultRows = (defs: SettingDef<unknown>[], blocks: typeof BLOCKS) => (
    <div className="settings-form stack gap-1">
      {settingRows(defs, true)}
      {blocks.map((b) => (
        <div className="row gap-3" key={b.label} data-block-tab={b.tab}>
          <button
            type="button"
            className="settings-text-action"
            onClick={(event) => {
              setQuery("");
              openSettingsTab(b.tab);
              // The Shortcuts tab has no group to land on. detail is 0 for a press by key.
              if (b.tab !== "shortcuts") {
                landOn = BLOCK_GROUPS[b.label] ?? b.label;
                landFocus = event.detail === 0;
              }
            }}
          >
            {b.label}
          </button>
          <span className="settings-reach">{b.reach === "app" ? "All projects" : "This project"}</span>
        </div>
      ))}
    </div>
  );
  return (
    <Folds value={folds}>
    <div className="settings-page stack gap-4 project-settings">
      {reset.askReset && <ResetConfirm reset={reset} />}
      {settingsWindow ? createPortal(search, settingsWindow.header) : search}
      <Tabs
        tabs={tabs}
        value={needle ? "" : tab}
        onChange={(id) => { setQuery(""); openSettingsTab(id as TabId); }}
        label="Settings tabs"
        className="settings-nav"
        panelRef={panel}
        panelClassName="row gap-0 flush-start flush-end"
        extra={needle ? (
          <div className="tabs-panel settings-panel stack row gap-6 flush-start flush-end" role="region" aria-label="Search results" ref={results} onFocusCapture={(e) => noteUse(e.target)} onPointerDownCapture={(e) => noteUse(e.target)}>
            {found && !found.answers.length && !found.pointers.length && !mentionedCount && <p className="settings-help">No settings match.</p>}
            {found?.answers.map((entry) => (
              <section className="settings-section stack gap-4" key={entry.tab.id}>
                <h2>{entry.tab.label}</h2>
                {resultRows(entry.settings, entry.blocks)}
              </section>
            ))}
            {found && found.pointers.length > 0 && (
              <section className="settings-section stack gap-4">
                <div className="settings-form stack gap-1">
                  {found.pointers.map((pointer) => (
                    <div className="row gap-3" key={pointer.label} data-pointer={pointer.actionId}>
                      <button
                        type="button"
                        className="settings-text-action"
                        onClick={() => {
                          settingsWindow?.close();
                          // The next frame: the window has given the focus back.
                          requestAnimationFrame(() => runAction(pointer.actionId, app!));
                        }}
                      >
                        {`${pointer.label} -- in ${pointer.where}`}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {found && mentionedCount > 0 && (
              <section className="settings-section stack gap-4">
                <div role="heading" aria-level={3} className="settings-subheading">Mentioned in a description</div>
                {resultRows(found.mentioned.settings, found.mentioned.blocks)}
              </section>
            )}
          </div>
        ) : undefined}
      >
        {needle ? undefined : project ? (
          // The page's panel scrolls down to the footer: the stack's --space-5 gap before an empty end
          // mark keeps that space under the last control when scrolled to the end (the dialog has its own padding).
          <div className="stack gap-5">
            <div className="settings-panel stack gap-6">{content(tab)}</div>
            <span aria-hidden="true" />
          </div>
        ) : (
          <div className="settings-panel stack gap-6">{content(tab)}</div>
        )}
      </Tabs>
    </div>
    </Folds>
  );
}
