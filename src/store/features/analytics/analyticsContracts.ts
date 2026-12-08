// Adapts the company analytics and wallet-transaction responses to the screens' view models.
// Missing or unparseable values become null so the screens can show `Not available`.

type Source = Record<string, unknown> | null | undefined;

const object = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const list = (value: unknown): Record<string, unknown>[] | null =>
  Array.isArray(value) && value.every((item) => object(item)) ? value as Record<string, unknown>[] : null;
export const text = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value.trim() : null;
const number = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const count = (value: unknown): number | null => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : null;
/** Money arrives as a number or a decimal string ("1450000"). */
export const amount = (value: unknown): number | null => {
  const parsed = number(value) ?? (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : null);
  return parsed !== null && Math.abs(parsed) <= Number.MAX_SAFE_INTEGER ? parsed : null;
};
const isoDate = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
const monthKey = (value: unknown): string | null => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : null;

const lagos = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', ...options });
export const dateTimeLabel = (iso: string | null) => iso ? lagos({ dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : null;
export const dateLabel = (iso: string | null) => iso ? lagos({ dateStyle: 'medium' }).format(new Date(iso)) : null;
export const monthLabel = (key: string, long = false) => lagos(long ? { month: 'long', year: 'numeric' } : { month: 'short' }).format(new Date(`${key}-15T12:00:00Z`));

/* ---------- Earnings analytics (GET /company/earnings) ---------- */

export const PERIODS = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: '12m', label: '12 months' },
  { value: 'ytd', label: 'Year to date' },
] as const;
export type Period = typeof PERIODS[number]['value'];

export interface SeriesBucket { key: string; axis: string; title: string; total: number | null; count: number | null }
export interface RankedItem { id: string; label: string; total: number | null }
export interface MonthRow { month: string; label: string; longLabel: string; earnings: number; expenses: number; net: number }

export interface EarningsAnalytics {
  from: string | null;
  to: string | null;
  granularity: string | null;
  totalEarned: number | null;
  payments: number | null;
  averagePayment: number | null;
  previousPeriod: number | null;
  changePercent: number | null;
  expectedFromActiveJobs: number | null;
  activeJobs: number | null;
  series: SeriesBucket[] | null;
  topTrucks: RankedItem[] | null;
  topDrivers: RankedItem[] | null;
  wallet: { available: number | null; locked: number | null; pendingWithdrawals: number | null };
  lifetime: { netEarned: number | null; payments: number | null; unpaidEarnings: number | null; unpaidJobs: number | null };
  months: MonthRow[] | null;
  monthlyChange: number | null;
  definitions: { earnings: string | null; expenses: string | null };
}

/** A series label is a month ("2026-10"), a day or a week start ("2026-10-14"). */
function bucket(label: string, granularity: string | null): Pick<SeriesBucket, 'axis' | 'title'> | null {
  if (monthKey(label)) return { axis: monthLabel(label), title: monthLabel(label, true) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(label) && Number.isFinite(Date.parse(`${label}T12:00:00Z`))) {
    const date = new Date(`${label}T12:00:00Z`);
    const axis = lagos({ month: 'short', day: 'numeric' }).format(date);
    const title = granularity === 'week' ? `Week of ${axis}` : lagos({ weekday: 'short', month: 'short', day: 'numeric' }).format(date);
    return { axis, title };
  }
  return null;
}

const lagosDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

/**
 * Every bucket key the period covers, oldest first. The API lists only buckets that had
 * payments, so the chart fills the rest with zeros. Granularity is "day" or "month".
 */
function periodKeys(from: string | null, to: string | null, granularity: string | null): string[] | null {
  if (!from || !to || (granularity !== 'day' && granularity !== 'month')) return null;
  const start = lagosDay(from), end = lagosDay(to);
  const keys: string[] = [];
  if (granularity === 'month') {
    let [year, month] = start.slice(0, 7).split('-').map(Number);
    const last = end.slice(0, 7);
    for (let key = start.slice(0, 7); key <= last && keys.length < 400; ) {
      keys.push(key);
      month += 1; if (month > 12) { month = 1; year += 1; }
      key = `${year}-${String(month).padStart(2, '0')}`;
    }
  } else {
    for (let time = Date.parse(`${start}T12:00:00Z`), stop = Date.parse(`${end}T12:00:00Z`); time <= stop && keys.length < 400; time += 86400000) {
      keys.push(new Date(time).toISOString().slice(0, 10));
    }
  }
  return keys;
}

