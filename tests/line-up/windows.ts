// The lines of every window (rule 21 of the interface checklist). See check.ts for how they are used.
import type { Line, WindowLines } from "./check";

/** The two content edges, where a window's own padding does not give them. */
const edges = (of: string, inset?: string): Line[] => [
  { name: "content edge", of, side: "left", plus: inset },
  { name: "content end", of, side: "right", plus: inset && `-1 * ${inset}` },
];
/** One column of the Projects list: its cells and its head end (or begin) on one line. */
const column = (name: string, side: "left" | "right" = "right"): Line => ({ name: `${name} column`, of: `.col-${name}`, side });
const OWN_WIDTH = "as wide as what it holds, so only one edge is given";

export const windows: WindowLines[] = [
  {
    name: "Settings", is: ".dialog-grand",
    lines: [
      { name: "column", of: ".columns-2 > *", side: "left", many: true },
      { name: "column end", of: ".columns-2 > *", side: "right", many: true },
      { name: "end before the scope", of: ".settings-field .settings-reach", side: "left", plus: "-1 * var(--space-3)", many: true },
      { name: "end of the keys", of: ".shortcut-chord", side: "right" },
      { name: "end of the names", of: ".settings-field", side: "left", plus: "var(--name-width)", many: true },
      { name: "control column", of: ".settings-field", side: "left", plus: "var(--name-width) + var(--space-3)", many: true },
    ],
    oneEdge: [{ item: '[data-setting="template.file"] .dropdown', why: "the list of templates is 300 px at most, with Delete right after it" }, { item: ".segmented, .number-field, input[type=\"number\"]", why: OWN_WIDTH }],
  },
  {
    name: "preview window", is: ".dialog-preview",
    lines: [{ name: "middle of the pages", of: ".preview-pages", side: "middle" }],
    oneEdge: [{ item: ".pdf-page-input", why: OWN_WIDTH }],
  },
  { name: "dialog", is: ".dialog", trailing: [".dialog-actions"], lines: [
      { name: "points", of: ".import-warnings", side: "left" },
      { name: "ticks", of: '.import-record input[type="checkbox"]', side: "left" }, { name: "names after the tick", of: ".import-record > :nth-child(2)", side: "left" },
      { name: "Deleted column", of: ".trash-date", side: "left" }, { name: "Words column", of: ".trash-words", side: "right" },
    ] },
  {
    name: "Projects", is: "main.library", trailing: [".library-display"],
    lines: [column("edited"), column("words"), column("sections"), column("added"), column("name", "left"), { name: "words of Start new project", of: ".create-project", side: "left", plus: "var(--space-4)" }, { name: "Import writing", of: ".create-project", side: "right", plus: "var(--space-3) + var(--space-2)" }],
  },
  { name: "project tabs", is: "nav.project-tabs" },
  { name: "formatting bar", is: ".format-bar", oneEdge: [{ item: ".toolbar-number", why: OWN_WIDTH }] },
  {
    name: "sidebar", is: "aside.sidebar", lines: [...edges("aside.sidebar", "var(--edge)"), { name: "end beside the marks", of: ".sidebar-group .entry-list", side: "right", many: true }],
    off: [{ item: ".spy-line", why: "the marks stand for places in the text, spread over the height" }],
  },
  {
    name: "top bar", is: "header.topbar", lines: [{ name: "title", of: ".breadcrumb", side: "left" }],
    off: [{ item: '[aria-label="Toggle sidebar"]', why: "its button, not its icon, begins at the edge, as Undo does in the bar below it" }],
  },
  { name: "footer", is: "footer.pane-footer", trailing: [".pane-footer-words"] },
  { name: "comments", is: ".comment-layer, .comments-alone" },
  {
    name: "side panel", is: "aside.research-aside",
    lines: [{ name: "names after the tick", of: ".tick-row input", side: "right", plus: "var(--space-2)" }, { name: "footnote", of: ".footnote-item, .linked-item", side: "left" }, { name: "half", of: ".research-fields > .field:not(.is-wide)", side: "right", many: true }, { name: "end beside the marks", of: ".has-rail", side: "right" }, { name: "second action", of: ".research-actions-grid > :nth-child(even)", side: "left" }],
    oneEdge: [{ item: ".field-row .dropdown, .field-row .number-field, .field-row input", why: OWN_WIDTH }],
  },
  { name: "history", is: "aside.versions" },
  { name: "menu", is: ".popover", trailing: [".toolbar-popover-body .row-trail"],
    oneEdge: [{ item: ".toolbar-number", why: OWN_WIDTH }],
    lines: [...edges(".row:not(.tabs *, .toolbar-field-title), .menu, .panel, .command-palette-heading"), { name: "icons", of: ".in-more .toolbar-icon", side: "left" }, { name: "keys", of: ".in-more .toolbar-icon", side: "right" }, { name: "words after the icon", of: ".in-more .toolbar-label", side: "left" }, { name: "ticks", of: ".checkbox-list-row input", side: "left" }, { name: "names after the tick", of: ".dropdown-check", side: "right", plus: "var(--space-2)" }] },
  { name: "command palette", is: ".command-palette, .command-palette-list", lines: edges(".command-palette-option, .command-palette-heading, .command-palette-input") },
  { name: "notice", is: ".notice" },
  { name: "PDF controls", is: ".pdf-toolbar", trailing: [".dialog-preview .pdf-toolbar-row"], oneEdge: [{ item: ".pdf-page-input, .pdf-find-input", why: OWN_WIDTH }], lines: edges(".pdf-toolbar-row") },
  { name: "find bar", is: ".find-bar", oneEdge: [{ item: ".find-input", why: "it ends where the count and the buttons of its row begin" }], lines: edges(".find-bar > .bar") },
  { name: "citation card", is: ".citation-card", lines: edges(".citation-card-body") },
  { name: "page of its own", is: ".bibliography-page, .contents-page" },
  { name: "page pictures", is: '[aria-label="Thumbnails"]', lines: [{ name: "middle", of: '[aria-label="Thumbnails"]', side: "middle" }] },
];
