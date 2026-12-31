import { useRef } from "react";
import type { SectionBodyProps } from "./SectionBody";
import type { SectionPorts } from "./useSectionEditor";

/** The refs and setters a section's editor reads from its body. */
export function useBodyPorts({
  item,
  documentSettings,
  focusMode,
  proseCheck,
  shortcuts,
  onEdit,
  actionCtxRef,
  writerRootRef,
  setTableMenuAt,
  setTick,
  prose,
}: SectionBodyProps): SectionPorts {
  const settingsRef = useRef(documentSettings);
  settingsRef.current = documentSettings;
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;
  const focusModeRef = useRef(focusMode);
  focusModeRef.current = focusMode;
  const proseCheckRef = useRef(proseCheck);
  proseCheckRef.current = proseCheck;
  const itemRef = useRef(item);
  itemRef.current = item;
  const analysisRevisionRef = useRef({
    entryId: item.id,
    revision: item.contentRevision ?? 0,
  });
  if (analysisRevisionRef.current.entryId !== item.id) {
    analysisRevisionRef.current = {
      entryId: item.id,
      revision: item.contentRevision ?? 0,
    };
  } else if (
    (item.contentRevision ?? 0) > analysisRevisionRef.current.revision
  ) {
    analysisRevisionRef.current.revision = item.contentRevision ?? 0;
  }
  const dismissedIssuesRef = useRef(prose.dismissed);
  dismissedIssuesRef.current = prose.dismissed;
  return {
    onEdit,
    focusModeRef,
    proseCheckRef,
    itemRef,
    analysisRevisionRef,
    dismissedIssuesRef,
    settingsRef,
    shortcutsRef,
    actionCtxRef,
    writerRootRef,
    setTableMenuAt,
    setProseIssues: prose.setIssues,
    setProsePage: prose.setPage,
    setProsePending: prose.setPending,
    setProseUnavailable: prose.setUnavailable,
    setTick,
  };
}
