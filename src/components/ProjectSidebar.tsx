import { ColourInput } from "./controls/ColourField";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Pin, PinOff, Plus, Search, X } from "lucide-react";
import { useNewFragmentRow } from "../research/snipMotion";
import { writeSidebarPreferences } from "../sidebarPreferences";
import { settingsStorage } from "../settings/store";
import { requestFind } from "../editor/find";
import { REPLACE_IN_PROJECT_EVENT } from "../organization/replaceAll";
import { findTextRanges } from "../organization/findCore";
import { contentsOf } from "../organization/contents";
import { rowShown } from "../organization/sidebarRows";
import { type Swatch } from "../appearance";
import { ContextMenuSlot } from "./ContextMenuSlot";
import { NameInput } from "./NameInput";
import { SIDEBAR_MAX, SIDEBAR_MIN } from "./floating";
import { useClearPicksOnEscape } from "./useClearPicksOnEscape";
import { useDragReorder } from "./useDragReorder";
import { useFoldSlide } from "./useFoldSlide";
import { bottomRows, groupOf, groupTitle, shownTopOrder, topGroupOrder, manuscriptGroupOrder } from "../organization/groups";
import { prune as pruneSelection, range as selectionRange, toggle as toggleSelection } from "../organization/selection";
import { useSpyDock } from "./scrollspy";
import { useRovingLists } from "./rovingList";
import { scrollFadeRef, watchScrollFade } from "./scrollFade";
import { focusByKey } from "./focusByKey";
import { useAnnouncer } from "./useAnnouncer";
import { focusText } from "../editor/restorePlace";
import "./drag-reorder.css";
import "./scrollspy.css";
import "./floating.css";
import "./scroll-fade.css";
import type { RailItem } from "./SpyRail";
import { BottomRows } from "./sidebar/BottomRows";
import { ContentsRow } from "./sidebar/ContentsRow";
import { SidebarGroup } from "./sidebar/SidebarGroup";
import { useSidebarFind } from "./sidebar/useSidebarFind";
import { useSidebarMenu } from "./sidebar/useSidebarMenu";
import { useSidebarDock, useSidebarPrefs } from "./sidebar/useSidebarDock";
import { onPressOutside } from "./pressOutside";
import { byHand } from "../touchInput";
import { byTouch, isTouch, swallowTap } from "./touchHold";
import { rowById, type CollectionRow, type Props, type SidebarCtx } from "./sidebar/types";

/** What a tap goes somewhere by: a row, a heading, a find result, a rail line, Open beside. */
const ROW_TAPS = ".entry-main:not(.add-top-section), .group-title, .find-hit, .spy-line, .open-beside, .collection-open-beside";

