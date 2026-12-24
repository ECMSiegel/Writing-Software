// W26's shared layout pieces, drawn into the running app so that its own stylesheets draw them. The markup is
// that of docs/agent-work/2026-12-22-next-wave-plan/notes/pieces (no screen uses most pieces yet). Each check
// returns a list of faults; each control doctors the live styles and the same check has to report one.
import { expect, test, type Page } from "@playwright/test";
import { closeSettings, openSettings, showTuckedSidebar } from "./helpers/settings";
import { ink, openProjectWithEntry } from "./layout-helpers";
import { setPageView } from "./pages-helpers";
import { inside } from "./look-surfaces/types";

// ---- drawing ------------------------------------------------------------------------------------------------

const svg = (path: string, size = 16, extra = "") =>
  `<svg ${extra} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${path}</svg>`;
const x16 = svg('<path d="M18 6 6 18M6 6l12 12"/>');
const circle = svg('<circle cx="12" cy="12" r="9"/>');
const chevron = svg('<path d="m6 9 6 6 6-6"/>', 14, 'class="group-chevron"');
const grip = (hidden: boolean) => svg('<path d="M9 5v14M15 5v14"/>', 16, hidden ? 'style="visibility:hidden"' : "");

// The markup ModalFrame draws.
const brand = `<div class="eyebrow dialog-brand" role="img" aria-label="Writing Software">${circle}</div>`;
const closeX = `<button type="button" class="dialog-close icon-grow slot flush-end" aria-label="Close">${x16}</button>`;
const large = (size: string, title: string, lead: string, aside: string, body: string, pinned = false) =>
  `<div class="modal-backdrop${pinned ? " is-pinned" : ""}"><div class="dialog dialog-${size} stack gap-5" role="dialog">${brand}` +
  `<div class="dialog-head">${lead}<h2 id="t">${title}</h2><div class="dialog-aside">${aside}</div>${closeX}</div>${body}</div></div>`;
const rows = (count: number, text: string) =>
  Array.from({ length: count }, (_, i) => `<div class="row"><span class="row-label">${text} ${i + 1}</span></div>`).join("");

// The header's search box is J3's own rule; without it `.dialog input` makes the box 44 px high.
const SEARCH = '<style>input.settings-search.settings-search{box-sizing:border-box;min-height:var(--control-height);padding-block:0;font-size:var(--type-body);max-width:260px}</style>';
const zoomButtons = `<div class="cluster gap-1"><button class="icon-button icon-grow slot" aria-label="Zoom out">${circle}</button><button class="icon-button icon-grow slot" aria-label="Zoom in">${circle}</button><button class="icon-button slot" aria-label="Fit width">${circle}</button><span class="pdf-zoom-percent">100%</span></div>`;
const toolbar = `<div class="pdf-toolbar" style="border:0;background:transparent"><div class="cluster gap-2 pdf-toolbar-row"><div class="cluster gap-1"><button class="icon-button slot" aria-label="Previous page">${circle}</button><input class="pdf-page-input" id="pageBox" value="12"><span class="pdf-page-count">of 340</span><button class="icon-button slot" aria-label="Next page">${circle}</button></div>${zoomButtons}<button class="icon-button slot" aria-label="Thumbnails" aria-pressed="true">${circle}</button><button class="primary" id="save">Save PDF</button></div></div>`;

const grand = large("grand", "Settings", "", '<input type="search" class="settings-search" id="search" placeholder="Search settings">',
  `<div class="long-body" style="overflow:auto;min-height:0;flex:1 1 auto">${rows(40, "Setting row")}</div>`, true) + SEARCH;
const grandShort = large("grand", "Settings", "", '<input type="search" class="settings-search" id="search">',
  `<div class="long-body">${rows(3, "Setting row")}</div>`, true) + SEARCH;
const preview = large("preview", "PDF preview", '<button class="text-button" id="back">Back</button>', toolbar,
  `<div class="preview-notes stack gap-1"><p class="quiet-note">You have changed the project since this preview was made.</p></div>` +
  `<div class="columns-host"><div class="pane-split"><div class="preview-thumbs panel">${Array.from({ length: 30 }, (_, i) => `<button style="min-height:96px">Page ${i + 1}</button>`).join("")}</div>` +
  `<div class="pdf-scroll preview-pages pages" tabindex="0"><div class="panel gap-4 pdf-pages">${rows(80, "Page line")}</div></div></div></div>`) +
  '<input class="pdf-page-input" id="outsideBox" value="12" style="position:fixed;left:0;bottom:0">';
const grandWrap = large("grand", "Settings", "",
  `<div class="cluster gap-2">${["Search everything", "Import settings", "Export settings", "Reset everything", "Show advanced", "Open the guide"].map((t) => `<button class="settings-button" style="white-space:nowrap">${t}</button>`).join("")}</div>` +
  `<div class="cluster gap-2">${["Save a copy", "Restore"].map((t) => `<button style="white-space:nowrap">${t}</button>`).join("")}</div>`, "<p>Body</p>", true);
const printing = large("preview", "Print", "", '<button class="primary" id="save">Print</button>',
  '<iframe class="fill-box" title="pdf"></iframe><p role="status" class="dialog-result quiet-note">Your browser would not print this page.</p>');

const LONG_NAME = "A project with a very long name that goes on and on, Chapter drafts and the appendix " + "Unbrokenwordthatcannotbreakanywhereatall_".repeat(2);
const choice = (size: "normal" | "medium") => {
  const row = (name: string, note: string) => `<div class="choice-row" role="listitem"><div class="choice-text"><span>${name}</span><span class="quiet-note">${note}</span></div><div class="choice-actions"><button class="settings-text-action">Save a copy</button><button class="text-danger">Remove</button></div></div>`;
  return `<div class="modal-backdrop"><div class="dialog dialog-${size} stack gap-5" role="dialog">${brand}<h2 id="t">Remove everything</h2><p class="dialog-body">These projects are only in this browser.</p><div class="choice-list stack gap-2" role="list">${row("Short", "Last copy 3 December")}${row(LONG_NAME, "Never saved")}${row("Third project", "Last copy today")}</div><p role="status" class="dialog-result visually-hidden"></p><div class="dialog-actions cluster gap-4"><button>Cancel</button><button class="primary destructive">Remove everything</button></div><button type="button" class="dialog-close icon-grow" aria-label="Close">${x16}</button></div></div>`;
};

