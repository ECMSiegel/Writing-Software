import type { MutableRefObject } from "react";
import { X } from "lucide-react";
import { now, type Entry, type Project } from "../model";
import type { Split } from "../split";
import { storage } from "../storage";
import { scrollFadeRef } from "../components/scrollFade";
import { FragmentLibrary } from "../organization/FragmentLibrary";
import { copyFragmentAssets, importFragment } from "../organization/operations";

export function FragmentAside({
  appendFragment,
  asideWidth,
  currentRef,
  insertFragment,
  item,
  mode,
  mutate,
  onClose,
  openEntry,
  project,
  remove,
  run,
  sections,
  setDestination,
  setMode,
  setNotice,
  split,
}: {
  appendFragment: (fragment: Entry, target: string, open?: boolean) => void;
  asideWidth: number;
  currentRef: MutableRefObject<Project | null>;
  insertFragment: (fragment: Entry) => void;
  item: Entry | undefined;
  mode: "write" | "read";
  mutate: (change: (p: Project) => Project) => void;
  onClose: () => void;
  openEntry: (id: string) => void;
  project: Project;
  remove: (e: Entry) => void;
  run: (action: () => Promise<void>) => Promise<unknown> | void;
  sections: Entry[];
  setDestination: (destination: string) => void;
  setMode: (mode: "write" | "read") => void;
  setNotice: (text: string) => void;
  split: Split | null;
}) {
  const current = currentRef;
  return (
    <aside
      className="research-aside fragment-aside"
      ref={scrollFadeRef}
      style={{ width: asideWidth }}
    >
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
          }))
        }
        onCopy={(source, fragment) => {
          void run(async () => {
            const target = current.current;
            if (!target) return;
            await copyFragmentAssets(target.id, source.id, fragment, storage);
            if (current.current?.id !== target.id) return;
            mutate((p) => importFragment(p, source, fragment));
            setNotice("Fragment copied with its source references.");
          });
        }}
        activeIds={
          mode === "write"
            ? [
                ...(split?.panes ?? []).map((pane) => (pane.kind === "entry" ? pane.id : undefined)),
                item?.id,
              ].filter((id): id is string => !!id)
            : undefined
        }
        onEdit={(id, content, text) =>
          current.current?.id !== project.id ? undefined : mutate((p) => ({
            ...p,
            entries: p.entries.map((e) =>
              e.id === id
                ? { ...e, content, text, updatedAt: now() }
                : e,
            ),
          }))
        }
        onInsert={insertFragment}
        sections={sections.map((e) => ({ id: e.id, title: e.title }))}
        onAppend={(fragment, sectionId) =>
          appendFragment(fragment, sectionId, false)
        }
        onDelete={remove}
      />
    </aside>
  );
}
