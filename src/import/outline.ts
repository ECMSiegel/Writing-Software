export type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string }[]; content?: Node[] };

/** The blocks written short, a line break as `/`, a marked word as `{word}`. */
export function outline(nodes: Node[]): string {
  const names: Record<string, string> = { paragraph: "p", heading: "h", codeBlock: "code", bulletList: "ul", orderedList: "ol", listItem: "li", blockquote: "quote", horizontalRule: "hr", tableRow: "tr", tableCell: "td", tableHeader: "th", image: "img" };
  const draw = (node: Node): string => {
    if (node.type === "text") return node.marks?.length ? `{${node.text}}` : node.text!;
    if (node.type === "hardBreak") return "/";
    if (node.type === "footnoteReference") return "^";
    const name = names[node.type!] ?? node.type!;
    if (node.type === "image") return `img(${node.attrs!.alt})`;
    const inside = (node.content ?? []).map(draw);
    return /^(?:paragraph|heading|codeBlock)$/.test(node.type!) ? `${name}(${inside.join("")})` : `${name}[${inside.join(" ")}]`;
  };
  return nodes.map(draw).join(" ");
}
