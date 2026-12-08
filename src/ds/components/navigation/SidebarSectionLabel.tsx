import React from 'react';

/** Group heading in the sidebar: Operations, Finance… Small and muted, so the rows under it carry the weight. */
export function SidebarSectionLabel({ children, style }: SidebarSectionLabelProps) {
  return <div className="tk-nav-section" style={style}>{children}</div>;
}

export interface SidebarSectionLabelProps {
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
