import type { SectionPorts } from "../editor/useSectionEditor";

/** What a section's editor reads from its body, with nothing behind it but `item`; a test gives what else it needs. */
export function fakeSectionPorts<Item extends { id: string }>(item: Item, ports: { [name in keyof SectionPorts]?: unknown } = {}): SectionPorts {
  const none = () => {};
  return {
    onEdit: none,
    itemRef: { current: item },
    analysisRevisionRef: { current: { entryId: item.id, revision: 0 } },
    focusModeRef: { current: false }, proseCheckRef: { current: false }, dismissedIssuesRef: { current: new Set<string>() },
    settingsRef: { current: undefined }, shortcutsRef: { current: {} }, actionCtxRef: { current: {} }, writerRootRef: { current: null },
    setTableMenuAt: none, setProseIssues: none, setProsePage: none, setProsePending: none, setProseUnavailable: none, setTick: none,
    ...ports,
  } as unknown as SectionPorts;
}
