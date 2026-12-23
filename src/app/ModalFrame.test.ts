import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { X } from "lucide-react";
import { LogoMark } from "../components/LogoMark";
import { ChoiceList, DialogResult, ModalFrame, ProjectDialogs, type ChoiceDialog } from "./ProjectDialogs";

// The frame reads document.activeElement when it is first drawn; there is no DOM here.
beforeAll(() => vi.stubGlobal("document", { activeElement: null }));
afterAll(() => vi.unstubAllGlobals());

const BRAND =
  '<div class="eyebrow dialog-brand" role="img" aria-label="Writing Software">' +
  renderToStaticMarkup(h(LogoMark, { height: 16 })) +
  "</div>";
const ICON = renderToStaticMarkup(h(X, { size: 16, "aria-hidden": "true" }));
const close = (classes: string) => `<button type="button" class="${classes}" aria-label="Close">${ICON}</button>`;
/** React's generated ids differ from render to render, so they read as ID. */
const markup = (element: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(element).replace(/(aria-labelledby|id)="_R_\w*_"/g, '$1="ID"');
const nothing = () => {};

const frame = (props: Partial<Parameters<typeof ModalFrame>[0]>) =>
  markup(h(ModalFrame, { title: "T", onCancel: nothing, ...props, children: h("p", null, "B") }));
const box = (size: string, inside: string, backdrop = "modal-backdrop") =>
  `<div class="${backdrop}"><div class="dialog dialog-${size} stack gap-5" role="dialog" aria-modal="true" aria-labelledby="ID" tabindex="-1">${BRAND}${inside}</div></div>`;

describe("ModalFrame", () => {
  it("draws the normal, medium and wide sizes as before: title, body, then the X", () => {
    const inside = `<h2 id="ID">T</h2><p>B</p>${close("dialog-close icon-grow")}`;
    expect(frame({})).toBe(box("normal", inside));
    expect(frame({ size: "medium" })).toBe(box("medium", inside));
    expect(frame({ size: "wide" })).toBe(box("wide", inside));
  });

  it("gives the two large sizes one header row (lead, title, aside, X) and then the body", () => {
    for (const size of ["grand", "preview"] as const) {
      const head =
        '<div class="dialog-head"><button>Back</button><h2 id="ID">T</h2><div class="dialog-aside"><input type="search"/></div>' +
        close("dialog-close icon-grow slot flush-end") +
        "</div>";
      expect(frame({ size, lead: h("button", null, "Back"), aside: h("input", { type: "search" }) })).toBe(box(size, `${head}<p>B</p>`));
    }
  });

  it("keeps the header row, with an empty aside, when a large window gives neither", () => {
    expect(frame({ size: "grand" })).toContain(
      `<div class="dialog-head"><h2 id="ID">T</h2><div class="dialog-aside"></div>${close("dialog-close icon-grow slot flush-end")}</div><p>B</p>`,
    );
  });

  it("holds a pinned window at the top", () => {
    expect(frame({ size: "grand", pinned: true }).startsWith('<div class="modal-backdrop is-pinned">')).toBe(true);
    expect(frame({ size: "grand" })).not.toContain("is-pinned");
  });
});

const rows = [
  { id: "a", name: "First", note: "Saved today", actions: [{ label: "Save a copy", run: nothing }, { label: "Remove", run: nothing, destructive: true }] },
  { id: "b", name: "Second", actions: [{ label: "Restore", run: nothing, disabled: true }] },
];

describe("ChoiceList and DialogResult", () => {
  it("draws each row as its name, one quiet line and its buttons", () => {
    expect(renderToStaticMarkup(h(ChoiceList, { rows }))).toBe(
      '<div class="choice-list stack gap-2" role="list">' +
        '<div class="choice-row" role="listitem"><div class="choice-text"><span>First</span><span class="quiet-note">Saved today</span></div>' +
        '<div class="choice-actions"><button type="button" class="settings-text-action">Save a copy</button><button type="button" class="text-danger">Remove</button></div></div>' +
        '<div class="choice-row" role="listitem"><div class="choice-text"><span>Second</span></div>' +
        '<div class="choice-actions"><button type="button" class="settings-text-action" disabled="">Restore</button></div></div>' +
        "</div>",
    );
  });

  it("keeps the status line in the page, quiet with words and hidden without", () => {
    expect(renderToStaticMarkup(h(DialogResult, { text: "Could not remove it." }))).toBe(
      '<p role="status" class="dialog-result quiet-note">Could not remove it.</p>',
    );
    expect(renderToStaticMarkup(h(DialogResult, { text: "" }))).toBe('<p role="status" class="dialog-result visually-hidden"></p>');
  });

  const dialog = (choice: ChoiceDialog) =>
    markup(h(ProjectDialogs, { name: null, choice, busy: false, setName: nothing, setChoice: nothing, setBusy: nothing, run: async () => {} }));
  const actions =
    '<div class="dialog-actions cluster gap-4"><button type="button">Cancel</button><button type="button" class="primary destructive">Go</button></div>';
  const choice: ChoiceDialog = { title: "C", body: "Body", actions: [{ label: "Go", run: nothing, primary: true, destructive: true }] };

  it("puts the status line between the text and the buttons", () => {
    expect(dialog(choice)).toContain(`<p class="dialog-body">Body</p><p role="status" class="dialog-result visually-hidden"></p>${actions}`);
  });

  it("puts the list between the text and the status line", () => {
    const html = dialog({ ...choice, list: rows, result: "Could not remove it." });
    expect(html).toContain('<p class="dialog-body">Body</p><div class="choice-list stack gap-2" role="list">');
    expect(html).toContain(`</div></div></div><p role="status" class="dialog-result quiet-note">Could not remove it.</p>${actions}`);
  });
});
