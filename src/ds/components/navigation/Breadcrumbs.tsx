'use client';
import React from 'react';
import { Icon } from '../../assets/icons/Icon';
import { Link } from '../../../router';
import { NAV } from '../../../nav';

// Sidebar pages by label, plus the names screens use for them in crumbs.
const PAGE_PATHS = new Map<string, string>([
  ...NAV.flatMap((group) => group.items.map((item) => [item.label.toLowerCase(), '/' + item.id] as [string, string])),
  ['my fleet', '/fleet'],
  ['settings', '/company-settings'],
]);

/** Resolve a crumb to { label, to?, onClick? }. Plain strings that match a sidebar page become links. */
function resolve(item: string | Crumb): Crumb {
  if (item && typeof item === 'object') return item;
  const to = PAGE_PATHS.get(String(item).toLowerCase());
  return to ? { label: item, to } : { label: item };
}

/**
 * Home › Page › Current. Earlier crumbs link when they have `to`, `href` or `onClick`
 * (or are a sidebar page name); the current page is plain text.
 */
export function Breadcrumbs({ items = [], home = true, style }: BreadcrumbsProps) {
  const crumbs = items.map(resolve);
  return (
    <nav className="tk-breadcrumbs" aria-label="Breadcrumb" style={style}>
      <ol>
        {home && (
          <li>
            <Link to="/dashboard" className="tk-breadcrumb-home" aria-label="Dashboard"><Icon name="house" size={14} /></Link>
          </li>
        )}
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          const href = crumb.to || crumb.href || (typeof crumb.label === 'string' ? PAGE_PATHS.get(crumb.label.toLowerCase()) : undefined);
          return (
            <li key={String(crumb.label) + i}>
              {(home || i > 0) && <Icon name="chevron-right" size={13} className="tk-breadcrumb-sep" />}
              {last ? <span aria-current="page" className="tk-breadcrumb-current">{crumb.label}</span>
                : href ? <Link to={href} className="tk-breadcrumb-link">{crumb.label}</Link>
                  : crumb.onClick ? <button type="button" className="tk-breadcrumb-link" onClick={crumb.onClick}>{crumb.label}</button>
                    : <span className="tk-breadcrumb-text">{crumb.label}</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export interface Crumb { label: React.ReactNode; to?: string; href?: string; onClick?: () => void; }
export interface BreadcrumbsProps { items: Array<string | Crumb>; home?: boolean; style?: React.CSSProperties; }
