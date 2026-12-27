import JSZip from "jszip";
// @ts-expect-error sax has no type declarations
import sax from "sax";
import type { JSONContent } from "@tiptap/react";
import { previewDocx } from "./docxImport";
import type { ImportDraft } from "./importLimits";

// Shared helper for hand-made Word files in import tests. Importing this module installs the
// XML/HTML parser stand-in on globalThis (the browser has a native DOMParser; Node does not).
class FakeNode {
  nodeType: number;
  tagName: string;
  localName: string;
  prefix: string;
  childNodes: FakeNode[] = [];
  attributes: { name: string; value: string }[] = [];
  parentNode: FakeNode | null = null;
  _text = "";

  constructor(nodeType: number, tagName = "", localName = "", prefix = "") {
    this.nodeType = nodeType;
    this.tagName = tagName.toUpperCase();
    this.localName = localName;
    this.prefix = prefix;
  }

  get children(): FakeNode[] {
    return this.childNodes.filter((c) => c.nodeType === 1);
  }

  get textContent(): string {
    if (this.nodeType === 3) return this._text;
    return this.childNodes.map((c) => c.textContent).join("");
  }

  get parentElement(): FakeNode | null {
    return this.parentNode?.nodeType === 1 ? this.parentNode : null;
  }

  /** The nearest of these tags, from this element outwards. */
  closest(tags: string): FakeNode | null {
    return tags.toUpperCase().split(/,\s*/).includes(this.tagName) ? this : this.parentElement?.closest(tags) ?? null;
  }

  getAttribute(n: string): string | null {
    return this.attributes.find((a) => a.name.toLowerCase() === n.toLowerCase())?.value ?? null;
  }

  getAttributeNS(_ns: string, n: string): string | null {
    return this.getAttribute(n);
  }

  setAttribute(n: string, v: string) {
    const ex = this.attributes.find((a) => a.name.toLowerCase() === n.toLowerCase());
    if (ex) ex.value = v;
    else this.attributes.push({ name: n, value: v });
  }

