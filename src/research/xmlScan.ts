/** One forward pass over XML-like text. Never expands DTDs or entities, never rescans, never backtracks. */
export type XmlHandler = {
  /** Lower-cased name, the raw attribute text, and whether the tag was self-closing. */
  open(name: string, attributes: string, selfClosing: boolean): void;
  close(name: string): void;
  /** Text between tags (still escaped) or the literal contents of a CDATA section. */
  text(value: string, cdata: boolean): void;
};

function nameStart(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 58;
}

function xmlCharacter(value: number): string {
  const allowed = value === 0x9 || value === 0xa || value === 0xd ||
    (value >= 0x20 && value <= 0xd7ff) || (value >= 0xe000 && value <= 0xfffd) ||
    (value >= 0x10000 && value <= 0x10ffff);
  return allowed ? String.fromCodePoint(value) : "�";
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * Only the five standard entities and numeric references; anything else stays literal text. One pass: the "&" that
 * "&#38;" gives begins no second reference.
 */
export const xmlUnescape = (value: string): string => !value.includes("&") ? value : value
  .replace(/&(?:#[xX]([\da-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos));/g, (_, hex?: string, dec?: string, name?: string) =>
    name ? ENTITIES[name] : xmlCharacter(hex ? parseInt(hex, 16) : Number(dec)));

/** Value of one attribute from raw attribute text, read in a single pass. */
export function xmlAttribute(attributes: string, wanted: string): string | undefined {
  const n = attributes.length;
  let i = 0;
  while (i < n) {
    while (i < n && /\s/.test(attributes[i])) i++;
    const start = i;
    while (i < n && !/[\s=]/.test(attributes[i])) i++;
    const key = attributes.slice(start, i).toLowerCase();
    while (i < n && /\s/.test(attributes[i])) i++;
    if (attributes[i] !== "=") { if (i === start) i++; continue; }
    i++;
    while (i < n && /\s/.test(attributes[i])) i++;
    const quote = attributes[i];
    if (quote !== '"' && quote !== "'") continue;
    const end = attributes.indexOf(quote, i + 1);
    if (end < 0) return undefined;
    if (key === wanted) return attributes.slice(i + 1, end);
    i = end + 1;
  }
  return undefined;
}

export function scanXml(text: string, handler: XmlHandler): void {
  const n = text.length;
  let gt = -2; // cached position of the next ">" (-1: none left)
  const nextGt = (from: number) => {
    if (gt === -1 || gt >= from) return gt;
    gt = text.indexOf(">", from);
    return gt;
  };
  let i = 0;
  let textFrom = 0; // start of the text run not yet handed over; stray "<" stays inside it
  const flush = (upTo: number) => { if (upTo > textFrom) handler.text(text.slice(textFrom, upTo), false); };
  while (i < n) {
    const lt = text.indexOf("<", i);
    if (lt < 0) break;
    if (text.startsWith("<!--", lt)) {
      flush(lt);
      const end = text.indexOf("-->", lt + 4);
      if (end < 0) return;
      i = textFrom = end + 3;
    } else if (text.startsWith("<![CDATA[", lt)) {
      flush(lt);
      const end = text.indexOf("]]>", lt + 9);
      if (end < 0) return;
      handler.text(text.slice(lt + 9, end), true);
      i = textFrom = end + 3;
    } else if (text[lt + 1] === "?") {
      flush(lt);
      const end = text.indexOf("?>", lt + 2);
      if (end < 0) return;
      i = textFrom = end + 2;
    } else if (text[lt + 1] === "!") {
      flush(lt);
      const end = nextGt(lt + 2);
      if (end < 0) return;
      i = textFrom = end + 1;
    } else {
      const closing = text[lt + 1] === "/";
      if (!nameStart(text.charCodeAt(lt + (closing ? 2 : 1)))) { i = lt + 1; continue; } // a stray "<" is plain text
      flush(lt);
      const end = nextGt(lt + 1);
      if (end < 0) return;
      const nextLt = text.indexOf("<", lt + 1);
      if (nextLt >= 0 && nextLt < end) { i = textFrom = nextLt; continue; } // a broken tag: drop it and carry on
      const from = lt + (closing ? 2 : 1);
      let k = from;
      while (k < end) {
        const code = text.charCodeAt(k);
        if (code === 47 || code === 32 || (code >= 9 && code <= 13)) break;
        k++;
      }
      const name = text.slice(from, k).toLowerCase();
      if (closing) handler.close(name);
      else {
        const selfClosing = text.charCodeAt(end - 1) === 47;
        handler.open(name, k < end ? text.slice(k, selfClosing ? end - 1 : end) : "", selfClosing);
      }
      i = textFrom = end + 1;
    }
  }
  flush(n);
}