const panelRows = Array.from({ length: 30 }, (_, i) => `<div class="field-row plain"><span class="row-label">Row ${i + 1}</span><input type="number" class="number-field" value="${i}"></div>`).join("");
const panel = `<div style="display:flex;width:260px;height:600px"><aside class="research-aside is-fixed-head" style="width:260px;height:600px;box-sizing:border-box"><header class="bar" style="--edge:0px"><strong class="panel-title" id="ptitle">Document setup</strong></header><div class="panel-body stack gap-2" id="body">
  <div class="fold-section stack"><h3><button class="row fold-row" id="fold"><span class="fold-title">Page</span>${chevron}<span class="row-trail" id="trail"><span>A4</span></span></button></h3>
  <div class="field-row plain"><span class="row-label">Paper</span><input type="number" class="number-field" value="12"></div>
  <div class="field-row" id="wrapRow"><span class="row-label">A very long label for this particular setting of the page</span><button class="settings-text-action" id="wrapCtl">Choose a different one</button></div></div>
  <hr class="menu-rule" style="border:0;width:100%">${panelRows}
  <button class="settings-text-action" id="last">Last row</button></div></aside></div>`;

const tick = (mode: "drag" | "hidden" | "none", label: string, end = "") =>
  `<div class="checkbox-list-row tick-row${mode === "drag" ? " is-draggable" : ""}" role="listitem" data-mode="${mode}">${mode === "none" ? "" : grip(mode === "hidden")}<label class="tick-label cluster gap-2"><input type="checkbox"><span>${label}</span></label>${end ? `<span class="row-trail">${end}</span>` : ""}</div>`;
const tickList = (inset = "") => `<h3 class="panel-title" style="margin:0" data-head>Heading</h3><div class="stack gap-0${inset}" role="list">${tick("drag", "Words")}${tick("drag", "Pages")}${tick("hidden", "Characters", '<button class="settings-text-action">Reset</button>')}${tick("none", "Contents")}${tick("none", "A very long label that must wrap because it is far too long for this narrow list to hold on one line, truly")}</div>`;
const ticks = `<div style="width:320px;padding:16px" class="list-box">${tickList()}</div>
  <aside class="research-aside" style="width:320px;height:auto"><div class="research-panel stack list-box">${tickList()}</div></aside>
  <div class="popover menu list-box" style="position:static;width:300px;padding-inline:12px">${tickList()}</div>
  <div class="dialog dialog-normal stack gap-2" style="box-shadow:none"><div class="settings-page"><div class="project-settings list-box">${tickList()}</div></div></div>
  <div class="popover menu" id="inset" style="position:static;width:300px">${tickList(" tick-inset")}</div>`;

const contents = (px: number) => `<div id="sheet" style="font-size:${px}px;max-width:520px;color:var(--page-text, var(--text));font-family:Georgia, serif">${[
  ["Introduction", "1"],
  ["A chapter with a very long title that has to wrap onto a second and even a third line of the contents page before its dots begin", "128"],
  ["Ending", "340"],
].map(([title, number], i) => {
  const button = `<button>${title}<b data-base="t" style="display:inline-block;width:0;height:0"></b></button>`;
  return `<div class="row gap-1 contents-line flush">${i === 2 ? `<div class="indent">${button}</div>` : button}<span class="leader"></span><span class="row-value">${number}<b data-base="n" style="display:inline-block;width:0;height:0"></b></span></div>`;
}).join("")}</div>`;

const dashes = (count: number) => Array.from({ length: count }, (_, i) => `<button type="button" class="spy-line" data-row-id="c${i}" data-state="${i === 300 ? "active" : "idle"}" aria-label="Go to ${i}"></button>`).join("");
const rail = (count: number) => `<div style="display:flex;width:320px;height:600px;margin-left:100px"><aside class="research-aside is-fixed-head" style="width:320px;height:600px;box-sizing:border-box"><div class="research-stage stack gap-0" style="height:600px"><div class="rail-anchor research-rail"><div class="rail-box research-rail-box measured-block" style="--measured-height:600px"><div class="spy-rail" role="group" style="--spy-n:${count};--spy-gaps:${Math.max(count - 1, 1)}">${dashes(count)}</div></div></div><div class="research-body stack gap-4 has-rail">${"<p>Row</p>".repeat(60)}</div></div></aside></div>`;

const entry = (extra: string, id: string, open = false) => `<div class="entry-row ${extra}" ${open ? 'data-open=""' : ""}><button class="entry-main row" id="${id}">${circle}<span>Bibliography</span></button></div>`;
const sidebar = `<aside class="sidebar" style="width:254px;height:400px;flex-direction:column"><div class="stack gap-4 sidebar-body">
  <div class="entry-list-wrap">${entry("sidebar-entry", "mine")}${entry("sidebar-entry", "mineOpen", true)}</div>
  <div class="sidebar-groups">${entry("sidebar-entry", "inGroups")}<div class="sidebar-group list-view" data-group="research"><div class="entry-list">${entry("", "ref")}${entry("", "refOpen", true)}</div></div></div></div></aside>`;

type Sheet = { start: number | null; end: number; width: number; zoom: number; mode: "is-paged" | "is-continuous" };
const sheet = (a: Sheet) => `<main class="workspace" id="ws" style="--work-column-width:${600 * a.zoom}px;--paper-zoom:${a.zoom};${a.start === null ? "" : `--page-pad-start:${a.start}px;--page-pad-end:${a.end}px;`}display:flex;flex-direction:column;width:${a.width}px;max-width:none">
  <header class="topbar bar bar-main work-column" id="bar" style="--bar-height:48px"><span>Title</span><span style="margin-left:auto">Menu</span></header>
  <div class="writer-scroll" style="--paper-zoom:${a.zoom};scrollbar-width:none"><div class="editor-viewport ${a.mode} page-slide" id="vp" style="--page-width:${600 * a.zoom}px;--page-margin-left:40px;--page-margin-right:40px;--page-margin-top:20px;--page-margin-bottom:20px;--page-count:1;--page-height:200px;--page-gap:0px;--page-top-gap:8px;--line-paper-width:${600 * a.zoom}px"><div class="ruler-strip"><div class="document-ruler" id="ruler" style="height:24px;margin:0 auto;background:var(--page)"></div></div><div class="editor-paper" id="paper" style="background:var(--page)">text</div></div></div></main>`;
/** A7 gives each view its own --page-inset in editor.css and takes away the strip's own bleed; only the first
 * is needed here, since W26's strip rule already wins over today's. */
