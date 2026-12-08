import React from "react";
import { Card } from "../core/Card";
import { Icon } from "../../assets/icons/Icon";
import { shortMoneyValue } from "./ShortMoney";
import { formatNairaShort, parseNairaText } from "../../../domain/money";
import { NotAvailable, ValueLoading, isMissing } from "../core/NotAvailable";

/**
 * The KPI tile that opens a page: a quiet label (with an optional muted glyph), the figure,
 * then the change and a caption. The number carries the card; colour is kept for the change
 * alone, so it means something when it appears.
 *  - `tint` and `layout` are accepted for older call sites and ignored.
 *  - `labelPosition="bottom"` is the minimal variant: label under the value, no caption.
 *  - The figure never wraps: it scales down to fit the card (see `.tk-stat-card` in styles.css).
 */
export function StatCard({
  icon,
  label,
  value,
  delta,
  direction = "up",
  higherIsBetter = true,
  caption,
  sparkline,
  labelPosition = "top",
  loading = false,
  style,
}: StatCardProps) {
  // Colour says whether the change is good, not which way it moved: a rise in cancellations is bad.
  const flat = direction == null || /^[+-]?0+(\.0+)?\s*(%|pts?)?$/i.test(String(delta ?? "").trim()) || String(delta ?? "").trim() === "—";
  const good = (direction !== "down") === higherIsBetter;
  const deltaColor = flat ? "var(--tk-ink-400)" : good ? "var(--tk-success)" : "var(--tk-danger)";
  const labelBelow = labelPosition === "bottom";
  // Naira amounts show short (₦1.53m) with the exact figure on hover; fit the card to what's shown.
  const money = parseNairaText(value);
  const shown = money == null ? value : formatNairaShort(money);
  const fit = {
    "--tk-stat-len": !loading && !isMissing(value) && (typeof shown === "string" || typeof shown === "number") ? Math.max(1, String(shown).length) : undefined,
  } as React.CSSProperties;

  const labelEl = (
    <span className="tk-stat-label">
      {icon && !labelBelow && <Icon name={icon} size={14} aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );

  return (
    <Card className="tk-stat-card" style={{ ...fit, ...style }}>
      {!labelBelow && labelEl}
      <span className="tk-metric tk-stat-value">{loading ? <ValueLoading width={72} height={28} /> : isMissing(value) ? <NotAvailable /> : shortMoneyValue(value)}</span>
      {labelBelow && labelEl}
      {!labelBelow && !loading && (delta || caption) && (
        <span className="tk-stat-foot">
          {delta && (
            <span className="tk-stat-delta" style={{ color: deltaColor }}>
              {direction != null && !flat && <Icon name={direction === "down" ? "arrow-down" : "arrow-up"} size={12} aria-hidden="true" />}
              {delta}
            </span>
          )}
          {caption && <span className="tk-stat-caption">{caption}</span>}
        </span>
      )}
      {sparkline}
    </Card>
  );
}

/**
 * @startingPoint section="Data" subtitle="KPI tile with delta" viewport="700x140"
 */
export interface StatCardProps {
  /** Lucide glyph shown small and muted beside the label */
  icon?: string;
  /** ignored: kept so older call sites still compile */
  tint?: 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'teal' | 'navy' | string;
  label: React.ReactNode;
  value: React.ReactNode;
  /** e.g. "24%" — rendered with an arrow; green when the change is good, red when bad */
  delta?: React.ReactNode;
  direction?: 'up' | 'down' | null;
  /** false for metrics where a rise is bad (cancellations, overdue) */
  higherIsBetter?: boolean;
  /** grey trailing caption, e.g. "vs last month" — ignored when labelPosition="bottom" */
  caption?: React.ReactNode;
  /** optional <Sparkline/> under the figure */
  sparkline?: React.ReactNode;
  /** ignored: kept so older call sites still compile */
  layout?: 'row' | 'stack';
  /** 'bottom' renders the label under the value instead of above it, and drops the caption */
  labelPosition?: 'top' | 'bottom';
  /** true while the figure is still on its way: shows a shimmer instead of Not available */
  loading?: boolean;
  style?: React.CSSProperties;
}
