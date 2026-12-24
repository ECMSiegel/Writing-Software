import { AsideFrame, useAsidePresence, usePanelLifetime } from "./useAsidePresence";
import { useLayoutEffect, useRef, type MutableRefObject, type ComponentProps } from "react";
import { X } from "lucide-react";
import { now, type Entry, type Project } from "../model";
import type { Split } from "../split";
import { watchScrollFade } from "../components/scrollFade";
import { FragmentLibrary } from "../organization/FragmentLibrary";
import type { Mutate } from "./useProjectMutation";

export function FragmentAside({ open, instant, ...props }: ComponentProps<typeof FragmentAsideBody> & { open: boolean; instant: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const { mounted, closing } = useAsidePresence(open, ref, "aside", { instant });
  useLayoutEffect(() => mounted && ref.current ? watchScrollFade(ref.current) : undefined, [mounted]);
  if (!mounted) return null;
  return (
    <aside
      inert={closing} aria-hidden={closing || undefined}
      className={closing ? "research-aside fragment-aside out-of-flow" : "research-aside fragment-aside"}
      ref={ref}
      style={closing ? undefined : { width: props.asideWidth }}
    >
      <AsideFrame shell={ref} closing={closing}>
        <FragmentAsideBody key={props.project.id} {...props} />
      </AsideFrame>
    </aside>
  );
}

function FragmentAsideBody({
  appendFragment,
  currentRef,
  insertFragment,
  item,
  mode,
  mutate,
  onClose,
  openEntry,
  project,
  remove,
  sections,
  setDestination,
  setMode,
  split,
}: {
  appendFragment: (fragment: Entry, target: string, open?: boolean) => void;
  asideWidth: number;
  currentRef: MutableRefObject<Project | null>;
  insertFragment: (fragment: Entry) => void;
  item: Entry | undefined;
  mode: "write" | "read";
  mutate: Mutate;
  onClose: () => void;
  openEntry: (id: string) => void;
  project: Project;
  remove: (e: Entry) => void;
  sections: Entry[];
  setDestination: (destination: string) => void;
  setMode: (mode: "write" | "read") => void;
  split: Split | null;
}) {
  const live = usePanelLifetime();
  const current = currentRef;
  return (
    <>
      <header className="bar">
        <strong className="panel-title">Fragment library</strong>
        <button
          aria-label="Close fragment library"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </header>
      <FragmentLibrary
        project={project}
        onOpen={(id) => {
          openEntry(id);
          setDestination("fragment-editor");
          setMode("write");
        }}
        onTags={(id, tags) =>
          mutate((p) => ({
            ...p,
            entries: p.entries.map((e) =>
              e.id === id ? { ...e, tags } : e,
            ),
          }), undefined, { label: "Edit tags", undo: true, discrete: true })
        }
        activeIds={
          mode === "write"
            ? [
                ...(split?.panes ?? []).map((pane) => (pane.kind === "entry" ? pane.id : undefined)),
                item?.id,
              ].filter((id): id is string => !!id)
            : undefined
        }
        onEdit={(id, content, text, transaction) =>
          !live() || current.current?.id !== project.id ? undefined : mutate((p) => ({
            ...p,
            entries: p.entries.map((e) =>
              e.id === id
                ? { ...e, content, text, updatedAt: now() }
                : e,
            ),
          }), transaction && { entryId: id, transaction }, { undo: false })
        }
        onInsert={insertFragment}
        sections={sections.map((e) => ({ id: e.id, title: e.title }))}
        onAppend={(fragment, sectionId) =>
          appendFragment(fragment, sectionId, false)
        }
        onDelete={remove}
      />
    </>
  );
}
