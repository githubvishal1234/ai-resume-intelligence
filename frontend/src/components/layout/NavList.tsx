import { ChevronRight } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { NAV_GROUPS, navDisabledReason, type NavItem } from "@/constants/navigation";
import { cn } from "@/lib/cn";

const ROW =
  "group/row relative flex items-center gap-2.5 rounded-control px-2.5 py-1.5 text-body-md transition-colors";
// Collapsed sidebar: icon only, centred; the name stays for screen readers and as a tooltip.
const ICON_ROW = "group/row relative flex items-center justify-center rounded-control py-2.5 transition-colors";

export function NavRow({ item, onNavigate, collapsed = false }: { item: NavItem; onNavigate?: () => void; collapsed?: boolean }) {
  const Icon = item.icon;
  if (item.to) {
    return (
      <NavLink
        to={item.to}
        end={item.to === "/"}
        onClick={onNavigate}
        title={collapsed ? item.label : undefined}
        className={({ isActive }) =>
          cn(
            collapsed ? ICON_ROW : ROW,
            isActive
              ? // The current page: brand tint, brand text and a short brand bar on the left edge.
                "bg-primary-fixed font-medium text-on-primary-fixed before:absolute before:inset-y-2 before:-left-3 before:w-[3px] before:rounded-r-full before:bg-primary [&>svg]:text-primary dark:bg-primary/15 dark:text-on-surface"
              : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
            collapsed && isActive && "before:-left-2.5",
          )
        }
      >
        <Icon className={cn("shrink-0", collapsed ? "size-5" : "size-[18px]")} aria-hidden />
        <span className={collapsed ? "sr-only" : "truncate"}>{item.label}</span>
      </NavLink>
    );
  }
  // Not built yet: never a link, never pretends to work.
  const reason = navDisabledReason(item);
  return (
    <span
      role="link"
      aria-disabled="true"
      tabIndex={0}
      title={reason}
      className={cn(collapsed ? ICON_ROW : ROW, "cursor-not-allowed text-outline")}
    >
      <Icon className={cn("shrink-0", collapsed ? "size-5" : "size-[18px]")} aria-hidden />
      <span className={collapsed ? "sr-only" : "truncate"}>{item.label}</span>
      {collapsed ? null : (
        <span className="ml-auto rounded-full bg-surface-container px-2 py-0.5 font-mono text-label-sm text-on-surface-variant">
          P{item.phase}
        </span>
      )}
      <span className="sr-only">{reason}</span>
    </span>
  );
}

export function NavList({ onNavigate, collapsed = false }: { onNavigate?: () => void; collapsed?: boolean }) {
  const { pathname } = useLocation();
  const heading = "px-2.5 text-label-sm font-semibold uppercase tracking-[0.08em] text-outline";
  return (
    <nav aria-label="Primary" className={collapsed ? "space-y-3" : "space-y-5"}>
      {NAV_GROUPS.map((group, index) => {
        const list = (
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.id}>
                <NavRow item={item} onNavigate={onNavigate} collapsed={collapsed} />
              </li>
            ))}
          </ul>
        );
        const here = group.items.some((i) => i.to && pathname.startsWith(i.to));
        // Collapsed: icons, groups split by a thin line. "More tools" shows only while you are on one
        // of its pages (like its closed group when expanded), so the rail fits the screen.
        if (collapsed) {
          if (group.collapsible && !here) return null;
          return (
            <div key={group.id} className={cn(index > 0 && "border-t border-hairline pt-3")}>
              <p className="sr-only">{group.label}</p>
              {list}
            </div>
          );
        }
        if (group.collapsible) {
          return (
            <details key={group.id} open={here || undefined} className="group/more">
              <summary className={cn(heading, "mb-1.5 flex cursor-pointer list-none items-center gap-1 hover:text-on-surface")}>
                <ChevronRight className="size-3.5 transition-transform group-open/more:rotate-90" aria-hidden />
                {group.label}
              </summary>
              {list}
            </details>
          );
        }
        return (
          <div key={group.id}>
            <p className={cn(heading, "mb-1.5")}>{group.label}</p>
            {list}
          </div>
        );
      })}
    </nav>
  );
}
