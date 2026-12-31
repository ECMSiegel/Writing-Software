import { Node } from "@tiptap/core";
import { Fragment, Slice, type Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";
import { isAssetId } from "../assets/assets";
import { drawnSizes } from "../assets/pictures";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import { emptyReport, reportPaste } from "./pasteReport";
import "./image-handles.css";

export type ImageAttrs = {
  assetId: string;
  alt?: string;
  title?: string | null;
  width?: number | null;
  height?: number | null;
  /** Plain text shown under the image; null when there is none. */
  caption?: string | null;
};

/** A picture's link: a web or mail address, or none. */
const linkOf = (href: unknown) => (typeof href === "string" && /^(https?|mailto):/i.test(href) ? href : null);

/** Turns a stored asset id into a displayable (object) URL; null when the bytes are missing. */
export type ImageSourceResolver = (assetId: string) => Promise<string | null>;
let resolver: ImageSourceResolver | null = null;
const resolverListeners = new Set<() => void>();
export function setImageSourceResolver(fn: ImageSourceResolver | null) {
  if (resolver === fn) return;
  resolver = fn;
  // NodeViews can mount before the project installs its resolver in an effect.
  for (const refresh of resolverListeners) refresh();
}

/** Stores a pasted picture's file in the open project. */
export type ImageInserter = (file: File) => Promise<{ assetId: string; alt: string; width: number; height: number }>;
let inserter: ImageInserter | null = null;
export function setImageInserter(fn: ImageInserter | null) {
  inserter = fn;
}
export const getImageInserter = () => inserter;

/** The ids of the pictures whose files the open project is known to hold. */
let held: (() => ReadonlySet<string>) | null = null;
export function setHeldPictures(fn: (() => ReadonlySet<string>) | null) {
  held = fn;
}

/**
 * Text copied in another project names pictures whose files this one does not have, and a project that names one is
 * refused at every save: they are left out of what is pasted or dropped, and counted for the paste's note.
 */
function leaveOutLost(slice: Slice): Slice {
  if (!held) return slice;
  let have: ReadonlySet<string> | undefined;
  let lost = 0;
  const clean = (fragment: Fragment): Fragment => {
    const nodes: PMNode[] = [];
    fragment.forEach((node) => {
      if (node.type.name === "image" && !(have ??= held!()).has(node.attrs.assetId)) lost += 1;
      else if (node.isLeaf) nodes.push(node);
      else {
        let content = clean(node.content);
        // A cell or a quote that held nothing else keeps an empty line.
        if (!content.size && !node.type.validContent(content)) content = Fragment.from(node.type.schema.nodes.paragraph.create());
        nodes.push(node.copy(content));
      }
    });
    return Fragment.fromArray(nodes);
  };
  const content = clean(slice.content);
  if (!lost) return slice;
  reportPaste({ ...emptyReport(), pictures: lost });
  return new Slice(content, slice.openStart, slice.openEnd);
}

const dimension = (value: unknown) => {
  const n = typeof value === "string" ? Number.parseFloat(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

/** Narrowest an image can be dragged to, in display pixels. */
export const MIN_IMAGE_WIDTH = 24;
/** New width after a drag of `delta` pixels: whole pixels, at least the minimum, never wider than the text column. */
export const resizedWidth = (start: number, delta: number, column: number) =>
  Math.round(Math.min(Math.max(MIN_IMAGE_WIDTH, start + delta), Math.max(MIN_IMAGE_WIDTH, column)));

/** Layout-pixel scale for pointer drags, including WebKit's unzoomed bounding rectangles. */
export const imageDragScale = (
  zoom: number,
  unzoomedRects: boolean,
  rectWidth: number,
  layoutWidth: number,
) => (zoom !== 1 && unzoomedRects ? zoom : layoutWidth > 0 && rectWidth > 0 ? rectWidth / layoutWidth : 1);
export const pointerDeltaInLayoutPixels = (delta: number, scale: number) => delta / scale;
/** When the resolver cannot load the file, use the saved width rather than an empty img's width. */
export const imageResizeStartWidth = (displayedWidth: number, storedWidth: number | null) =>
  dimension(displayedWidth) ?? dimension(storedWidth) ?? 0;

/** A caption of nothing, or only spaces, is stored as null. */
export const captionText = (value: unknown) => (typeof value === "string" && value.trim() !== "" ? value : null);
/** One keyboard step: 10 percent of the text column, wider (+1) or narrower (-1), with the drag's clamps. */
export const steppedWidth = (current: number, direction: 1 | -1, column: number) =>
  resizedWidth(current, direction * column * 0.1, column);

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    image: {
      insertImage: (attrs: ImageAttrs) => ReturnType;
    };
  }
}

/**
 * Block image that points at a stored asset by id. It never carries a URL:
 * the src is filled in at display time by the registered resolver.
 */
export const Image = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: false,
  selectable: true,
  addAttributes() {
    return {
      assetId: {
        default: undefined,
        validate: (value: unknown) => {
          if (!isAssetId(value)) throw new RangeError("Invalid image assetId");
        },
        parseHTML: (el) => el.getAttribute("data-asset-id"),
        renderHTML: () => ({}),
      },
      alt: {
        default: "",
        parseHTML: (el) => (el.tagName === "IMG" ? el : el.querySelector("img"))?.getAttribute("alt") ?? "",
        renderHTML: () => ({}),
      },
      title: {
        default: null,
        parseHTML: (el) => (el.tagName === "IMG" ? el : el.querySelector("img"))?.getAttribute("title") ?? null,
        renderHTML: () => ({}),
      },
      width: { default: null, parseHTML: (el) => dimension((el.tagName === "IMG" ? el : el.querySelector("img"))?.getAttribute("width")), renderHTML: () => ({}) },
      height: { default: null, parseHTML: (el) => dimension((el.tagName === "IMG" ? el : el.querySelector("img"))?.getAttribute("height")), renderHTML: () => ({}) },
      caption: {
        default: null,
        parseHTML: (el) => captionText(el.querySelector("figcaption")?.textContent),
        renderHTML: () => ({}),
      },
      // A picture that is a link in a Word file (WD-20). Optional: older builds ignore it. Never shown or edited here, only carried along by cut and paste.
      href: {
        default: null,
        validate: (value: unknown) => {
          if (value != null && typeof value !== "string") throw new RangeError("Invalid image href");
        },
        parseHTML: (el) => linkOf(el.getAttribute("data-href")),
        renderHTML: () => ({}),
      },
    };
  },
  parseHTML() {
    const valid = (el: string | HTMLElement) =>
      typeof el !== "string" && isAssetId(el.getAttribute("data-asset-id")) ? null : false;
    return [
      { tag: "figure[data-asset-id]", getAttrs: valid },
      { tag: "img[data-asset-id]", getAttrs: valid },
    ];
  },
  renderHTML({ node }) {
    const { assetId, alt, title, width, height, caption, href } = node.attrs;
    const img: Record<string, string> = { alt: alt ?? "" };
    if (title) img.title = title;
    if (width) img.width = String(width);
    if (height) img.height = String(height);
    const figure = { "data-asset-id": assetId, ...(linkOf(href) && { "data-href": href }) };
    return captionText(caption)
      ? ["figure", figure, ["img", img], ["figcaption", {}, caption]]
      : ["figure", figure, ["img", img]];
  },
  addKeyboardShortcuts() {
    // Shift+Left / Shift+Right on a selected picture: narrower / wider. Anything else (text, the caption box) is untouched.
    const step = (direction: 1 | -1) => () => {
      const { selection } = this.editor.state;
      if (!(selection instanceof NodeSelection) || selection.node.type.name !== this.name) return false;
      const picture = (this.editor.view.nodeDOM(selection.from) as HTMLElement | null)?.querySelector("img");
      const column = picture?.closest("figure")?.parentElement?.offsetWidth;
      if (!picture || !column) return false;
      const startWidth = imageResizeStartWidth(picture.offsetWidth, selection.node.attrs.width);
      if (!startWidth) return false;
      const width = steppedWidth(startWidth, direction, column);
      return this.editor.commands.command(({ tr }) => {
        tr.setNodeMarkup(selection.from, undefined, { ...selection.node.attrs, width, height: null });
        return true;
      });
    };
    // Enter on a selected picture moves the cursor into its caption box (Enter or Escape there comes back). Not a picture: left to the editor.
    const openCaption = () => {
      const { selection } = this.editor.state;
      if (!(selection instanceof NodeSelection) || selection.node.type.name !== this.name) return false;
      const box = (this.editor.view.nodeDOM(selection.from) as HTMLElement | null)?.querySelector<HTMLInputElement>(".doc-image-caption");
      if (!box) return false;
      box.focus();
      return true;
    };
    // Escape on a selected picture puts the caret right after it. Not a picture: left to the editor/Find bar.
    const exitPicture = () => {
      const { selection, doc } = this.editor.state;
      if (!(selection instanceof NodeSelection) || selection.node.type.name !== this.name) return false;
      return this.editor.commands.command(({ tr }) => {
        tr.setSelection(TextSelection.near(doc.resolve(selection.to)));
        return true;
      });
    };
    return { "Shift-ArrowLeft": step(-1), "Shift-ArrowRight": step(1), Enter: openCaption, Escape: exitPicture };
  },
  addProseMirrorPlugins() {
    return [new Plugin({ props: { transformPasted: leaveOutLost } })];
  },
  addCommands() {
    return {
      insertImage:
        (attrs) =>
        ({ commands }) => {
          if (!isAssetId(attrs.assetId)) return false;
          return commands.insertContent({
            type: this.name,
            attrs,
          });
        },
    };
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node;
      const dom = document.createElement("figure");
      dom.className = "doc-image";
      dom.contentEditable = "false";
      const frame = document.createElement("span");
      frame.className = "doc-image-frame";
      const img = document.createElement("img");
      const placeholder = document.createElement("span");
      placeholder.className = "doc-image-alt";
      frame.append(img, placeholder);
      // One handle per corner, shown only while the image is selected.
      const handles = (["nw", "ne", "sw", "se"] as const).map((corner) => {
        const handle = document.createElement("span");
        handle.className = `doc-image-handle doc-image-handle-${corner}`;
        handle.dataset.corner = corner;
        return handle;
      });
      frame.append(...handles);
      const caption = document.createElement("input");
      caption.type = "text";
      caption.className = "doc-image-caption";
      caption.placeholder = "Add a caption";
      caption.setAttribute("aria-label", "Image caption");
      dom.append(frame, caption);
      let token = 0;
      let alive = true;
      const show = (ready: boolean) => {
        img.hidden = !ready;
        placeholder.hidden = ready;
      };
      const paint = () => {
        const { assetId, alt, title, width, height } = current.attrs;
        dom.setAttribute("data-asset-id", assetId);
        img.alt = alt ?? "";
        if (title) img.title = title; else img.removeAttribute("title");
        if (width) img.width = width; else img.removeAttribute("width");
        if (height) img.height = height; else img.removeAttribute("height");
        placeholder.textContent = alt || "Image";
        const text = captionText(current.attrs.caption) ?? "";
        if (caption.value !== text && document.activeElement !== caption) caption.value = text;
        dom.classList.toggle("has-caption", text !== "");
      };
      /** The frame takes the size the picture had when it was last drawn; without one it fits what is in it. */
      const keepBox = (size?: { width: number; height: number }) => {
        frame.style.width = size ? `${current.attrs.width || size.width}px` : "";
        frame.style.aspectRatio = size ? `${size.width} / ${size.height}` : "";
        // Stands on its own bottom edge, not on that of a picture that has no height yet.
        frame.style.overflow = size ? "hidden" : "";
      };
      const load = () => {
        const mine = ++token;
        img.removeAttribute("src");
        const size = drawnSizes.get(current.attrs.assetId);
        keepBox(size);
        show(false);
        placeholder.hidden = !!size;
        const missing = () => {
          if (!alive || mine !== token) return;
          keepBox();
          show(false);
        };
        if (!resolver) return;
        resolver(current.attrs.assetId).then((url) => {
          if (!url) return missing();
          if (!alive || mine !== token) return;
          img.src = url;
          show(true);
        }, missing);
      };
      img.addEventListener("load", () => {
        drawnSizes.set(current.attrs.assetId, { width: img.naturalWidth, height: img.naturalHeight });
        keepBox();
      });
      // An address let go before its picture was drawn is asked for again; a damaged file has the same one still, and stays as it is.
      img.addEventListener("error", () => {
        keepBox();
        const mine = token;
        const dead = img.src;
        resolver?.(current.attrs.assetId).then((url) => {
          if (alive && mine === token && url && url !== dead) img.src = url;
        }, () => undefined);
      });
      const setAttrs = (patch: Record<string, unknown>) => {
        const pos = typeof getPos === "function" ? getPos() : undefined;
        if (pos === undefined) return;
        const { view } = editor;
        view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, ...patch }));
      };
      // The caption is saved as it is typed; an empty one is stored as null.
      caption.addEventListener("input", () => setAttrs({ caption: captionText(caption.value) }));
      caption.addEventListener("keydown", (event) => {
        if (event.isComposing || event.keyCode === 229) return; // an input method's own key
        if (event.key === "Enter" || event.key === "Escape") {
          event.preventDefault();
          editor.commands.focus();
        }
      });
      // Dragging a corner sets the width; the height follows the picture's own ratio.
      for (const handle of handles) {
        handle.addEventListener("pointerdown", (event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          const startX = event.clientX;
          // The page can be zoomed (CSS zoom): measure in the picture's own, unzoomed pixels.
          const startWidth = imageResizeStartWidth(img.offsetWidth, current.attrs.width);
          const zoom = totalZoom(dom);
          const scale = imageDragScale(
            zoom,
            zoom !== 1 && reportsUnzoomedRects(),
            img.getBoundingClientRect().width,
            startWidth,
          );
          const column = (dom.parentElement ?? dom).offsetWidth;
          const side = handle.dataset.corner!.endsWith("w") ? -1 : 1;
          let width = Math.round(startWidth);
          handle.setPointerCapture(event.pointerId);
          const move = (e: PointerEvent) => {
            // The picture is centred, so both edges move: twice the pointer travel.
            width = resizedWidth(
              startWidth,
              pointerDeltaInLayoutPixels(e.clientX - startX, scale) * side * 2,
              column,
            );
            img.width = width;
            img.removeAttribute("height");
          };
          const finish = () => {
            handle.removeEventListener("pointermove", move);
            handle.removeEventListener("pointerup", finish);
            handle.removeEventListener("pointercancel", cancel);
            // A click that dragged nothing is no edit; it only puts back what a drag there and back changed on screen.
            if (width === Math.round(startWidth)) paint();
            else setAttrs({ width, height: null });
          };
          // A touch the system takes away changes nothing.
          const cancel = () => {
            width = Math.round(startWidth);
            finish();
          };
          handle.addEventListener("pointermove", move);
          handle.addEventListener("pointerup", finish);
          handle.addEventListener("pointercancel", cancel);
        });
      }
      paint();
      resolverListeners.add(load);
      load();
      return {
        dom,
        // The caption box and the handles handle their own pointer and key events.
        stopEvent: (event) => event.target === caption || handles.includes(event.target as HTMLElement),
        update(next) {
          if (next.type !== current.type) return false;
          const idChanged = next.attrs.assetId !== current.attrs.assetId;
          current = next;
          paint();
          if (idChanged) load();
          return true;
        },
        destroy() {
          alive = false;
          resolverListeners.delete(load);
        },
      };
    };
  },
});
