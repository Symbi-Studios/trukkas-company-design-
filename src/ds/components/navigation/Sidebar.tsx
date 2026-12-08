import React from "react";
import { Logo } from "../core/Logo";
import { Icon } from "../../assets/icons/Icon";

/** Fixed-width navigation column — white, with a hairline right edge.
 *  Children are SidebarSectionLabel + SidebarNavItem rows. */
export function Sidebar({ collapsed, children, header, footer, onCollapse, style }: SidebarProps) {
  return (
    <aside
      className="tk-scroll tk-sidebar"
      data-collapsed={collapsed || undefined}
      style={{
        width: collapsed
          ? "var(--tk-w-sidebar-collapsed)"
          : "var(--tk-w-sidebar)",
        flex: "0 0 auto",
        display: "flex",
        flexDirection: "column",
        background: "var(--tk-surface)",
        borderRight: "1px solid var(--tk-line)",
        height: "100%",
        overflowY: "auto",
        transition: "width var(--tk-dur-slow) var(--tk-ease)",
        ...style,
      }}
    >
      <div style={{ padding: "18px 14px 6px" }}>
        <Logo showWordmark={!collapsed} size={36} />
      </div>
      {header && <div style={{ padding: "8px 14px 6px" }}>{header}</div>}
      <nav
        style={{
          flex: 1,
          padding: "6px 10px 12px",
          display: "grid",
          alignContent: "start",
        }}
      >
        {children}
      </nav>
      {footer && <div style={{ padding: "0 10px 12px" }}>{footer}</div>}
      {onCollapse && (
        <button
          type="button"
          onClick={onCollapse}
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand menu" : undefined}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            margin: "0 10px 14px",
            padding: "0 12px",
            height: 36,
            borderRadius: "var(--tk-r-md)",
            border: 0,
            background: "transparent",
            cursor: "pointer",
            color: "var(--tk-ink-400)",
            font: "500 13px/1 var(--tk-font-sans)",
          }}
        >
          <Icon
            name={collapsed ? "chevrons-right" : "chevrons-left"}
            size={16}
            aria-hidden="true"
          />
          {!collapsed && <span aria-hidden="true">Collapse menu</span>}
        </button>
      )}
    </aside>
  );
}

/**
 * @startingPoint section="Navigation" subtitle="Console sidebar" viewport="700x460"
 */
export interface SidebarProps {
  collapsed?: boolean;
  header?: React.ReactNode;
  children?: React.ReactNode;
  /** pinned block above the collapse control — the promo card or an account chip */
  footer?: React.ReactNode;
  onCollapse?: () => void;
  style?: React.CSSProperties;
}