const A7 = ".editor-viewport { --page-inset: 2px; } .editor-viewport.is-paged { --page-inset: calc(16px * max(1, var(--paper-zoom, 1))); }";

const dropdown = `<div class="field-row"><span class="row-label">Font</span><div class="dropdown"><button type="button" class="dropdown-button"><span class="dropdown-value">Sans</span>${chevron}</button></div></div>`;
const controls = (place: string) => `<div data-place="${place}"><div class="field-row"><span class="row-label">Size</span><input type="number" class="number-field" value="12"></div>${dropdown}<div class="cluster"><button class="settings-text-action">Reset</button><button class="text-danger">Delete</button></div></div>`;
const everywhere = `<div class="modal-backdrop" style="position:static;display:block"><div class="dialog dialog-wide stack gap-5">${controls("dialog")}</div></div>
  <aside class="research-aside is-fixed-head" style="width:320px;height:300px"><header class="bar" style="--edge:0px"><strong class="panel-title">Setup</strong></header><div class="panel-body stack gap-1">${controls("docked panel")}</div></aside>
  <aside class="research-aside" style="width:320px"><div class="research-panel stack">${controls("research panel")}</div></aside>
  <div>${controls("bare")}</div>`;

/** Replaces the running app's page with the given markup, inside #root as the app's own screens are. */
async function show(page: Page, html: string) {
  await page.evaluate((markup) => {
    let root = document.querySelector<HTMLElement>("#root[data-pieces]");
    if (!root) {
      root = document.createElement("div");
      root.id = "root";
      root.dataset.pieces = "";
      document.getElementById("root")!.replaceWith(root);
    }
    root.innerHTML = markup;
  }, html);
  // A popover or a dialog draws itself in; measure it at rest.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
}

async function start(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
}

// ---- measuring ----------------------------------------------------------------------------------------------

type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number; cx: number; cy: number };
const boxes = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  }));
async function box(page: Page, selector: string): Promise<Box> {
  const found = await boxes(page, selector);
  if (!found.length) throw new Error(`nothing matches ${selector}`);
  return found[0];
}
const overlapping = (a: Box, b: Box) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

/** `faults.check(true, …)` says nothing; a false one is a fault. */
function faults() {
  const list: string[] = [];
  return {
    list,
    check(ok: boolean, what: string) { if (!ok) list.push(what); },
    same(value: number, want: number, what: string, within = 1) {
      if (!(Math.abs(value - want) <= within)) list.push(`${what}: ${value.toFixed(1)}, not ${want.toFixed(1)}`);
    },
  };
}

async function centres(page: Page, selectors: string[]) {
  const f = faults();
  const first = await box(page, selectors[0]);
  for (const selector of selectors.slice(1)) f.same((await box(page, selector)).cy, first.cy, `centre of ${selector} against ${selectors[0]}`);
  return f.list;
}

/** The window's header: groups inside it, nothing on top of anything, title, controls and X on one centre line. */
async function headFaults(page: Page) {
  const f = faults();
  const head = await box(page, ".dialog-head");
  const parts = await boxes(page, ".dialog-head > h2, .dialog-head > button, .dialog-aside button, .dialog-aside input, .dialog-aside span");
  const close = await box(page, ".dialog-head > .dialog-close");
  parts.forEach((a, i) => {
    // The X hangs into the padding by half its slot (.flush-end).
    const over = a.left === close.left && a.top === close.top ? 4 : 0;
    f.check(a.left >= head.left - 0.5 && a.right <= head.right + over + 0.5, `part ${i} leaves the header sideways`);
    parts.slice(i + 1).forEach((b, j) => f.check(!overlapping(a, b), `parts ${i} and ${i + j + 1} overlap`));
  });
  return [...f.list, ...(await centres(page, [".dialog-head > h2", ".dialog-aside", ".dialog-head > .dialog-close"]))];
}

async function grandHeight(page: Page, want: number) {
  const f = faults();
  f.same((await box(page, ".dialog-grand")).height, want, "height of the grand window");
  return f.list;
}

/** `column` is whether the thumbnail column should be there. */
async function paneFaults(page: Page, column: boolean) {
  const f = faults();
  const dialog = await box(page, ".dialog-preview");
  const host = await box(page, ".columns-host");
  const pane = await box(page, ".pane-split");
  const pad = await page.locator(".dialog-preview").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom) + parseFloat(getComputedStyle(el).borderBottomWidth));
  f.same(host.bottom, dialog.bottom - pad, "bottom of the columns host against the dialog's content");
  f.same(pane.bottom, host.bottom, "bottom of the pane against its host");
  f.check(pane.bottom <= (await page.evaluate(() => innerHeight)), "the pane is taller than the window");
  const first = await box(page, ".preview-thumbs");
  f.same(first.width, column ? 192 : 0, "width of the column");
  const took = await page.locator(".preview-thumbs button").first().evaluate((el: HTMLElement) => { el.focus(); return document.activeElement === el; });
  f.check(took === column, column ? "the column takes no focus" : "the hidden column takes focus");
  for (const side of column ? [".preview-thumbs", ".pdf-scroll"] : [".pdf-scroll"]) {
    const scrolls = await page.locator(side).evaluate((el) => el.scrollHeight > el.clientHeight + 1 && ["auto", "scroll"].includes(getComputedStyle(el).overflowY));
    f.check(scrolls, `${side} does not scroll`);
  }
  return f.list;
}

async function columnFaults(page: Page, columns: 1 | 2) {
  const f = faults();
  const groups = await page.locator(".columns-2 > section").evaluateAll((els) => els.map((el) => {
    const inner = el.firstElementChild!.getBoundingClientRect();
    return { x: Math.round(inner.left), top: inner.top, bottom: inner.bottom, fragments: el.getClientRects().length };
  }));
  const xs = [...new Set(groups.map((g) => g.x))];
  f.same(xs.length, columns, "number of columns", 0);
  groups.forEach((g, i) => f.check(g.fragments === 1, `group ${i + 1} is split`));
  for (const x of xs) {
    const column = groups.filter((g) => g.x === x);
    column.slice(1).forEach((g, i) => f.same(g.top - column[i].bottom, 32, `space under group at y ${column[i].top}`, 0.5));
    f.same(column[0].top, groups[0].top, "tops of the columns", 0.5);
  }
  return f.list;
}

