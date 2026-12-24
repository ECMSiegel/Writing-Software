import type { JSONContent } from "@tiptap/react";
import { useEffect, useState, type ReactNode } from "react";
import { COLOURS, isColourName } from "../editor/colours";
import type { CitationPart } from "../research/citations";

function ReadImage({
  node,
  resolveAsset,
}: {
  node: JSONContent;
  resolveAsset?: (id: string) => Promise<string | null>;
}) {
  const assetId = node.attrs?.assetId as string | undefined;
  const alt = (node.attrs?.alt as string | undefined) ?? "";
  const title = (node.attrs?.title as string | null | undefined) ?? null;
  const width = node.attrs?.width as number | null | undefined;
  const height = node.attrs?.height as number | null | undefined;
  const caption = typeof node.attrs?.caption === "string" ? node.attrs.caption : "";
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (!assetId || !resolveAsset) {
      setSrc(null);
      return;
    }
    resolveAsset(assetId).then(
      (url) => {
        if (alive) setSrc(url);
      },
      () => {
        if (alive) setSrc(null);
      },
    );
    return () => {
      alive = false;
    };
  }, [assetId, resolveAsset]);

  return (
    <figure className="doc-image" data-asset-id={assetId}>
      {src ? (
        <img
          src={src}
          alt={alt}
          title={title ?? undefined}
          width={width ?? undefined}
          height={height ?? undefined}
        />
      ) : (
        <span className="doc-image-alt">{alt || "Image"}</span>
      )}
      {caption.trim() ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

function cellWidthStyle(node: JSONContent): { width: string } | undefined {
  const widths = node.attrs?.colwidth;
  if (!Array.isArray(widths) || widths.length === 0 || !widths.every((width) => typeof width === "number" && Number.isFinite(width) && width > 0)) return undefined;
  return { width: `${widths.reduce((total, width) => total + width, 0)}px` };
}

export function ReadDocument({
  content,
  numbers,
  resolveAsset,
  contents,
  inline,
  headingLevels,
}: {
  content: JSONContent;
  numbers: Record<string, number>;
  /** In-text citations (APA) by mark id: drawn as ordinary text in place of a note number. */
  inline?: Record<string, CitationPart[]>;
  resolveAsset?: (id: string) => Promise<string | null>;
  contents?: { id: string; title: string }[];
  /** A level N heading is an `hN`, as on the page. Without it, level 1 is `h2` and the rest `h3`. */
  headingLevels?: "exact";
}) {
  function render(node: JSONContent, key: string): ReactNode {
    if (node.type === "text") {
      let value: ReactNode = node.text ?? "";
      const textFormat = node.marks?.find((mark) => mark.type === "textFormat")?.attrs;
      const colour = isColourName(textFormat?.color) ? COLOURS[textFormat.color].text : null;
      const highlight = isColourName(textFormat?.highlight) ? COLOURS[textFormat.highlight].highlight : null;
      for (const mark of node.marks ?? []) {
        if (mark.type === "bold") value = <strong>{value}</strong>;
        if (mark.type === "italic") value = <em>{value}</em>;
        if (mark.type === "underline") value = <u>{value}</u>;
        if (mark.type === "strike") value = <s>{value}</s>;
        if (mark.type === "superscript") value = <sup className="script">{value}</sup>;
        if (mark.type === "subscript") value = <sub className="script">{value}</sub>;
        if (mark.type === "link" && /^https?:\/\//.test(mark.attrs?.href ?? ""))
          value = (
            <a href={mark.attrs!.href} target="_blank" rel="noreferrer">
              {value}
            </a>
          );
      }
      return (
        <span
          key={key}
          style={colour || highlight ? {
            ...(colour ? { color: `light-dark(${colour.light}, ${colour.dark})` } : {}),
            ...(highlight ? { backgroundColor: `light-dark(${highlight.light}, ${highlight.dark})` } : {}),
          } : undefined}
        >
          {value}
        </span>
      );
    }
    const children = node.content?.map((n, i) => render(n, key + "." + i));
    switch (node.type) {
      case "paragraph":
        return <p key={key} style={node.attrs?.textAlign ? { textAlign: node.attrs.textAlign } : undefined}>{children ?? <br />}</p>;
      case "heading": {
        const Heading = (headingLevels ? `h${node.attrs?.level ?? 1}` : node.attrs?.level === 1 ? "h2" : "h3") as "h2";
        return <Heading key={key}>{children}</Heading>;
      }
      case "bulletList":
        return <ul key={key}>{children}</ul>;
      case "orderedList":
        return (
          <ol key={key} start={node.attrs?.start ?? 1}>
            {children}
          </ol>
        );
      case "listItem":
        return <li key={key}>{children}</li>;
      case "blockquote":
        return <blockquote key={key}>{children}</blockquote>;
      case "hardBreak":
        return <br key={key} />;
      case "horizontalRule":
        return <hr key={key} />;
      case "footnoteReference": {
        const parts = inline?.[node.attrs?.id];
        if (parts) {
          return (
            <span key={key} data-footnote-id={node.attrs?.id}>
              {parts.map((part, index) => (part.italic ? <i key={index}>{part.text}</i> : part.text))}
            </span>
          );
        }
        return <sup key={key} data-footnote-id={node.attrs?.id} tabIndex={0} role="doc-noteref">{numbers[node.attrs?.id] ?? "?"}</sup>;
      }
      case "pageBreak":
        return null;
      case "image":
        return <ReadImage key={key} node={node} resolveAsset={resolveAsset} />;
      case "table":
        return (
          <table key={key}>
            <tbody>{children}</tbody>
          </table>
        );
      case "tableRow":
        return <tr key={key}>{children}</tr>;
      case "tableHeader":
        return (
          <th
            key={key}
            style={cellWidthStyle(node)}
            colSpan={
              typeof node.attrs?.colspan === "number" && node.attrs.colspan > 1
                ? node.attrs.colspan
                : undefined
            }
            rowSpan={
              typeof node.attrs?.rowspan === "number" && node.attrs.rowspan > 1
                ? node.attrs.rowspan
                : undefined
            }
          >
            {children}
          </th>
        );
      case "tableCell":
        return (
          <td
            key={key}
            style={cellWidthStyle(node)}
            colSpan={
              typeof node.attrs?.colspan === "number" && node.attrs.colspan > 1
                ? node.attrs.colspan
                : undefined
            }
            rowSpan={
              typeof node.attrs?.rowspan === "number" && node.attrs.rowspan > 1
                ? node.attrs.rowspan
                : undefined
            }
          >
            {children}
          </td>
        );
      default:
        return <span key={key}>{children}</span>;
    }
  }
  return (
    <>
      {contents?.length ? (
        <nav aria-label="Contents">
          <h2>Contents</h2>
          <ol>
            {contents.map((item) => <li key={item.id}><a href={`#read-${item.id}`}>{item.title}</a></li>)}
          </ol>
        </nav>
      ) : null}
      {content.content?.map((n, i) => render(n, String(i)))}
    </>
  );
}
