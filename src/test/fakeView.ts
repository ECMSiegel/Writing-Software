// Node has no DOM: a small stand-in for the element calls measureUnits makes.
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";

export class FakeEl {
  offsetParent: FakeEl | null = null;
  offsetHeight = 50;
  offsetWidth = 600;
  previousElementSibling: FakeEl | null = null;
  nextElementSibling: FakeEl | null = null;
  parentElement: FakeEl | null = null;
  classList: { contains: (name: string) => boolean };
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  constructor(
    public offsetTop = 0,
    private kind = "",
  ) {
    this.classList = { contains: (name: string) => name === this.kind };
  }
  getBoundingClientRect() {
    return { top: this.offsetTop, bottom: this.offsetTop + 50, height: 50, width: 600, left: 0 };
  }
  querySelectorAll() {
    return [];
  }
  hasAttribute() {
    return false;
  }
}

/** A fake view over `doc`: every node has an element, stacked 60 px apart. */
export function fakeView(doc: ProseMirrorNode) {
  const surface = new FakeEl();
  const elements = new Map<number, FakeEl>();
  let n = 0;
  doc.descendants((_node, pos) => {
    const el = new FakeEl(n++ * 60);
    el.offsetParent = surface;
    el.parentElement = surface;
    elements.set(pos, el);
  });
  const view = { state: { doc }, nodeDOM: (pos: number) => elements.get(pos) ?? null } as unknown as EditorView;
  return { view, surface: surface as unknown as HTMLElement };
}