/** Each line: the name left and in the sheet's own type, number and dots on the name's last line. */
async function contentsFaults(page: Page) {
  const f = faults();
  const found = await page.locator(".contents-line").evaluateAll((lines) => {
    const sheet = getComputedStyle(document.getElementById("sheet")!);
    return lines.map((line) => {
      const rect = (s: string) => line.querySelector(s)!.getBoundingClientRect();
      const button = line.querySelector("button")!;
      const range = document.createRange();
      range.selectNodeContents(button.firstChild!);
      const style = getComputedStyle(button);
      const text = [...range.getClientRects()];
      return {
        line: line.getBoundingClientRect().toJSON(), button: rect("button").toJSON(),
        left: Math.min(...text.map((r) => r.left)), textLines: new Set(text.map((r) => Math.round(r.top))).size,
        name: rect('[data-base="t"]').bottom, number: rect('[data-base="n"]').bottom, leader: rect(".leader").bottom,
        own: style.fontFamily === sheet.fontFamily && style.color === sheet.color && style.fontSize === sheet.fontSize && style.textAlign !== "center",
      };
    });
  });
  found.forEach((line, i) => {
    f.check(line.own, `line ${i + 1}: the name is not left in the sheet's font, size and colour`);
    f.same(line.left, line.line.left + (i === 2 ? 24 : 0), `line ${i + 1}: left edge of the name`);
    f.check(line.line.height >= 31.5, `line ${i + 1} is ${line.line.height} px high`);
    f.same(line.number, line.name, `line ${i + 1}: baseline of the number against the name's last line`);
    f.same(line.leader, line.name, `line ${i + 1}: the dots against the name's last line`, 2);
    if (line.textLines === 1) f.same(line.button.y + line.button.height / 2, line.line.y + line.line.height / 2, `line ${i + 1}: the name's centre`, 1.5);
  });
  f.check(found[1].textLines > 1, "the long title does not wrap");
  return f.list;
}

/** The rail when full: it scrolls, and its first and last dash can be brought wholly into reach. */
async function fullRailFaults(page: Page, selector: string) {
  const f = faults();
  const railBox = page.locator(selector);
  const before = await boxes(page, `${selector} .spy-line`);
  await railBox.evaluate((el) => el.setAttribute("data-full", ""));
  const after = await boxes(page, `${selector} .spy-line`);
  f.same(after[0].right, before[0].right, "right edge of the dashes, full against not full", 0.5);
  after.slice(1).forEach((dash, i) => f.same(dash.cy - after[i].cy, 12, `pitch after dash ${i + 1}`, 0.5));
  f.check(await railBox.evaluate((el) => el.scrollHeight > el.clientHeight + 1), "the full rail does not scroll");
  for (const [at, index] of [["start", 0], ["end", -1]] as const) {
    const reach = await railBox.evaluate((el, [at, index]) => {
      el.scrollTop = at === "start" ? 0 : el.scrollHeight;
      const dash = [...el.querySelectorAll<HTMLElement>(".spy-line")].at(index as number)!;
      const d = dash.getBoundingClientRect();
      const x = d.left + d.width / 2, y = d.top + d.height / 2;
      const view = el.getBoundingClientRect();
      // Its hit area is one pitch tall: 5 px above and below the line's middle must all be the dash.
      return { in: y - 6 >= view.top - 0.5 && y + 6 <= view.bottom + 0.5, hit: [-5, 0, 5].every((dy) => document.elementFromPoint(x, y + dy) === dash) };
    }, [at, index] as const);
    f.check(reach.in && reach.hit, `the ${at === "start" ? "first" : "last"} dash is out of reach`);
  }
  await railBox.evaluate((el) => el.removeAttribute("data-full"));
  return f.list;
}

const LOOKS = [
  "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderTopStyle", "borderRightStyle", "borderBottomStyle",
  "borderLeftStyle", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor", "borderTopLeftRadius",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "fontFamily", "fontSize", "fontWeight", "lineHeight",
  "color", "backgroundColor", "textDecorationLine", "textAlign",
] as const;
const look = (page: Page, selector: string): Promise<Record<string, string>> =>
  page.locator(selector).first().evaluate((el, names) => {
    const style = getComputedStyle(el);
    return { ...Object.fromEntries(names.map((n) => [n, style[n]])), height: String(el.getBoundingClientRect().height) };
  }, LOOKS);
function differences(mine: Record<string, string>, theirs: Record<string, string>, what: string, skip: string[] = []) {
  return Object.keys(theirs).filter((k) => !skip.includes(k) && mine[k] !== theirs[k]).map((k) => `${what}: ${k} is ${mine[k]}, not ${theirs[k]}`);
}

/** The computed looks of a real number box, text button and dropdown button in Settings. */
async function settingsLooks(page: Page) {
  await openProjectWithEntry(page, "Settings looks");
  const dialog = await openSettings(page);
  const wanted = {
    number: ".settings-page input.number-field",
    text: ".project-settings button.settings-text-action:enabled:not(.settings-scope-reserve)",
    dropdown: ".project-settings .dropdown-button:enabled",
  };
  const found: Partial<Record<keyof typeof wanted, Record<string, string>>> = {};
  const tabs = await dialog.getByRole("tab").allTextContents();
  for (const tab of tabs) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    for (const key of Object.keys(wanted) as (keyof typeof wanted)[]) {
      if (found[key] || !(await page.locator(wanted[key]).count())) continue;
      await page.mouse.move(0, 0);
      found[key] = await look(page, wanted[key]);
    }
  }
  expect(Object.keys(found).sort(), "the real Settings controls to compare with").toEqual(["dropdown", "number", "text"]);
  await closeSettings(page);
  return found as Record<keyof typeof wanted, Record<string, string>>;
}

