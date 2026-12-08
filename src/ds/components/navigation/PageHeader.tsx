'use client';
import React from 'react';
import { usePathname } from 'next/navigation';
import { Breadcrumbs, type Crumb } from './Breadcrumbs';

/** Title block: breadcrumbs, title, description, right-hand actions. */
export function PageHeader({ crumbs, title, description, actions, meta, style }: PageHeaderProps) {
  const pathname = usePathname() || '/';
  // The dashboard is home: a trail there would only repeat its own title.
  const onDashboard = pathname === '/' || pathname.startsWith('/dashboard');
  const items = onDashboard ? [] : crumbs || [];
  return (
    <header className="tk-page-header" style={style}>
      {items.length > 0 && <Breadcrumbs items={items} />}
      <div className="tk-page-header-row">
        <div className="tk-page-header-copy">
          <div className="tk-page-header-title">
            <h1 className="tk-display">{title}</h1>
            {meta}
          </div>
          {description && <p className="tk-page-header-description">{description}</p>}
        </div>
        {actions && <div className="tk-page-header-actions">{actions}</div>}
      </div>
    </header>
  );
}

/**
 * @startingPoint section="Navigation" subtitle="Page title block with actions" viewport="700x150"
 */
export interface PageHeaderProps {
  crumbs?: Array<string | Crumb>;
  title: React.ReactNode;
  /** one factual sentence describing what the page manages */
  description?: React.ReactNode;
  /** Buttons, right-aligned; at most one primary */
  actions?: React.ReactNode;
  /** inline node beside the title, e.g. a Badge */
  meta?: React.ReactNode;
  style?: React.CSSProperties;
}