  removeAttribute(n: string) {
    this.attributes = this.attributes.filter(
      (a) => a.name.toLowerCase() !== n.toLowerCase(),
    );
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.childNodes = this.parentNode.childNodes.filter((c) => c !== this);
    }
  }

  append(...nodes: FakeNode[]) {
    for (const node of nodes) {
      node.remove();
      node.parentNode = this;
      this.childNodes.push(node);
    }
  }

  before(...nodes: FakeNode[]) {
    const parent = this.parentNode!;
    for (const node of nodes) {
      node.remove();
      node.parentNode = parent;
      parent.childNodes.splice(parent.childNodes.indexOf(this), 0, node);
    }
  }

  /** The element alone, with its attributes: the shallow copy, the only kind asked for. */
  cloneNode(_deep: false): FakeNode {
    const copy = new FakeNode(this.nodeType, this.tagName, this.localName, this.prefix);
    copy.attributes = this.attributes.map((a) => ({ ...a }));
    return copy;
  }

  get classList() {
    const classAttr = this.getAttribute("class") ?? "";
    const classes = new Set(classAttr.split(/\s+/).filter(Boolean));
    return {
      contains: (cls: string) => classes.has(cls),
    };
  }

  getElementsByTagName(tagName: string): FakeNode[] {
    const res: FakeNode[] = [];
    const target = tagName.toUpperCase();
    const walk = (n: FakeNode) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 1) {
          if (
            target === "*" ||
            c.tagName === target // the full name, prefix and all, as a browser matches it
          ) {
            res.push(c);
          }
          walk(c);
        }
      }
    };
    walk(this);
    return res;
  }

  querySelector(sel: string): FakeNode | null {
    const all = this.querySelectorAll(sel);
    return all[0] ?? null;
  }

  querySelectorAll(selector: string): FakeNode[] {
    const res: FakeNode[] = [];
    const selectors = selector.split(",").map((s) => s.trim()).filter(Boolean);

    function matches(el: FakeNode, sel: string): boolean {
      if (sel === "*") return true;
      if (sel.startsWith(".")) return el.classList.contains(sel.slice(1));
      if (sel.startsWith("[") && sel.endsWith("]")) {
        const inner = sel.slice(1, -1);
        if (inner.includes("^=")) {
          const [k, v] = inner.split("^=");
          return (el.getAttribute(k) ?? "").startsWith(v.replace(/['"]/g, ""));
        }
        if (inner.includes("=")) {
          const [k, v] = inner.split("=");
          return el.getAttribute(k) === v.replace(/['"]/g, "");
        }
        return el.getAttribute(inner) !== null;
      }
      const tagMatch = /^([A-Za-z0-9_-]+)(.*)/.exec(sel);
      if (tagMatch) {
        const t = tagMatch[1].toUpperCase();
        if (el.tagName !== t && el.localName.toUpperCase() !== t) return false;
        const rest = tagMatch[2];
        if (!rest) return true;
        return matches(el, rest);
      }
      return false;
    }

    const walk = (n: FakeNode) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 1) {
          if (selectors.some((s) => matches(c, s))) res.push(c);
          walk(c);
        }
      }
    };
    walk(this);
    return res;
  }
}

class FakeTextNode extends FakeNode {
  constructor(text: string) {
    super(3, "#text", "", "");
    this._text = text;
  }
}

class FakeDocument extends FakeNode {
  constructor() {
    super(9, "#document", "", "");
  }

  get documentElement(): FakeNode | null {
    return this.children[0] ?? null;
  }

  get body(): FakeNode {
    return this.querySelector("body") ?? this.children[0] ?? this;
  }
}

function parseXml(str: string): FakeDocument {
  const doc = new FakeDocument();
  let curr: FakeNode = doc;
  const parser = sax.parser(true, { lowercase: true, xmlns: true });

  parser.onopentag = (tag: any) => {
    const el = new FakeNode(1, tag.name, tag.local, tag.prefix);
    for (const [name, attr] of Object.entries(tag.attributes)) {
      const val = (attr as any).value ?? String(attr);
      el.setAttribute(name, val);
      if ((attr as any).local) {
        el.setAttribute((attr as any).local, val);
      }
      if ((attr as any).prefix && (attr as any).local) {
        el.setAttribute(`${(attr as any).prefix}:${(attr as any).local}`, val);
      }
    }
    el.parentNode = curr;
    curr.childNodes.push(el);
    curr = el;
  };

  parser.onclosetag = () => {
    curr = curr.parentNode ?? doc;
  };

  parser.ontext = (t: string) => {
    const tn = new FakeTextNode(t);
    tn.parentNode = curr;
    curr.childNodes.push(tn);
  };

  // As a browser does with a damaged file: no throw, a parsererror in what was read.
  parser.onerror = () => {
    doc.childNodes.push(new FakeNode(1, "parsererror", "parsererror", ""));
    parser.resume();
  };

  parser.write(str).close();
  return doc;
}

const VOID_TAGS = new Set([
  "AREA", "BASE", "BR", "COL", "EMBED", "HR", "IMG", "INPUT", "LINK", "META", "PARAM", "SOURCE", "TRACK", "WBR",
]);

function parseHtml(str: string): FakeDocument {
  const doc = new FakeDocument();
  const htmlNode = new FakeNode(1, "HTML", "html", "");
  htmlNode.parentNode = doc;
  doc.childNodes.push(htmlNode);
  const headNode = new FakeNode(1, "HEAD", "head", "");
  headNode.parentNode = htmlNode;
  const bodyNode = new FakeNode(1, "BODY", "body", "");
  bodyNode.parentNode = htmlNode;
  htmlNode.childNodes.push(headNode, bodyNode);

  str = str.replace(/<!DOCTYPE[^>]*>/i, "");
  const tagRegex =
    /<!--[\s\S]*?-->|<(\/)?([a-zA-Z0-9_-]+)((?:\s+[a-zA-Z0-9_:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/)?>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const stack: FakeNode[] = [bodyNode];

  while ((match = tagRegex.exec(str)) !== null) {
    if (match.index > lastIndex) {
      const text = str.slice(lastIndex, match.index);
      if (text.trim() || stack[stack.length - 1] === bodyNode) {
        const tn = new FakeTextNode(text);
        tn.parentNode = stack[stack.length - 1];
        stack[stack.length - 1].childNodes.push(tn);
      }
    }
    lastIndex = tagRegex.lastIndex;

    if (match[0].startsWith("<!--")) continue;
    const isClosing = Boolean(match[1]);
    const rawTag = match[2];
    const tagName = rawTag.toUpperCase();
    const rawAttrs = match[3];
    const isSelfClosing = Boolean(match[4]) || VOID_TAGS.has(tagName);

    if (tagName === "HTML") continue;
    if (tagName === "HEAD") {
      if (isClosing) {
        if (stack[stack.length - 1] === headNode) stack.pop();
      } else {
        stack.push(headNode);
      }
      continue;
    }
    if (tagName === "BODY") {
      if (isClosing) {
        if (stack.length > 1 && stack[stack.length - 1] === bodyNode) stack.pop();
      } else {
        stack[0] = bodyNode;
      }
      continue;
    }

    if (isClosing) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tagName === tagName) {
          stack.length = i;
          break;
        }
      }
    } else {
      const el = new FakeNode(1, tagName, rawTag.toLowerCase(), "");
      const attrRegex =
        /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
      let amatch: RegExpExecArray | null;
      while ((amatch = attrRegex.exec(rawAttrs)) !== null) {
        const name = amatch[1];
        const val = amatch[2] ?? amatch[3] ?? amatch[4] ?? "";
        el.setAttribute(name, val);
      }
      el.parentNode = stack[stack.length - 1];
      stack[stack.length - 1].childNodes.push(el);
      if (!isSelfClosing) stack.push(el);
    }
  }

  if (lastIndex < str.length) {
    const text = str.slice(lastIndex);
    if (text) {
      const tn = new FakeTextNode(text);
      tn.parentNode = stack[stack.length - 1];
      stack[stack.length - 1].childNodes.push(tn);
    }
  }

  return doc;
}