async function controlFaults(page: Page, real: Awaited<ReturnType<typeof settingsLooks>>) {
  const out: string[] = [];
  // Not compared: text alignment (a Research panel aligns its buttons' words left; the button is as wide as
  // its words).
  const skip = ["textAlign"];
  for (const place of ["dialog", "docked panel", "research panel", "bare"]) {
    const at = `[data-place="${place}"]`;
    out.push(...differences(await look(page, `${at} .number-field`), real.number, `number box, ${place}`, skip));
    out.push(...differences(await look(page, `${at} .settings-text-action`), real.text, `text button, ${place}`, skip));
    out.push(...differences(await look(page, `${at} .text-danger`), real.text, `danger button, ${place}`,
      [...skip, "color", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor"]));
    // A dropdown's box: all four sides, padding and height.
    const mine = await look(page, `${at} .dropdown-button`);
    const sides = Object.fromEntries(Object.entries(real.dropdown).filter(([k]) => /^(border|padding|height)/.test(k)));
    out.push(...differences(mine, sides, `dropdown, ${place}`));
  }
  return out;
}

/** Takes a shipped rule away (`to` null) or rewrites its selector: what a style tag added on top cannot do. */
async function doctor(page: Page, from: string, to: string | null) {
  const hits = await page.evaluate(([from, to]) => {
    let count = 0;
    const walk = (owner: CSSStyleSheet | CSSGroupingRule) => {
      for (let i = owner.cssRules.length - 1; i >= 0; i--) {
        const rule = owner.cssRules[i];
        if (rule instanceof CSSStyleRule) {
          if (!rule.selectorText.includes(from!)) continue;
          count++;
          if (to === null) owner.deleteRule(i);
          else rule.selectorText = rule.selectorText.split(from!).join(to);
        } else if ("cssRules" in rule) walk(rule as CSSGroupingRule);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet);
    return count;
  }, [from, to] as const);
  expect(hits, `a shipped rule naming ${from}`).toBeGreaterThan(0);
}

// ---- the pieces ---------------------------------------------------------------------------------------------

test("the grand window: one centre line, a capped height, a fixed top", async ({ page }) => {
  await start(page);
  for (const [width, height, want] of [[1440, 900, 800], [1240, 840, 760], [2560, 1415, 800], [1440, 700, 620]]) {
    await page.setViewportSize({ width, height });
    await show(page, grand);
    expect(await centres(page, ["#t", "#search", ".dialog-close"])).toEqual([]);
    expect((await box(page, "#search")).height).toBe(32);
    expect(await grandHeight(page, want)).toEqual([]);
    const top = (await box(page, ".dialog-grand")).top;
    expect(await page.locator(".long-body").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await show(page, grandShort);
    expect((await box(page, ".dialog-grand")).top).toBeCloseTo(top, 0);
  }
});

test("the preview window: header on one line, height at the cap, the page box keeps its width", async ({ page }) => {
  await start(page);
  await show(page, preview);
  expect(await centres(page, ["#back", "#t", "#pageBox", "#save", ".dialog-close"])).toEqual([]);
  expect((await box(page, ".dialog-preview")).height).toBeCloseTo(800, 0);
  const inDialog = (await box(page, "#pageBox")).width;
  expect(inDialog).toBeCloseTo(57, 0);
  expect((await box(page, "#outsideBox")).width).toBeCloseTo(inDialog, 0);
});

test("the header wraps inside itself in a narrow window", async ({ page }) => {
  await start(page);
  for (const [width, markup] of [[620, preview], [520, preview], [850, grandWrap], [620, grandWrap]] as const) {
    await page.setViewportSize({ width, height: 600 });
    await show(page, markup);
    expect(await headFaults(page), `${width} wide`).toEqual([]);
  }
});

test("pane split: fills the height, one 192 px column, gone when narrow or off", async ({ page }) => {
  await start(page);
  for (const [width, height, column] of [[1240, 840, true], [1440, 900, true], [2560, 1415, true], [850, 600, false]] as const) {
    await page.setViewportSize({ width, height });
    await show(page, preview);
    expect(await paneFaults(page, column), `${width} wide`).toEqual([]);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await show(page, preview.replace('class="pane-split"', 'class="pane-split" data-rail="off"'));
  expect(await paneFaults(page, false), "rail off").toEqual([]);
});

test("fill box takes the height left and the result line stays inside", async ({ page }) => {
  await start(page);
  await show(page, printing);
  expect((await box(page, ".fill-box")).height).toBeCloseTo(589, 0);
  expect(await inside(page, [".dialog-result"])).toEqual([]);
  expect((await box(page, ".dialog-result")).bottom).toBeLessThanOrEqual((await box(page, ".dialog")).bottom - 32);
});

test("choice list: a long name wraps inside, names on the title's edge", async ({ page }) => {
  await start(page);
  for (const [size, width] of [["normal", 420], ["medium", 560]] as const) {
    await show(page, choice(size));
    expect((await box(page, ".dialog")).width).toBeCloseTo(width, 0);
    expect(await inside(page, [".choice-text", ".choice-actions button"])).toEqual([]);
    const title = (await box(page, "#t")).left;
    const content = (await box(page, ".dialog-body")).right;
    for (const row of await boxes(page, ".choice-text")) {
      expect(row.left).toBeCloseTo(title, 0);
      expect(row.right).toBeLessThanOrEqual(content + 0.5);
    }
    expect(await page.locator(".choice-row").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0);
  }
});

test("panel body: rows flush with the title, rings clear, nothing sideways", async ({ page }) => {
  await start(page, 1240, 840);
  await show(page, panel);
  const body = page.locator("#body");
  expect(await body.evaluate((el) => [el.scrollHeight > el.clientHeight, el.scrollWidth <= el.clientWidth])).toEqual([true, true]);
  for (const row of await boxes(page, ".field-row.plain")) expect(row.height).toBeCloseTo(32, 0);
  // .fold-row and .field-row
  const [fold, title, chevronBox, trail, wrapRow, wrapCtl, label] = await Promise.all(
    ["#fold", "#fold .fold-title", "#fold .group-chevron", "#trail", "#wrapRow", "#wrapCtl", "#wrapRow .row-label"].map((s) => box(page, s)));
  const content = await body.evaluate((el) => {
    const style = getComputedStyle(el);
    return el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });
  expect(fold.width).toBeCloseTo(content, 0);
  expect(fold.height).toBeCloseTo(32, 0);
  expect((await ink(page.locator("#fold .fold-title"))).left).toBeCloseTo((await ink(page.locator("#ptitle"))).left, 0);
  expect(chevronBox.left - title.right).toBeCloseTo(8, 0);
  expect(trail.right).toBeCloseTo(fold.right, 0);
  expect(wrapCtl.left).toBeCloseTo(wrapRow.left, 0);
  expect(wrapCtl.top).toBeGreaterThanOrEqual(label.bottom - 0.5);
  expect(await inside(page, ["#fold", "#body .number-field", "#wrapCtl", "#last"])).toEqual([]);
});

// C9 mounts the comment rail beside the writer's scroller, after it.
test("a rail anchor after its scroller: the box stands over the scroller", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProjectWithEntry(page, "Rail after");
  await page.locator(".writer-scroll").evaluate((el, spy) => {
    el.insertAdjacentHTML("afterend", `<div class="rail-anchor is-after"><div class="rail-box measured-block">${spy}</div></div>`);
  }, `<div class="spy-rail" role="group" style="--spy-n:20;--spy-gaps:19">${dashes(20)}</div>`);
  for (const [width, height] of [[1440, 900], [850, 600]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      const tall = document.querySelector(".writer-scroll")!.getBoundingClientRect().height;
      document.querySelector<HTMLElement>(".rail-anchor.is-after > .rail-box")!.style.setProperty("--measured-height", `${tall}px`);
    });
    const scroller = await box(page, ".writer-scroll"), railBox = await box(page, ".rail-anchor.is-after > .rail-box");
    expect(Math.abs(railBox.top - scroller.top), `top at ${width}`).toBeLessThanOrEqual(1);
    expect(Math.abs(railBox.bottom - scroller.bottom), `bottom at ${width}`).toBeLessThanOrEqual(1);
  }
});

// F4: Page header and Page footer beside the number box, the dropdown and a checkbox.
test("field rows: a text field is as high as every other control", async ({ page }) => {
  await start(page);
  await show(page, `<aside class="research-aside is-fixed-head" style="width:390px;height:400px;box-sizing:border-box"><div class="panel-body stack gap-1">
    <div class="field-row"><span class="row-label">Page header</span><input type="text" value="Text"></div>
    <div class="field-row"><span class="row-label">Page footer</span><input value="Text"></div>
    <div class="field-row"><span class="row-label">Size</span><input type="number" class="number-field" value="12"></div>${dropdown}
    <div class="field-row"><span class="row-label">First page</span><input type="checkbox"></div></div></aside>`);
  for (const font of ["system-ui", "Futura"]) {
    await page.evaluate((name) => document.documentElement.style.setProperty("--ui-font", name), font);
    expect((await boxes(page, ".field-row")).map((row) => row.height), font).toEqual([32, 32, 32, 32, 32]);
  }
});

// L3: "Look up" beside its field.
test("field rows: a field that comes first keeps its button beside it until there is no room", async ({ page }) => {
  await start(page);
  const lookup = (width: number) => `<aside class="research-aside" style="width:${width}px;box-sizing:border-box"><div class="research-panel stack"><div class="field-row"><input type="text" id="field" aria-label="DOI or ISBN"><button class="settings-text-action" id="look">Look up</button></div></div></aside>`;
  await show(page, lookup(390));
  expect((await box(page, ".field-row")).height).toBeCloseTo(32, 0);
  expect(await centres(page, ["#field", "#look"])).toEqual([]);
  await show(page, lookup(260));
  expect((await box(page, "#look")).top).toBeGreaterThanOrEqual((await box(page, "#field")).bottom - 0.5);
});

test("two columns from 992 px, never splitting a group", async ({ page }) => {
  await start(page);
  // With each, the height the columns wrap at: the taller column of the best split in order, and a little.
  for (const [heights, wrap] of [[[260, 90, 180, 120, 200, 70], 628], [[260, 90, 32, 120, 200, 70], 488]] as const) {
    const markup = (width: number) => `<div class="columns-host" style="width:${width}px"><div class="columns-2" style="--measured-height:${wrap}px">${heights
      .map((h, i) => `<section><div style="height:${h}px;background:var(--surface)">Group ${i + 1}</div></section>`).join("")}</div></div>`;
    await show(page, markup(991));
    expect(await columnFaults(page, 1)).toEqual([]);
    await show(page, markup(992));
    expect(await columnFaults(page, 2)).toEqual([]);
  }
});

test("tick rows: one height, boxes level, a row with no grip on the heading's edge", async ({ page }) => {
  await start(page);
  await show(page, ticks);
  const lists = await page.locator(".list-box").evaluateAll((els) => els.map((list) => {
    const range = document.createRange();
    range.selectNodeContents(list.querySelector("[data-head]")!);
    return {
      head: range.getBoundingClientRect().left,
      rows: [...list.querySelectorAll<HTMLElement>(".tick-row")].map((row) => {
        const r = row.getBoundingClientRect(), b = row.querySelector("input")!.getBoundingClientRect();
        return { mode: row.dataset.mode!, height: r.height, box: b.left, off: b.top + b.height / 2 - (r.top + r.height / 2) };
      }),
    };
  }));
  expect(lists).toHaveLength(4);
  for (const list of lists) {
    // The last row's label wraps on purpose.
    for (const row of list.rows.slice(0, -1)) expect(row.height).toBeCloseTo(32, 0);
    for (const row of list.rows) expect(Math.abs(row.off)).toBeLessThanOrEqual(1);
    const gripped = list.rows.filter((r) => r.mode !== "none").map((r) => r.box);
    expect(Math.max(...gripped) - Math.min(...gripped)).toBeLessThanOrEqual(0.5);
    for (const row of list.rows.filter((r) => r.mode === "none")) expect(row.box).toBeCloseTo(list.head, 0);
  }
  // In a menu, whose box gives no inset, `tick-inset` starts the boxes at the menu's own edge.
  const menu = await page.locator("#inset").evaluate((el) => el.getBoundingClientRect().left + el.clientLeft);
  const bare = await page.locator('#inset .tick-row[data-mode="none"] input').first().boundingBox();
  expect(bare!.x - menu).toBeCloseTo(12, 0);
});

test("contents line: name left in the sheet's type, number and dots on its last line", async ({ page }) => {
  await start(page);
  for (const px of [13, 17, 24]) {
    await show(page, contents(px));
    expect(await contentsFaults(page), `${px} px`).toEqual([]);
  }
});

test("rail: even pitch while it fits; full, it scrolls with both ends in reach", async ({ page }) => {
  await start(page);
  for (const count of [20, 49]) {
    await show(page, rail(count));
    const lines = await boxes(page, ".spy-line");
    lines.slice(1).forEach((line, i) => expect(line.cy - lines[i].cy).toBeCloseTo(12, 0));
    expect((lines[0].top + lines.at(-1)!.bottom) / 2).toBeCloseTo((await box(page, ".spy-rail")).cy, 0);
  }
  await show(page, rail(400));
  expect(await fullRailFaults(page, ".spy-rail")).toEqual([]);
});

test("the Research panel's rail: with more dashes than it can hold it is a full rail, and keeps its place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openProjectWithEntry(page, "Rail");
  await setPageView(page, false);
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  const items = Array.from({ length: 60 }, (_, i) => ({
    id: `s${i}`, type: "book", title: `Source number ${i + 1}`, author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press", "publisher-place": "Place", issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({ name: "many.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(items)) });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(60);
  await page.setViewportSize({ width: 850, height: 600 });
  const lines = page.locator(".research-rail .spy-line");
  await expect(lines).toHaveCount(60);
  await expect(page.locator("[data-full]")).toHaveCount(1);
  expect(await fullRailFaults(page, ".research-rail .spy-rail")).toEqual([]);
});

test("a key press moves no dash, wherever the rail's mark stands", async ({ page }) => {
  await start(page);
  await show(page, '<div class="comment-rail" data-spy-key style="height:200px;position:relative"><div class="spy-rail"><button type="button" class="spy-line" data-state="idle"></button></div></div>');
  expect(await page.locator(".spy-line").evaluate((el) => getComputedStyle(el).transitionProperty)).toBe("none");
});

test("sidebar entry: the same look as a row in a group, at rest, open and hovered", async ({ page }) => {
  await start(page);
  await show(page, sidebar);
  // A row in a list view ends at the rail's gutter (no end padding); outside the groups a row keeps --edge.
  const gutter = ["paddingRight"];
  const compare = async (mine: string, theirs: string) => {
    await page.mouse.move(1000, 800);
    expect(differences(await look(page, mine), await look(page, theirs), mine, gutter)).toEqual([]);
    expect((await box(page, `${mine} svg`)).left).toBeCloseTo((await box(page, `${theirs} svg`)).left, 0);
  };
  await compare("#mine", "#ref");
  await compare("#mineOpen", "#refOpen");
  await compare("#inGroups", "#ref");
  for (const id of ["#mine", "#inGroups", "#ref"]) await expect(page.locator(id)).toHaveCSS("text-shadow", "none");
  const hovered = async (id: string) => {
    await page.locator(id).hover();
    await page.waitForTimeout(400);
    return look(page, id).then(async (l) => ({ ...l, shadow: await page.locator(id).evaluate((el) => getComputedStyle(el).textShadow) }));
  };
  const reference = await hovered("#ref");
  expect(reference.shadow).not.toBe("none");
  expect(differences(await hovered("#mine"), reference, "hovered", gutter)).toEqual([]);
  expect(differences(await hovered("#inGroups"), reference, "hovered, in the groups", gutter)).toEqual([]);
});

test("paper, ruler and bars share one centre, however the page is padded", async ({ page }) => {
  await start(page, 2560, 1415);
  await page.addStyleTag({ content: A7 });
  const middle = async (width: number) => {
    const bar = await page.locator("#bar").evaluate((el) => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return { left: parseFloat(s.paddingLeft), right: parseFloat(s.paddingRight), x: r.left };
    });
    return { ...bar, band: bar.x + bar.left + (width - bar.left - bar.right) / 2, paper: (await box(page, "#paper")).cx, ruler: (await box(page, "#ruler")).cx };
  };
  for (const mode of ["is-paged", "is-continuous"] as const)
    for (const zoom of [1, 1.5])
      for (const [start_, end] of [[0, 0], [200, 0], [0, 300], [120, 40], [300, 0]]) {
        const what = `${mode} zoom ${zoom} pads ${start_}/${end}`;
        await show(page, sheet({ start: start_, end, width: 1600, zoom, mode }));
        const at = await middle(1600);
        expect(at.paper, `${what}: paper against the bar's band`).toBeCloseTo(at.band, 0);
        expect(at.ruler, `${what}: ruler against the paper`).toBeCloseTo(at.paper, 0);
        expect(at.left + at.right).toBeCloseTo(1600 - 600 * zoom, 0);
      }
  // A band pushed past the edge stops 24 px inside it; the two pads stay complementary.
  await show(page, sheet({ start: 200, end: 0, width: 700, zoom: 1, mode: "is-paged" }));
  const clamped = await middle(700);
  expect([clamped.left, clamped.right]).toEqual([76, 24]);
  // Unset pads equal today's rule: the column in the middle, at least the bar's edge in.
  for (const width of [620, 1600]) {
    await show(page, sheet({ start: null, end: 0, width, zoom: 1, mode: "is-paged" }));
    const at = await middle(width);
    const want = Math.max(24, (width - 600) / 2);
    expect([at.left, at.right]).toEqual([want, want]);
  }
  // Paper drops the pads.
  await show(page, sheet({ start: 200, end: 0, width: 1600, zoom: 1, mode: "is-paged" }));
  await page.emulateMedia({ media: "print" });
  const printed = await page.locator("#vp").evaluate((el) => [getComputedStyle(el).paddingLeft, getComputedStyle(el).paddingRight]);
  expect(printed[0]).toBe(printed[1]);
});

test("a text box looks like an input, inside and outside a panel", async ({ page }) => {
  await start(page);
  await show(page, `<div style="padding:16px;width:320px;font-family:var(--ui-font)"><input id="in" value="Text"><textarea class="text-box" id="ta" rows="3">Text</textarea></div>
    <article class="panel" style="width:280px"><input id="inPanel" value="Text"><textarea class="text-box" id="taPanel" rows="3">Text</textarea></article>
    <aside class="research-aside" style="width:320px"><div class="research-panel stack"><input id="inResearch" value="Text"><textarea class="text-box" id="taResearch" rows="3">Text</textarea></div></aside>`);
  for (const [mine, theirs] of [["#ta", "#in"], ["#taPanel", "#inPanel"]]) {
    expect(differences(await look(page, mine), await look(page, theirs), mine, ["height", "textAlign"])).toEqual([]);
    // It takes its container's width; how wide an input is stays each screen's business.
    expect(await page.locator(mine).evaluate((el) => {
      const host = el.parentElement!, style = getComputedStyle(host);
      return Math.abs(el.getBoundingClientRect().width - (host.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)));
    })).toBeLessThanOrEqual(0.5);
  }
  // The focus mark of a field is its bottom edge in the accent colour.
  const edge = (id: string) => page.locator(id).evaluate((el) => getComputedStyle(el).borderBottomColor);
  const rest = await edge("#ta");
  await page.locator("#in").focus();
  const focused = await edge("#in");
  expect(focused).not.toBe(rest);
  await page.locator("#ta").focus();
  await expect(page.locator("#ta")).toHaveCSS("border-bottom-color", focused);
  // Inside the Research panel the panel's own field rule still wins.
  expect((await look(page, "#taResearch")).paddingLeft).toBe((await look(page, "#inResearch")).paddingLeft);
});

test("measured and off-screen boxes stand where they are told and take no room", async ({ page }) => {
  await start(page);
  await show(page, `<div id="frame" style="position:relative;width:800px;height:600px"><div class="out-of-flow" style="--measured-top:10px;--measured-left:20px;--measured-width:300px;--measured-height:200px">x</div><div class="offscreen" style="width:280px">hidden text</div><p id="next" style="margin:0">Next</p></div>`);
  const frame = await box(page, "#frame"), of = await box(page, ".out-of-flow");
  expect([of.left - frame.left, of.top - frame.top, of.width, of.height]).toEqual([20, 10, 300, 200]);
  expect((await box(page, "#next")).top).toBeCloseTo(frame.top, 0);
  await expect(page.locator(".offscreen")).toBeHidden();
});

test("comment highlights keep the page's text readable, light and dark", async ({ page }) => {
  await start(page);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await show(page, ["--comment-hl", "--comment-hl-selected"].map((name) => `<div class="editor-paper" style="background:var(--page)"><div class="writing-surface" style="color:var(--page-text, var(--text))"><mark style="background:var(${name});color:inherit">Text</mark></div></div>`).join(""));
    const ratios = await page.locator("mark").evaluateAll((marks) => marks.map((mark) => {
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const paint = (...colours: string[]) => {
        canvas.clearRect(0, 0, 1, 1);
        for (const colour of colours) { canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1); }
        const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const behind = paint(getComputedStyle(mark.closest(".editor-paper")!).backgroundColor, getComputedStyle(mark).backgroundColor);
      const text = paint(getComputedStyle(mark).color);
      return (Math.max(behind, text) + 0.05) / (Math.min(behind, text) + 0.05);
    }));
    for (const ratio of ratios) expect(ratio, scheme).toBeGreaterThanOrEqual(4.5);
  }
});