export function earningsAnalyticsView(source: Source): EarningsAnalytics {
  const period = object(source?.period), summary = object(source?.summary), wallet = object(source?.wallet);
  const lifetime = object(source?.lifetime), monthly = object(source?.monthly);
  const granularity = text(period?.granularity);
  const seriesRows = list(source?.series);
  const keys = periodKeys(isoDate(period?.from), isoDate(period?.to), granularity);
  const byKey = new Map(seriesRows?.map((row) => [text(row.label) ?? '', row]) ?? []);
  // Every listed bucket must fall inside the period, or the series can't be trusted.
  const fits = keys && seriesRows && [...byKey.keys()].every((key) => keys.includes(key));
  const series = fits ? keys.map((key) => {
    const row = byKey.get(key);
    const labels = bucket(key, granularity);
    return labels ? { key, ...labels, total: row ? amount(row.total) : 0, count: row ? count(row.count) : 0 } : null;
  }) : null;
  const ranked = (rows: Record<string, unknown>[] | null, name: (row: Record<string, unknown>) => string | null) =>
    rows?.map((row) => ({ id: text(row.id) ?? '', label: name(row) ?? '', total: amount(row.total) })).filter((row) => row.id && row.label) ?? null;
  const monthlyRows = monthly?.currency === 'NGN' ? list(monthly.series) : null;
  const months = monthlyRows?.every((row) => monthKey(row.month) && amount(row.earnings) !== null && amount(row.expenses) !== null)
    ? monthlyRows.map((row) => {
      const key = row.month as string, earnings = amount(row.earnings) as number, expenses = amount(row.expenses) as number;
      return { month: key, label: monthLabel(key), longLabel: monthLabel(key, true), earnings, expenses, net: earnings - expenses };
    }) : null;
  const definitions = object(monthly?.definitions);
  return {
    from: isoDate(period?.from), to: isoDate(period?.to), granularity,
    totalEarned: amount(summary?.totalEarned), payments: count(summary?.payments), averagePayment: amount(summary?.averagePayment),
    previousPeriod: amount(summary?.previousPeriod), changePercent: number(summary?.changePercent),
    expectedFromActiveJobs: amount(summary?.expectedFromActiveJobs), activeJobs: count(summary?.activeJobs),
    series: series && series.every(Boolean) ? series as SeriesBucket[] : null,
    topTrucks: ranked(list(source?.topTrucks), (row) => text(row.plateNumber)),
    topDrivers: ranked(list(source?.topDrivers), (row) => text(row.name)),
    wallet: { available: amount(wallet?.available), locked: amount(wallet?.locked), pendingWithdrawals: amount(wallet?.pendingWithdrawals) },
    lifetime: lifetime?.currency === 'NGN'
      ? { netEarned: amount(lifetime.netEarned), payments: count(lifetime.payments), unpaidEarnings: amount(lifetime.unpaidEarnings), unpaidJobs: count(lifetime.unpaidJobs) }
      : { netEarned: null, payments: null, unpaidEarnings: null, unpaidJobs: null },
    months, monthlyChange: monthly?.currency === 'NGN' ? number(monthly.changePercent) : null,
    definitions: { earnings: text(definitions?.earnings), expenses: text(definitions?.expenses) },
  };
}

/* ---------- Bids (GET /company/bids summary) ---------- */

export interface BidSummary { active: number | null; won: number | null; lost: number | null; expired: number | null; withdrawn: number | null; jobsBidOn: number | null; jobsWon: number | null; winRate: number | null }
export function bidSummaryView(source: Source): BidSummary {
  const summary = object(source?.summary);
  const winRate = number(summary?.winRate);
  return {
    active: count(summary?.active), won: count(summary?.won), lost: count(summary?.lost), expired: count(summary?.expired),
    withdrawn: count(summary?.withdrawn), jobsBidOn: count(summary?.jobsBidOn), jobsWon: count(summary?.jobsWon),
    winRate: winRate !== null && winRate >= 0 && winRate <= 100 ? winRate : null,
  };
}

/* ---------- Wallet transactions (GET /wallets/transactions) ---------- */

