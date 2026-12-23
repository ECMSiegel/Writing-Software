import type { SidebarCtx } from "./types";
import { SidebarGroup } from "./SidebarGroup";

/** The bottom rows (Read, Comments, History, Settings): one Tab stop, Up and Down between them. */
export function BottomRows({ ctx }: { ctx: SidebarCtx }) {
  return (
    <nav
      className="sidebar-bottom-groups"
      ref={ctx.bottomGroupsContainer}
      {...ctx.bottomKeys}
      aria-label="Project features"
    >
      {ctx.bottomOrder.map((id, index) => (
        <SidebarGroup key={id} id={id} index={index} ctx={ctx} />
      ))}
    </nav>
  );
}