test("number box, text button and dropdown look as in Settings wherever they stand", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const real = await settingsLooks(page);
  await show(page, everywhere);
  expect(await controlFaults(page, real)).toEqual([]);
});

// ---- controls: each fault is put into the live page and must be reported -------------------------------------

test("control: a header at flex-start loses its centre line", async ({ page }) => {
  await start(page);
  await show(page, grand);
  await page.addStyleTag({ content: ".dialog-head { align-items: flex-start !important; }" });
  expect(await centres(page, ["#t", "#search", ".dialog-close"])).not.toEqual([]);
});

test("control: a grand window with no cap is not 620 px high in a short window", async ({ page }) => {
  await start(page, 1440, 700);
  await show(page, grand);
  await page.addStyleTag({ content: ".dialog.dialog-grand { max-height: none !important; }" });
  expect(await grandHeight(page, 620)).not.toEqual([]);
});

test("control: with no full-rail rule the last dash is out of reach", async ({ page }) => {
  await start(page);
  await show(page, rail(400));
  await doctor(page, ".spy-rail[data-full]", null);
  expect((await fullRailFaults(page, ".spy-rail")).join("\n")).toContain("the last dash is out of reach");
});

test("control: a single-class text button is the wrong size in a research panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const real = await settingsLooks(page);
  await show(page, everywhere);
  await doctor(page, ".settings-text-action.settings-text-action", ".settings-text-action");
  expect((await controlFaults(page, real)).join("\n")).toContain("text button, research panel");
});

