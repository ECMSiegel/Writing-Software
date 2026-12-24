/** The pages that show writing and do not edit it: Read, an old version, the bibliography and the contents. */
const PAGES = ".manuscript-read, .bibliography-page";
const LINES = "p, h1, h2, h3, h4, h5, h6, figcaption";

/**
 * What is copied from such a page goes on the clipboard as it was written. The browser would write the page's font,
 * size and colours into it, and a paste keeps those: a reading preference would change the writing.
 */
export function installPageCopy(doc: Document) {
  doc.addEventListener("copy", (event) => {
    const selection = doc.getSelection();
    if (event.defaultPrevented || !event.clipboardData || !selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0).cloneRange();
    const page = Array.from(doc.querySelectorAll(PAGES)).find((el) => range.intersectsNode(el));
    if (!page) return;
    // Select All takes in the window round the page too.
    if (!page.contains(range.startContainer)) range.setStart(page, 0);
    if (!page.contains(range.endContainer)) range.setEnd(page, page.childNodes.length);
    // What the selection stands in comes too: the list of an item, the table of a cell, the bold of a word; not the paragraph.
    const at = range.commonAncestorContainer;
    let inside = at.nodeType === 1 ? (at as Element) : at.parentElement!;
    const end = inside.closest(LINES) ?? page;
    const box = doc.createElement("div");
    box.append(range.cloneContents());
    for (; inside !== end; inside = inside.parentElement!) {
      const shell = inside.cloneNode(false) as Element;
      shell.append(...box.childNodes);
      box.append(shell);
    }
    for (const el of box.querySelectorAll(".page-spacer, .row")) el.remove();
    for (const el of box.querySelectorAll(".read-prose")) el.removeAttribute("style");
    // A selection that ends at the start of a line brings that line, empty.
    for (const el of box.querySelectorAll(`li, ${LINES}`)) if (!el.textContent && !el.querySelector("br, img")) el.remove();
    event.clipboardData.setData("text/html", box.innerHTML);
    event.clipboardData.setData("text/plain", selection.toString());
    event.preventDefault();
  });
}
