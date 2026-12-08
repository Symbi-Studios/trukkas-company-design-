import React from 'react';
import { RouteStack, RouteStackProps } from '../patterns/RouteStack';
import { Badge, BadgeTone, TK_STATUS } from '../core/Badge';
import { Icon } from '../../assets/icons/Icon';
import { isMissing } from '../core/NotAvailable';

const TONE_INK: Record<string, string> = {
  success: 'var(--tk-success)', info: 'var(--tk-blue)', warning: 'var(--tk-warning)', danger: 'var(--tk-danger)',
  neutral: 'var(--tk-neutral)', purple: 'var(--tk-purple)', orange: 'var(--tk-orange-ink)', teal: 'var(--tk-teal)',
};

type Render<T> = (row: T) => React.ReactNode;
/** A card line: a render function, optionally with a small leading icon. */
export type BoardField<T> = Render<T> | { icon?: string; value: Render<T> };

export interface BoardCard<T> {
  title: Render<T>;
  subtitle?: Render<T>;
  /** small chip in the top-right corner, e.g. an amount */
  value?: Render<T>;
  route?: (row: T) => RouteStackProps;
  body?: BoardField<T>[];
  footer?: BoardField<T>[];
}

export interface BoardLane { value: string; label: string; tone?: BadgeTone }

export interface DataBoardProps<T> {
  rows: T[];
  /** the lane a row belongs in */
  groupBy: (row: T) => string | null | undefined;
  /** lanes in order; rows with any other value get their own lane at the end */
  groups: Array<string | BoardLane>;
  card: BoardCard<T>;
  onRowClick?: (row: T) => void;
  rowKey?: (row: T, index: number) => React.Key;
  selectedKey?: React.Key | null;
  hideEmpty?: boolean;
  emptyLabel?: string;
}

// A line whose value is empty or a bare dash is left off the card.
const shown = (node: React.ReactNode) => node != null && node !== false && !(typeof node === 'string' && isMissing(node));
const renderField = <T,>(field: BoardField<T>, row: T) => (typeof field === 'function' ? field(row) : field.value(row));
const fieldIcon = <T,>(field: BoardField<T>) => (typeof field === 'function' ? null : field.icon || null);

/** Status lanes of compact cards — the "Board" side of a List / Board table. */
export function DataBoard<T>({ rows, groupBy, groups, card, onRowClick, rowKey = (row: any, index) => row?.id ?? index,
  selectedKey, hideEmpty = false, emptyLabel = 'Nothing here' }: DataBoardProps<T>) {
  const label = (row: T) => String(groupBy(row) ?? '').trim() || 'Not available';
  const lanes: BoardLane[] = groups.map((group) => (typeof group === 'string' ? { value: group, label: group } : group))
    .map((lane) => ({ ...lane, tone: lane.tone || TK_STATUS[lane.label] || 'neutral' }));
  // Keep unexpected statuses visible without dropping records.
  rows.forEach((row) => { const value = label(row); if (!lanes.some((lane) => lane.value === value)) lanes.push({ value, label: value, tone: 'neutral' }); });
  const keyed = rows.map((row, index) => ({ row, key: rowKey(row, index) }));
  const visible = hideEmpty ? lanes.filter((lane) => keyed.some(({ row }) => label(row) === lane.value)) : lanes;
  const activate = (event: React.MouseEvent, row: T) => {
    if ((event.target as HTMLElement).closest('a, button, input, select, textarea, [role="combobox"]')) return;
    onRowClick?.(row);
  };
  const line = (field: BoardField<T>, row: T, index: number) => {
    const value = renderField(field, row);
    if (!shown(value)) return null;
    const icon = fieldIcon(field);
    return <div key={index} className="tk-board-field">{icon && <Icon name={icon} size={14} className="tk-board-field-icon" />}<div className="tk-board-field-value">{value}</div></div>;
  };
  return (
    <div className="tk-board tk-scroll" style={{ '--tk-board-lane-count': Math.max(1, visible.length), '--tk-board-gap-space': `${Math.max(0, visible.length - 1) * 14}px` } as React.CSSProperties}>
      {!visible.length && <div className="tk-board-empty">{emptyLabel}</div>}
      {visible.map((lane) => {
        const items = keyed.filter(({ row }) => label(row) === lane.value);
        return (
          <section className="tk-board-column" key={lane.value} aria-label={lane.label}>
            <header className="tk-board-column-head">
              <span className="tk-board-lane-swatch" style={{ background: TONE_INK[lane.tone || 'neutral'] }} />
              <span className="tk-board-lane-label">{lane.label}</span>
              <span className="tk-board-lane-count">{items.length}</span>
            </header>
            <div className="tk-board-cards">
              {!items.length && <div className="tk-board-empty">{emptyLabel}</div>}
              {items.map(({ row, key }) => {
                const chip = card.value?.(row);
                const subtitle = card.subtitle?.(row);
                return (
                  <div key={key} className={'tk-board-card' + (selectedKey != null && selectedKey === key ? ' active' : '')}
                    role={onRowClick ? 'button' : undefined} tabIndex={onRowClick ? 0 : undefined}
                    onClick={onRowClick ? (event) => activate(event, row) : undefined}
                    onKeyDown={onRowClick ? (event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onRowClick(row); } } : undefined}>
                    <div className="tk-board-card-top">
                      <Badge tone={lane.tone} dot>{lane.label}</Badge>
                      {shown(chip) && <span className="tk-board-card-chip">{chip}</span>}
                    </div>
                    <div className="tk-board-card-heading">
                      <div className="tk-board-card-title">{card.title(row)}</div>
                      {shown(subtitle) && <div className="tk-board-card-subtitle">{subtitle}</div>}
                    </div>
                    {card.route && <div className="tk-board-card-route"><RouteStack {...card.route(row)} /></div>}
                    {!!card.body?.length && <div className="tk-board-card-body">{card.body.map((field, index) => line(field, row, index))}</div>}
                    {!!card.footer?.length && <div className="tk-board-card-foot">{card.footer.map((field, index) => line(field, row, index))}</div>}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