export function ProjectSidebar(props: Props) {
  const {
    project,
    active,
    query,
    onQuery,
    onRenameProject,
    hoverReveal,
    onSelect,
    onVersions,
  } = props;
  // The hooks below run in this order on purpose: the order their effects run in is the order
  // they are called in. Dock hooks are called in two places, before and after the colour and title
  // effects.
  const { prefs, setPrefs } = useSidebarPrefs();
  // Custom header colours are painted for the mode showing (tintPaint): re-render when the Mac switches light/dark.
  const [, setSchemeTick] = useState(0);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const bump = () => setSchemeTick((n) => n + 1);
    media.addEventListener("change", bump);
    return () => media.removeEventListener("change", bump);
  }, []);
  // The Custom colour picker lives here, outside the menu, so it stays mounted while the native
  // panel is open. It lies over the slot that was clicked: the Mac hangs the panel on it. Only the native `change` event commits: a drag in the panel fires `input`.
  const customInput = useRef<HTMLInputElement>(null);
  const customFor = useRef("");
  const onHeaderColourRef = useRef(props.onHeaderColour);
  onHeaderColourRef.current = props.onHeaderColour;
  const openCustomColour = (id: string, current: string, slot: DOMRect) => {
    const input = customInput.current;
    if (!input) return;
    customFor.current = id;
    const shown = current.startsWith("#") ? current : getComputedStyle(document.documentElement).getPropertyValue(`--swatch-${current}`).trim();
    input.value = /^#[0-9a-f]{6}$/i.test(shown) ? shown : "#000000";
    input.style.left = `${slot.left}px`;
    input.style.top = `${slot.top}px`;
    input.getBoundingClientRect(); // lays it out now: the Mac reads the place as the panel opens
    try { if (input.showPicker) input.showPicker(); else input.click(); } catch { input.click(); }
  };
  useEffect(() => {
    const input = customInput.current;
    const commit = () => onHeaderColourRef.current?.(customFor.current, input!.value as Swatch);
    input?.addEventListener("change", commit);
    return () => input?.removeEventListener("change", commit);
  }, []);
  const [editingTitle, setEditingTitle] = useState(false);
  const titleButtonRef = useRef<HTMLButtonElement>(null);
  const [titleRefocus, setTitleRefocus] = useState(false);
  useEffect(() => {
    if (!editingTitle && titleRefocus) {
      titleButtonRef.current?.focus();
      setTitleRefocus(false);
    }
  }, [editingTitle, titleRefocus]);
  const groupsContainer = useRef<HTMLDivElement>(null);
  const bottomGroupsContainer = useRef<HTMLElement>(null);
  const aside = useRef<HTMLElement>(null);
  const { docked, revealed, setRevealed, expanded, reveal, bringBack, startResize, isFloating, floatWidth, cancelLeave, scheduleHide } = useSidebarDock({
    props,
    prefs,
    setPrefs,
    aside,
  });
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const foldSlide = useFoldSlide(groupsContainer, collapsed);
  const toggleFold = (id: string) => {
    foldSlide.before();
    setCollapsed((c) => ({ ...c, [id]: !c[id] }));
  };
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectionAnchor = useRef<string | null>(null);
  useClearPicksOnEscape(selectedIds.length, () => {
    setSelectedIds([]);
    selectionAnchor.current = null;
  });
  const find = useSidebarFind(project, query, props);
  const { findHits, footnoteHits, replaceLabel, matches, allFragments, fragmentEntries, shownSources, shownNotes, allSourceIds, allNoteIds } = find;
  // Move and Delete act on the selection, so it never holds rows that are hidden by the
  // search or a collapsed header.
  useEffect(() => {
    const shown = project.order.filter((entryId) => {
      const entry = project.entries.find((x) => x.id === entryId);
      return !!entry && !collapsed[groupOf(project, entry)] && matches(entry);
    });
    setSelectedIds((current) => pruneSelection(current, shown) as string[]);
  }, [query, collapsed]); // eslint-disable-line react-hooks/exhaustive-deps
  const searchReturnTo = useRef<HTMLElement | null>(null);
  useNewFragmentRow(aside, props.newFragmentId);
  useEffect(() => {
    writeSidebarPreferences(settingsStorage, { ...prefs, hover: hoverReveal });
    props.onDock?.({ pinned: prefs.pinned, width: prefs.width });
  }, [prefs, hoverReveal]);
  const hiddenGroups = props.hiddenGroups ?? [];
  // The three built-in sections plus any custom top-level sections (HS9), in sidebar order.
  const fullTopOrder = topGroupOrder(project);
  const topOrder = shownTopOrder({ ...project, sidebarHidden: hiddenGroups });
  const isTop = (id: string) => topOrder.includes(id);
  const msGroups = manuscriptGroupOrder(project);
  const labelOf = (id: string) => (isTop(id) ? groupTitle(project, id) : rowById.get(id)!.label);
  const bottomOrder = bottomRows(project, hiddenGroups);
  const moveGroup = (id: string, to: number) => {
    if (!isTop(id)) return;
    const top = topOrder.filter((x) => x !== id);
    top.splice(Math.max(0, Math.min(topOrder.length - 1, to)), 0, id);
    let i = 0;
    const next = fullTopOrder.map((x) => (topOrder.includes(x) ? top[i++] : x));
    props.onGroupOrder(next);
  };
  const moveBottom = (id: string, to: number) => {
    if (isTop(id)) return;
    const next = bottomOrder.filter((x) => x !== id);
    next.splice(Math.max(0, Math.min(bottomOrder.length - 1, to)), 0, id);
    // Hidden rows stay stored, and so do names this version has no row for, such as the old "read".
    const kept = (project.bottomOrder ?? []).filter((row) => !next.includes(row));
    props.onBottomOrder([...next, ...kept]);
  };
  const selectDestination = (id: string) => {
    props.onDestination?.(id);
    if (id === "history") onVersions();
  };
  /** Shift+Enter picks a range from the anchor and Shift+Cmd+Enter toggles one row, on the
   *  row's own key handler (WebKit does not copy modifiers onto the click Enter makes). */
  const keyPick = (
    event: React.KeyboardEvent,
    id: string,
    groupIds: readonly string[],
    canMultiSelect: boolean,
  ) => {
    if (event.key !== "Enter" || !event.shiftKey || !canMultiSelect) return false;
    event.preventDefault();
    pick(event.metaKey || event.ctrlKey, id, groupIds);
    return true;
  };
  const pick = (command: boolean, id: string, groupIds: readonly string[]) => {
    if (command) {
      setSelectedIds((current) => toggleSelection(current, id));
      selectionAnchor.current ??= id;
      return;
    }
    // With nothing picked yet a range starts from the lit row (`active`: in the scrolling view the viewed
    // section, which a scroll moves without a click); once picking has started it keeps its anchor.
    const from = (selectedIds.length ? selectionAnchor.current : null) ?? active;
    setSelectedIds((current) => selectionRange(current, groupIds, from, id));
    selectionAnchor.current = groupIds.includes(from) ? from : id;
  };
  const clickEntry = (
    event: React.MouseEvent<HTMLButtonElement>,
    id: string,
    groupIds: readonly string[],
    canMultiSelect: boolean,
  ) => {
    const command = event.metaKey || event.ctrlKey;
    if (canMultiSelect && event.shiftKey) {
      event.preventDefault();
      pick(command, id, groupIds);
      return;
    }
    if (command) {
      setSelectedIds([]);
      selectionAnchor.current = null;
      onSelect(id, true);
      return;
    }
    setSelectedIds([]);
    selectionAnchor.current = id;
    onSelect(id);
  };
  /** A result's snippet with each match of the query (the search's own rule) in a `.search-hit`. */
  const markHits = (snippet: string) => {
    const pieces: React.ReactNode[] = [];
    let at = 0;
    for (const [from, to] of findTextRanges(snippet, query, { caseSensitive: false, wholeWord: false })) {
      if (from > at) pieces.push(snippet.slice(at, from));
      pieces.push(<span key={from} className="search-hit">{snippet.slice(from, to)}</span>);
      at = to;
    }
    if (at < snippet.length) pieces.push(snippet.slice(at));
    return pieces;
  };
  const titleOf = (entryId: string) => project.entries.find((e) => e.id === entryId)?.title || "Untitled";
  /** One result of Find in project: its row, and under it the words around a match. */
  const findHit = (key: string, name: string, label: string, count: number, snippet: string, open: () => void) => (
    <div key={key} className="stack gap-0">
      <button
        type="button"
        className="find-hit row"
        aria-label={`${name} -- ${count} ${count === 1 ? "match" : "matches"}`}
        onClick={open}
      >
        <span className="row-label">{label}</span>
        <span className="row-trail">{count}</span>
      </button>
      <span className="row">
        <span className="row-label find-hit-snippet">{markHits(snippet)}</span>
      </span>
    </div>
  );
  // Rows drag with the pointer; Option+Up/Down (`chord`) is the keyboard way.
  const groupDrag = useDragReorder({
    items: topOrder,
    onReorder: (from, to) => moveGroup(topOrder[from], to),
  });
  const bottomDrag = useDragReorder({
    items: bottomOrder,
    onReorder: (from, to) => moveBottom(bottomOrder[from], to),
    byPointer: true,
  });
  const fragmentDrag = useDragReorder({
    items: fragmentEntries,
    onReorder: (from, to) =>
      props.onReorderFragment?.(
        fragmentEntries[from].id,
        allFragments.indexOf(fragmentEntries[to]),
      ),
  });
  const sourceDrag = useDragReorder({
    items: shownSources,
    onReorder: (from, to) =>
      props.onReorderResearch?.(
        "sources",
        shownSources[from].id,
        allSourceIds.indexOf(shownSources[to].id),
      ),
  });
  const noteDrag = useDragReorder({
    items: shownNotes,
    onReorder: (from, to) =>
      props.onReorderResearch?.(
        "notes",
        shownNotes[from].id,
        allNoteIds.indexOf(shownNotes[to].id),
      ),
  });
  // Keyboard reorder: one live region announces each move, and focus returns
  // to the moved row (found by data-row-id) after the re-render.
  const [announcement, announce] = useAnnouncer();
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    aside.current
      ?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`)
      ?.focus();
  });
  // Right-click menus, Option+Up/Down and the Move items (see useSidebarMenu).
  // By touch, going somewhere puts the hidden sidebar away again: nothing else would.
  const arrived = () => { if (!docked && byTouch()) setRevealed(false); };
  // From a hold menu too. The menu has given the row the focus back as for a key, and a sidebar that the new pane then
  // tucks away would stay over the page for it.
  const chosen = () => {
    if (byTouch() && aside.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    arrived();
  };
  const menuState = useSidebarMenu({ aside, announce, pendingFocus, chosen });
  const { menu, setMenu, closeMenu } = menuState;
  // Line rail: one SpyRail per list group, a button per item (named by its title);
  // the row buttons stay as they are. useSpyDock magnifies the lines by pointer proximity.
  useSpyDock(groupsContainer);
  // Each section (its heading and rows) is one Tab stop; the open row is the way in, else the heading.
  // Not while the sidebar is hidden: measuring a hidden sidebar would drop keyboard focus out of it (a tuck
  // that keeps the focused control shown has to reveal it first).
  const shownRef = useRef(true);
  const rovingRoot = { get current() { return shownRef.current ? groupsContainer.current : null; } };
  const bottomRovingRoot = { get current() { return shownRef.current ? bottomGroupsContainer.current : null; } };
  const sectionKeys = useRovingLists(rovingRoot, {
    lists: ".sidebar-group",
    rows: ".group-heading, .entry-row",
    preferred: (list) => list.querySelector<HTMLElement>(".entry-row[data-open] .entry-main"),
  });
  // The bottom rows (Comments, History, Settings): one Tab stop, Up and Down between them.
  const bottomKeys = useRovingLists(bottomRovingRoot, {
    lists: ".sidebar-bottom-groups",
    rows: ".group-heading",
  });
  const openCollectionItem = (group: string, item: CollectionRow) => {
    if (item.beside) {
      props.onOpenBeside?.(item.beside);
      return;
    }
    // Bibliography is a page: it does not ask for the Research panel it is listed under (A7).
    if (item.id !== "bibliography") selectDestination(group);
    props.onCollectionSelect?.(group, item.id);
  };
  const collectionRailItem = (group: string, item: CollectionRow): RailItem => ({
    id: item.id,
    title: item.title,
    state:
      item.id === props.activeDestination || item.id === props.activeResearchId
        ? "active"
        : props.openIds?.has(item.id)
          ? "open"
          : "idle",
    onActivate: () => openCollectionItem(group, item),
  });
  shownRef.current = expanded;
  // A list row cut off by the scrolling group list sits as half a line; the E2
  // scroll fade masks that edge in both the docked and floating sidebar.
  useEffect(
    () => (groupsContainer.current ? watchScrollFade(groupsContainer.current) : undefined),
    [isFloating],
  );
  const shell = useRef<HTMLDivElement>(null);
  const unsure = useRef(false);
  useEffect(() => {
    if (docked || !revealed) return;
    // The pointer may already be over the page after a keyboard reveal. Let the press through.
    // A mouse leaves a floating sidebar by moving off it; a finger has only the press outside, and that tap does nothing
    // else (as with a menu). A finger's tap outside an open menu only closes the menu, so the sidebar stays for that one.
    // By touch a press on a notice, which lies above the sidebar, or on a dialog's backdrop is not one outside either.
    const outside = (target: Element) => !shell.current?.contains(target) && !target.closest('[role="menu"], [role="dialog"]')
      && !(byTouch() && target.closest(".notice, .error-banner, .modal-backdrop"));
    return onPressOutside((target) => (byTouch() ? !document.querySelector('[role="menu"]:not([data-state="closing"])') : !isFloating) && outside(target), () => {
      setRevealed(false);
      swallowTap();
    }, true);
  }, [docked, isFloating, revealed]);
  const rowTapped = (event: React.MouseEvent) => {
    if (event.detail && (event.target as Element).closest(ROW_TAPS)) arrived();
  };
  const floatTop = props.floatFit?.top ?? 0;
  // floatFit is in viewport px; the shell is placed inside .app, which sits
  // below the project tabs, so convert to the parent's box. The parent also gets
  // --float-width, so the footer (a sibling's child) can start clear of the
  // bottom rows (floating.css).
  useLayoutEffect(() => {
    const el = shell.current;
    const parent = el?.parentElement;
    const box = parent?.getBoundingClientRect();
    if (!el || !parent || !box || !isFloating) return;
    el.style.setProperty("--float-top", Math.max(0, floatTop - box.top) + "px");
    parent.style.setProperty("--float-width", floatWidth + "px");
    return () => {
      parent.style.removeProperty("--float-width");
    };
  }, [isFloating, floatTop, floatWidth]);
  const ctx: SidebarCtx = {
    props,
    project,
    active,
    collapsed,
    toggleFold,
    selectedIds,
    setSelectedIds,
    selectionAnchor,
    topOrder,
    bottomOrder,
    isTop,
    labelOf,
    moveGroup,
    moveBottom,
    groupDrag,
    bottomDrag,
    fragmentDrag,
    sourceDrag,
    noteDrag,
    bottomGroupsContainer,
    bottomKeys,
    find,
    menu: menuState,
    msGroups,
    selectDestination,
    openCollectionItem,
    collectionRailItem,
    keyPick,
    clickEntry,
    openCustomColour,
  };
  const keepOpen = useRef<() => boolean>(() => false);
  keepOpen.current = () => {
    const active = document.activeElement;
    // A mouse click can leave focus on a row. Only keyboard use or editing needs it kept in view.
    if (!docked && !isFloating && menu) return true;
    return !!(active && aside.current?.contains(active) && (docked || isFloating || active.matches(":focus-visible, input, textarea")));
  };
  return (
    <div
      ref={shell}
      className={
        "sidebar-shell " +
        (docked ? "is-pinned" : "is-overlay") +
        (props.tucked ? " is-tucked" : "") +
        (isFloating ? " is-floating" : "") +
        (expanded ? " is-revealed" : "")
      }
      style={
        {
          "--sidebar-width": prefs.width + "px",
          "--float-width": floatWidth + "px",
        } as React.CSSProperties
      }
      onMouseEnter={cancelLeave}
      // A mouse that has just left may still have the sidebar on its way out: a finger or pencil pressing in it keeps it.
      onPointerDownCapture={(event) => { if (isTouch(event)) cancelLeave(); }}
      onMouseLeave={(event) => {
        if (byHand() || (!docked && !isFloating && event.buttons)) return;
        scheduleHide(() => keepOpen.current());
      }}
    >
      {!docked && (
        <button
          className="sidebar-edge"
          aria-label="Show sidebar"
          aria-expanded={expanded}
          onPointerEnter={(event) => {
            if (isTouch(event)) return;
            // A mouse that comes in right after a finger is not known for one until it moves.
            if (byHand()) unsure.current = true;
            else if (hoverReveal) reveal();
          }}
          onPointerMove={(event) => {
            if (!unsure.current || isTouch(event)) return;
            unsure.current = false;
            if (hoverReveal) reveal();
          }}
          onClick={() => reveal(true)}
        />
      )}
      <aside
        ref={aside}
        className="sidebar"
        aria-label="Project sidebar"
        inert={!expanded}
        onClick={rowTapped}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (selectedIds.length) {
              e.preventDefault();
              setSelectedIds([]);
              selectionAnchor.current = null;
            } else if (!docked) {
              setRevealed(false);
              (
                e.currentTarget.parentElement?.querySelector(
                  ".sidebar-edge",
                ) as HTMLButtonElement
              )?.focus();
            }
          }
        }}
      >
        <div className="sidebar-title-row bar">
          {editingTitle ? (
            <NameInput
              className="project-switch project-title-input"
              label="Project title"
              initial={project.title}
              onDone={(name, viaKey) => {
                const next = name?.trim();
                if (next && next !== project.title) onRenameProject(next);
                setEditingTitle(false);
                if (viaKey) setTitleRefocus(true);
              }}
            />
          ) : (
            <button
              ref={titleButtonRef}
              className="project-switch"
              title="Rename project"
              onClick={() => setEditingTitle(true)}
            >
              <span>{project.title}</span>
            </button>
          )}
          <span className="cluster gap-0 flush-end">
            <button
              className="sidebar-pin slot"
              aria-label={docked ? "Unpin sidebar" : "Pin sidebar"}
              aria-pressed={docked}
              onClick={() => (props.tucked ? bringBack() : setPrefs((p) => ({ ...p, pinned: !p.pinned })))}
            >
              {docked ? <PinOff size={16} /> : <Pin size={16} />}
            </button>
          </span>
        </div>
        <div className="search bar gap-1">
          <Search size={16} />
          <input
            aria-label="Search project"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Find in project"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onFocus={(e) => {
              if (e.relatedTarget instanceof HTMLElement) searchReturnTo.current = e.relatedTarget;
            }}
            onKeyDown={(e) => {
              // Escape empties a typed query and stays in the field. On an empty field with nothing picked it gives
              // focus back to where it was (the writing by default when pinned) and a sidebar shown for the search
              // goes; otherwise it falls through to the sidebar's own Escape handling.
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                onQuery("");
              } else if (e.key === "Escape" && !selectedIds.length) {
                const from = searchReturnTo.current;
                const back = from?.isConnected && !aside.current?.contains(from) ? from : null;
                if (!docked && !back) return;
                e.stopPropagation();
                setRevealed(false);
                const to = back ?? document.querySelector<HTMLElement>(".ProseMirror");
                if (!focusText(to)) focusByKey(to);
              }
            }}
          />
          <span className="search-end flush-end">
            <button
              type="button"
              className="icon-button search-clear slot"
              aria-label="Clear search"
              data-shown={query ? "1" : undefined}
              tabIndex={query ? 0 : -1}
              onClick={(e) => {
                onQuery("");
                e.currentTarget
                  .closest(".search")
                  ?.querySelector("input")
                  ?.focus();
              }}
            >
              <X size={16} />
            </button>
          </span>
        </div>
        <div className="stack gap-4 sidebar-body">
        {(findHits.length > 0 || footnoteHits.length > 0) && (
          <div className="stack gap-0 find-hits" aria-label="Find in project results" ref={scrollFadeRef}>
            <button
              type="button"
              className="find-hit row"
              onClick={() => window.dispatchEvent(new CustomEvent(REPLACE_IN_PROJECT_EVENT, { detail: { query } }))}
            >
              <span className="row-label">{replaceLabel}</span>
            </button>
            {findHits.map((hit) => {
              const title = titleOf(hit.entryId);
              return findHit(hit.entryId, title, title, hit.count, hit.snippets[0], () => {
                requestFind(hit.entryId, query);
                onSelect(hit.entryId);
              });
            })}
            {footnoteHits.map((hit) => {
              const title = titleOf(hit.entryId);
              return findHit(hit.footnoteId, `${title} footnote`, `Footnote in ${title}`, hit.count, hit.snippet, () => props.onGoToFootnote(hit.footnoteId));
            })}
          </div>
        )}
        <div
          className="sidebar-groups"
          ref={groupsContainer}
          {...sectionKeys}
          onContextMenu={(e) => {
            // Empty space below and between the sections (HS9): Add header.
            if (!props.onAddGroup || (e.target instanceof Element && e.target.closest(".sidebar-group, button")))
              return;
            e.preventDefault();
            setMenu({
              x: e.clientX,
              y: e.clientY,
              rowId: "",
              label: "Sidebar actions",
              items: [{ label: "Add header", run: props.onAddGroup }],
              viaKeyboard: false,
            });
          }}
        >
          {rowShown(project, "contents") && (
            <ContentsRow count={contentsOf(project).length} active={props.activeDestination === "contents"} onOpen={() => selectDestination("contents")} />
          )}
          {topOrder.map((id, index) => <SidebarGroup key={id} id={id} index={index} ctx={ctx} />)}
          {props.onAddGroup && (
            <button className="entry-main row add-top-section" type="button" onClick={props.onAddGroup}>
              <Plus size={16} />
              <span>Add header</span>
            </button>
          )}
        </div>
        </div>
        <BottomRows ctx={ctx} />
        <ContextMenuSlot menu={menu} onClose={closeMenu} />
        {createPortal(<ColourInput ref={customInput} className="slot colour-anchor" aria-label="Choose custom colour" tabIndex={-1} defaultValue="#000000" />, document.body)}
        <div className="visually-hidden" role="status" aria-live="polite">
          {announcement}
        </div>
        <div
          className="sidebar-resize"
          role="separator"
          aria-label="Sidebar width"
          aria-orientation="vertical"
          aria-valuemin={SIDEBAR_MIN}
          aria-valuemax={SIDEBAR_MAX}
          aria-valuenow={prefs.width}
          tabIndex={0}
          onPointerDown={startResize}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              setPrefs((p) => ({
                ...p,
                width: Math.max(
                  SIDEBAR_MIN,
                  Math.min(SIDEBAR_MAX, p.width + (e.key === "ArrowRight" ? 20 : -20)),
                ),
              }));
            }
          }}
        />
      </aside>
    </div>
  );
}
