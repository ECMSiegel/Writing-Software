import type { Editor } from "@tiptap/react";

/** What the shell knows of one live section body (SC-6): its editor, its mount (generation), its sheets and notes. */
export type BodyState = { editor: Editor | null; mount: number; sheets: number; overlong: boolean };
export type BodyMap = Readonly<Record<string, BodyState>>;

/** Registers a new generation for `id`, empty; it replaces whatever an older generation held. */
export function addBody(map: BodyMap, id: string, mount: number): BodyMap {
  return { ...map, [id]: { editor: null, mount, sheets: 1, overlong: false } };
}

/** Merges `patch` into `id`'s slot only when the slot belongs to `patch.mount`; otherwise the same map. */
export function setBody(map: BodyMap, id: string, patch: Partial<BodyState> & { mount: number }): BodyMap {
  const slot = map[id];
  if (!slot || slot.mount !== patch.mount) return map;
  const next = { ...slot, ...patch };
  const same = (Object.keys(next) as (keyof BodyState)[]).every((k) => next[k] === slot[k]);
  return same ? map : { ...map, [id]: next };
}

/** Removes `id`'s slot only when it holds `mount`: a retired body's late cleanup leaves its replacement alone. */
export function dropBody(map: BodyMap, id: string, mount: number): BodyMap {
  if (map[id]?.mount !== mount) return map;
  const { [id]: _gone, ...rest } = map;
  return rest;
}

/**
 * The editor of the body under a pointer press, for a click on blank paper. A press outside every slot (the
 * gap between two sections, the blank below the last) goes to the section above it (SC-8b).
 */
export function bodyUnder(bodies: BodyMap, event: MouseEvent, scroller: HTMLElement | null): Editor | null {
  const target = event.target as Element | null;
  let id = target?.closest?.<HTMLElement>(".section-slot")?.dataset.entry;
  if (!id) {
    const slots = [...(scroller?.querySelectorAll<HTMLElement>(".section-scroll > .section-slot") ?? [])];
    id = (slots.filter((s) => s.getBoundingClientRect().top <= event.clientY).pop() ?? slots[0])?.dataset.entry;
  }
  return (id && bodies[id]?.editor) || null;
}
