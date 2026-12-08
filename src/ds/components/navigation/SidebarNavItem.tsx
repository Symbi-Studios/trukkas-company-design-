import React from "react";
import NextLink from "next/link";
import { Icon } from "../../assets/icons/Icon";

/**
 * One sidebar row. Active is a soft grey fill with full-strength ink; idle rows are muted and
 * wash grey on hover. Pass `href` to render a real link (cmd-click, open in new tab);
 * without it the row is a button that calls `onClick`.
 */
export function SidebarNavItem({
  icon,
  label,
  active,
  collapsed,
  expandable,
  expanded,
  badge,
  depth = 0,
  href,
  onClick,
  style,
}: SidebarNavItemProps) {
  const content = (
    <>
      {icon && <Icon name={icon} size={16} aria-hidden="true" />}
      {!collapsed && <span className="tk-nav-label">{label}</span>}
      {!collapsed && badge}
      {!collapsed && expandable && (
        <Icon name={expanded ? "chevron-down" : "chevron-right"} size={14} aria-hidden="true" />
      )}
    </>
  );
  const name = typeof label === "string" ? label : undefined;
  const props = {
    className: "tk-nav-item",
    "data-active": active || undefined,
    "aria-current": active ? ("page" as const) : undefined,
    "aria-label": collapsed ? name : undefined,
    title: collapsed ? name : undefined,
    style: { paddingLeft: 10 + depth * 16, ...style },
  };
  if (href) {
    return <NextLink href={href} onClick={onClick} {...props}>{content}</NextLink>;
  }
  return <button type="button" onClick={onClick} {...props}>{content}</button>;
}

export interface SidebarNavItemProps {
  /** Lucide glyph id */
  icon?: string;
  label: React.ReactNode;
  active?: boolean;
  /** icon-only rail */
  collapsed?: boolean;
  expandable?: boolean;
  expanded?: boolean;
  /** e.g. a <CountBadge/> */
  badge?: React.ReactNode;
  /** 1 for a child item under an expanded group */
  depth?: number;
  /** renders a real link */
  href?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
}