if (typeof globalThis.DOMParser === "undefined") {
  globalThis.DOMParser = class {
    parseFromString(str: string, mime: string): FakeDocument {
      if (mime === "application/xml" || mime.endsWith("+xml")) {
        return parseXml(str);
      }
      return parseHtml(str);
    }
  } as any;
}

export const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const r = (text: string, rPr = "") => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${text}</w:t></w:r>`;
export const p = (...runs: string[]) => `<w:p>${runs.join("")}</w:p>`;
/** A 1 x 1 PNG. */
export const PNG_1x1 = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const part = (name: string, inner: string) => `${XML_HEAD}\n<w:${name} xmlns:w="${W}">${inner}</w:${name}>`;

export async function docxFile(parts: {
  body: string;
  footnotes?: string;
  endnotes?: string;
  numbering?: string;
  styles?: string;
  rels?: string;
  extra?: Record<string, string | Uint8Array>;
}): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `${XML_HEAD}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `${XML_HEAD}
<w:document xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:b="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${parts.body}</w:body></w:document>`,
  );
  if (parts.footnotes !== undefined) zip.file("word/footnotes.xml", part("footnotes", parts.footnotes));
  if (parts.endnotes !== undefined) zip.file("word/endnotes.xml", part("endnotes", parts.endnotes));
  if (parts.numbering !== undefined) zip.file("word/numbering.xml", part("numbering", parts.numbering));
  if (parts.styles !== undefined) zip.file("word/styles.xml", part("styles", parts.styles));
  if (parts.rels !== undefined) {
    zip.file(
      "word/_rels/document.xml.rels",
      `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${parts.rels}</Relationships>`,
    );
  }
  for (const [name, data] of Object.entries(parts.extra ?? {})) zip.file(name, data);
  return zip.generateAsync({ type: "arraybuffer" });
}

export async function importDocx(parts: Parameters<typeof docxFile>[0], name = "test.docx"): Promise<ImportDraft> {
  return previewDocx(await docxFile(parts), name);
}

export const blocksOf = async (parts: Parameters<typeof docxFile>[0]) => (await importDocx(parts)).project.entries[0].content.content ?? [];
export const wordsOf = (nodes: JSONContent[]): string[] => {
  const out: string[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "text") out.push(...(n.text ?? "").split(/\s+/).filter(Boolean));
    (n.content ?? []).forEach(walk);
  };
  nodes.forEach(walk);
  return out;
};
/** A node's text, a line break as a newline. */
export const textIn = (n?: JSONContent): string =>
  n?.type === "text" ? n.text! : n?.type === "hardBreak" ? "\n" : (n?.content ?? []).map(textIn).join("");