/** Types a trucking company's wallet can hold. Labels come from GET /wallets/transaction-types. */
export const COMPANY_TRANSACTION_TYPES = ['ESCROW_RELEASE', 'MOBILIZATION', 'FINAL_PAYMENT', 'WITHDRAWAL', 'REFUND', 'DEMURRAGE', 'DEPOSIT'];
export const TRANSACTION_STATUSES = [
  { value: 'COMPLETED', label: 'Completed', tone: 'success' },
  { value: 'PENDING', label: 'Pending', tone: 'warning' },
  { value: 'PROCESSING', label: 'Processing', tone: 'info' },
  { value: 'FAILED', label: 'Failed', tone: 'danger' },
  { value: 'REVERSED', label: 'Reversed', tone: 'neutral' },
] as const;

export interface TransactionType { type: string; label: string; direction: 'CREDIT' | 'DEBIT' | null }
export function transactionTypesView(source: Source): TransactionType[] | null {
  const rows = list(source?.types);
  if (!rows) return null;
  return rows.map((row): TransactionType => ({ type: text(row.type) ?? '', label: text(row.label) ?? '', direction: row.direction === 'CREDIT' || row.direction === 'DEBIT' ? row.direction : null }))
    .filter((row) => row.type && row.label && COMPANY_TRANSACTION_TYPES.includes(row.type));
}

export interface Transaction {
  id: string;
  reference: string | null;
  type: string | null;
  label: string | null;
  direction: 'CREDIT' | 'DEBIT' | null;
  /** gross, positive */
  amount: number | null;
  fee: number | null;
  /** what moved in or out of the wallet, positive */
  net: number | null;
  status: string | null;
  statusLabel: string | null;
  statusTone: string;
  escrowLabel: string | null;
  description: string | null;
  jobId: string | null;
  jobNumber: string | null;
  paidFrom: string | null;
  paidTo: string | null;
  failureReason: string | null;
  createdAt: string | null;
  balanceAfter: number | null;
  receipt: { requestedAt: string | null; paidAt: string | null; feePercent: number | null } | null;
  dispute: { reference: string | null; status: string | null; open: boolean } | null;
}

export function transactionView(source: Record<string, unknown>): Transaction | null {
  const id = text(source.id);
  if (!id) return null;
  const status = text(source.status);
  const known = TRANSACTION_STATUSES.find((item) => item.value === status);
  const gross = amount(source.amount), fee = amount(source.fee);
  const net = amount(source.netAmount) ?? (gross !== null && fee !== null ? gross - fee : null);
  const escrow = object(source.escrow), paidFrom = object(source.paidFrom), receipt = object(source.receipt), dispute = object(source.dispute);
  return {
    id, reference: text(source.reference), type: text(source.type), label: text(source.label),
    direction: source.direction === 'CREDIT' || source.direction === 'DEBIT' ? source.direction : null,
    amount: gross, fee, net, status, statusLabel: known?.label ?? null, statusTone: known?.tone ?? 'neutral',
    escrowLabel: text(escrow?.label), description: text(source.description),
    jobId: text(source.jobId), jobNumber: text(source.jobNumber),
    paidFrom: text(paidFrom?.label) ?? text(source.paymentMethod), paidTo: text(source.paidTo),
    failureReason: text(source.failureReason) ?? text(receipt?.failureReason),
    createdAt: isoDate(source.createdAt), balanceAfter: amount(source.balanceAfter),
    receipt: receipt ? { requestedAt: isoDate(receipt.requestedAt), paidAt: isoDate(receipt.paidAt), feePercent: number(receipt.feePercent) } : null,
    dispute: dispute ? { reference: text(dispute.reference), status: text(dispute.status), open: dispute.open === true } : null,
  };
}

export interface TransactionPage { rows: Transaction[]; total: number; page: number; pageCount: number }
export function transactionPageView(source: Source, page: number): TransactionPage | null {
  const rows = list(source?.transactions), pagination = object(source?.pagination);
  const total = count(pagination?.total), pageCount = count(pagination?.totalPages);
  if (!rows || total === null || pageCount === null || pagination?.page !== page) return null;
  const mapped = rows.map(transactionView);
  return mapped.every(Boolean) ? { rows: mapped as Transaction[], total, page, pageCount } : null;
}

export const DISPUTE_REASONS = [
  { value: 'NOT_RECEIVED', label: 'Money not received' },
  { value: 'WRONG_AMOUNT', label: 'Wrong amount' },
  { value: 'DUPLICATE_CHARGE', label: 'Charged twice' },
  { value: 'FAILED_BUT_DEBITED', label: 'Failed but money left my wallet' },
  { value: 'UNAUTHORIZED', label: 'I didn’t make this' },
  { value: 'OTHER', label: 'Something else' },
];