// Today the bundle holds research.css first, so a single class would win by order; put ahead of it, it loses.
test("control: a single .field-row before .dropdown-button loses the box to a later Research stylesheet", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const real = await settingsLooks(page);
  await show(page, everywhere);
  await page.evaluate(() => {
    const single: string[] = [];
    for (const sheet of document.styleSheets)
      for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
        const rule = sheet.cssRules[i];
        if (rule instanceof CSSStyleRule && rule.selectorText.includes(".field-row.field-row .dropdown-button")) {
          single.unshift(rule.cssText.split(".field-row.field-row").join(".field-row"));
          sheet.deleteRule(i);
        }
      }
    single.reverse().forEach((css) => document.styleSheets[0].insertRule(css, 0));
  });
  expect((await controlFaults(page, real)).join("\n")).toContain("dropdown, research panel: borderTop");
});

test("control: a contents line centred puts the number off the name's last line", async ({ page }) => {
  await start(page);
  await show(page, contents(17));
  await page.addStyleTag({ content: ".contents-line { align-items: center !important; }" });
  expect((await contentsFaults(page)).join("\n")).toContain("line 2: baseline of the number");
});

test("control: a host that does not pass its height on lets the pane outgrow the window", async ({ page }) => {
  await start(page);
  await show(page, preview);
  await doctor(page, ".columns-host:has(> .pane-split)", ".columns-host.never");
  expect((await paneFaults(page, true)).join("\n")).toContain("taller than the window");
});

test("control: header groups that may not wrap overlap", async ({ page }) => {
  await start(page, 620, 600);
  await show(page, grandWrap);
  await page.addStyleTag({ content: ".dialog-aside > * { flex-wrap: nowrap !important; }" });
  expect((await headFaults(page)).join("\n")).toMatch(/overlap|leaves the header/);
});

test("control: one shared pad on the work column takes the bar off the paper's centre", async ({ page }) => {
  await start(page, 2560, 1415);
  await page.addStyleTag({ content: A7 + ".work-column { padding-inline: max(var(--edge), calc((100% - var(--work-column-width, 100%)) / 2)) !important; }" });
  await show(page, sheet({ start: 200, end: 0, width: 1600, zoom: 1, mode: "is-paged" }));
  const bar = await page.locator("#bar").evaluate((el) => {
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    return r.left + parseFloat(s.paddingLeft) + (r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) / 2;
  });
  expect(Math.abs((await box(page, "#paper")).cx - bar)).toBeGreaterThan(50);
});

test("control: a slide that is not screen-only keeps its pads on paper", async ({ page }) => {
  await start(page, 2560, 1415);
  await page.addStyleTag({ content: A7 + ".editor-viewport.page-slide { padding-inline: calc(var(--page-inset) + var(--page-pad-start, 0px)) calc(var(--page-inset) + var(--page-pad-end, 0px)) !important; }" });
  await show(page, sheet({ start: 200, end: 0, width: 1600, zoom: 1, mode: "is-paged" }));
  await page.emulateMedia({ media: "print" });
  const printed = await page.locator("#vp").evaluate((el) => [getComputedStyle(el).paddingLeft, getComputedStyle(el).paddingRight]);
  expect(printed[0]).not.toBe(printed[1]);
});
