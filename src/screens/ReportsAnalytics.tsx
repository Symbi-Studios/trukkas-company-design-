'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useNavigate } from '../router';
import {
  BreakdownBar, DataTable, IconButton, Leaderboard, MetricStrip, NotAvailable, PageHeader, ShortMoney, Tabs, TrendChart, ValueLoading,
} from '../ds';
import type { MetricStripItem } from '../ds';
import { LoadError } from '../components/LoadError';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { useGetCompanyDashboardQuery } from '../store/features/dashboard/dashboardApi';
import { useGetBidSummaryQuery, useGetEarningsAnalyticsQuery } from '../store/features/analytics/analyticsApi';
import { PERIODS, type EarningsAnalytics, type MonthRow, type Period } from '../store/features/analytics/analyticsContracts';
import {
  Panel, Quiet, SectionLoading, Segmented, TextLink, fmtCount, fmtMoney, fmtMoneyFull, fmtPercent, lagosToday, percentChange, previousRange, rangeFor, shortRange,
} from './analytics/analyticsShared';
import { JOB_PAYMENTS, ReportDownloads, useReportDownload } from './analytics/ReportDownloads';
import styles from './analytics/Analytics.module.css';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'statements', label: 'Financial reports' },
] as const;
type Tab = typeof TABS[number]['value'];

const VIZ = ['var(--tk-viz-1)', 'var(--tk-viz-2)', 'var(--tk-viz-3)', 'var(--tk-viz-4)', 'var(--tk-viz-5)', 'var(--tk-viz-6)'];
const EXPENSES_NOTE = 'Expenses are completed maintenance and bank withdrawal fees. Fuel, driver pay and other costs aren’t tracked yet.';

/** Value for a metric: placeholder while loading, Not available once loaded without it. */
const metric = (loading: boolean, value: React.ReactNode | null | undefined) => loading ? <ValueLoading /> : value == null ? <NotAvailable /> : value;
const money = (value: number | null | undefined) => value == null ? null : <ShortMoney value={value} />;

export function ReportsAnalytics() {
  const navigate = useNavigate();
  const searchParams = useSearchParams();
  const tab: Tab = searchParams.get('tab') === 'statements' ? 'statements' : 'overview';
  const goTab = (value: string) => navigate(value === 'overview' ? '/analytics' : `/analytics?tab=${value}`, { replace: true });

  return (
    <div className={styles.hub}>
      <PageHeader title="Reports & Analytics"
        description="What your trucks earned, who earned it and how your bids are doing, with monthly statements to download." />
      <Tabs items={TABS.map(({ value, label }) => ({ value, label }))} value={tab} onChange={goTab} />
      {tab === 'overview' ? <Overview /> : <Statements />}
    </div>
  );
}

/* ---------------- Overview ---------------- */

function Overview() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('30d');
  const [chart, setChart] = useState<'amount' | 'payments'>('amount');
  const range = rangeFor(period);
  const earnings = useGetEarningsAnalyticsQuery(period);
  const bids = useGetBidSummaryQuery();
  const dashboard = useGetCompanyDashboardQuery(undefined);
  const data = earnings.currentData;
  const loading = !data && !earnings.error;
  const dimmed = Boolean(data) && earnings.isFetching;
  const bidData = bids.currentData;
  const bidsLoading = !bidData && !bids.error;
  const periodLabel = PERIODS.find((item) => item.value === period)!.label.toLowerCase();
  const compareCaption = period === 'ytd' ? 'vs same span last year' : `vs previous ${periodLabel}`;

  const items: MetricStripItem[] = [
    {
      key: 'earned', label: 'Earned', definition: 'Job payments released from escrow to your wallet in this period.',
      value: metric(loading, money(data?.totalEarned)), ...(data ? percentChange(data.changePercent) : {}),
      caption: data?.previousPeriod != null ? `${compareCaption} (${fmtMoney(data.previousPeriod)})` : undefined,
    },
    { key: 'payments', label: 'Payments received', value: metric(loading, fmtCount(data?.payments)), caption: 'Escrow releases' },
    { key: 'average', label: 'Average payment', value: metric(loading, money(data?.averagePayment)) },
    {
      key: 'expected', label: 'Still to come', definition: 'Money still held in escrow for jobs you’re working on. It’s released as each truck’s trip progresses.',
      value: metric(loading, money(data?.expectedFromActiveJobs)),
      caption: data?.activeJobs != null ? `From ${fmtCount(data.activeJobs)} active ${data.activeJobs === 1 ? 'job' : 'jobs'}` : undefined,
    },
    {
      key: 'winRate', label: 'Bid win rate', definition: 'Jobs you won out of the jobs you bid on, since you joined. Not filtered by date.',
      value: metric(bidsLoading, fmtPercent(bidData?.winRate)),
      caption: bidData?.jobsWon != null && bidData.jobsBidOn != null ? `${fmtCount(bidData.jobsWon)} of ${fmtCount(bidData.jobsBidOn)} jobs · all time` : undefined,
    },
  ];

  const series = data?.series;
  const fleet = dashboard.currentData?.fleetStatus as { label: string; color: string; value: number | null }[] | undefined;

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <Segmented label="Date range" value={period} onChange={setPeriod} options={PERIODS} />
        <span className={styles.toolbarCaption}>
          <strong>{shortRange(range)}</strong>{period === 'ytd' ? '' : <> compared with {shortRange(previousRange(range))}</>}
        </span>
      </div>

      <section className={styles.hero}>
        <MetricStrip items={items} dimmed={dimmed} />
        <div className={styles.heroChart}>
          <div className={styles.toolbar} style={{ marginBottom: 12 }}>
            <Segmented label="Chart" value={chart} onChange={setChart} options={[{ value: 'amount', label: 'Amount earned' }, { value: 'payments', label: 'Payments' }]} />
          </div>
          {earnings.error ? <LoadError compact what="earnings" error={earnings.error} onRetry={earnings.refetch} />
            : loading ? <SectionLoading />
            : !series ? <Quiet>Earnings over time aren’t available right now.</Quiet>
            : (
              <TrendChart type={chart === 'amount' ? 'area' : 'bar'} height={260} dimmed={dimmed}
                labels={series.map((b) => b.axis)} tooltipLabels={series.map((b) => b.title)}
                series={[chart === 'amount'
                  ? { name: 'Earned', color: VIZ[0], points: series.map((b) => b.total) }
                  : { name: 'Payments', color: VIZ[0], points: series.map((b) => b.count) }]}
                format={chart === 'amount' ? fmtMoneyFull : (v) => v.toLocaleString('en-NG')}
                axisFormat={chart === 'amount' ? fmtMoney : (v) => v.toLocaleString('en-NG')}
                emptyLabel="No payments in this period" />
            )}
        </div>
      </section>

      <div className={styles.grid3}>
        <Panel title="Top trucks" description="By money earned in this period" action={<TextLink onClick={() => navigate('/fleet')}>Fleet</TextLink>}>
          <Ranked data={data} loading={loading} error={earnings.error} pick="topTrucks" empty="No truck earned anything in this period." />
        </Panel>
        <Panel title="Top drivers" description="By money their trips earned in this period" action={<TextLink onClick={() => navigate('/drivers')}>Drivers</TextLink>}>
          <Ranked data={data} loading={loading} error={earnings.error} pick="topDrivers" empty="No driver’s trips earned anything in this period." />
        </Panel>
        <Panel title="Your bids" description="Every bid since you joined, by outcome. Not filtered by date." action={<TextLink onClick={() => navigate('/my-jobs')}>My Jobs</TextLink>}>
          {bids.error ? <Quiet>Couldn’t load your bids. {getApiErrorMessage(bids.error)}</Quiet>
            : bidsLoading ? <SectionLoading />
            : [bidData!.won, bidData!.lost, bidData!.expired, bidData!.withdrawn, bidData!.active].every((v) => v === 0) ? <Quiet>You haven’t placed any bids yet.</Quiet>
            : (
              <BreakdownBar items={[
                { label: 'Won', value: bidData!.won, color: VIZ[1] },
                { label: 'Lost', value: bidData!.lost, color: VIZ[3] },
                { label: 'Expired', value: bidData!.expired, color: VIZ[2] },
                { label: 'Withdrawn', value: bidData!.withdrawn, color: 'var(--tk-ink-300)' },
                { label: 'Waiting for an answer', value: bidData!.active, color: VIZ[0] },
              ]} showZero={false} />
            )}
        </Panel>
      </div>

      <div className={styles.grid2}>
        <Panel title="Fleet right now" description="Not filtered by date" action={<TextLink onClick={() => navigate('/fleet')}>Fleet</TextLink>}>
          {dashboard.error ? <Quiet>Couldn’t load your fleet. {getApiErrorMessage(dashboard.error)}</Quiet>
            : !fleet ? <SectionLoading />
            : fleet.every((item) => item.value === 0) ? <Quiet>No trucks added yet.</Quiet>
            : <BreakdownBar items={fleet.map((item) => ({ label: item.label, value: item.value, color: item.color }))} showZero={false} />}
        </Panel>
        <Panel title="Wallet right now" description="Not filtered by date" action={<TextLink onClick={() => navigate('/earnings-wallet')}>Earnings & Wallet</TextLink>}>
          {earnings.error ? <Quiet>Couldn’t load your wallet. {getApiErrorMessage(earnings.error)}</Quiet>
            : loading ? <SectionLoading />
            : (
              <dl className={styles.figures} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
                {([
                  ['Available', data!.wallet.available, 'You can withdraw this now'],
                  ['Being withdrawn', data!.wallet.pendingWithdrawals, 'Waiting for approval or on its way to your bank'],
                  ['Held in escrow', data!.lifetime.unpaidEarnings, data!.lifetime.unpaidJobs != null ? `For ${fmtCount(data!.lifetime.unpaidJobs)} awarded ${data!.lifetime.unpaidJobs === 1 ? 'job' : 'jobs'}` : null],
                  ['Earned since joining', data!.lifetime.netEarned, data!.lifetime.payments != null ? `${fmtCount(data!.lifetime.payments)} payments` : null],
                ] as const).map(([label, value, note]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd className={styles.figureValue}>{value == null ? <NotAvailable /> : <ShortMoney value={value} />}</dd>
                    {note && <dd className={styles.note}>{note}</dd>}
                  </div>
                ))}
              </dl>
            )}
        </Panel>
      </div>
    </div>
  );
}

function Ranked({ data, loading, error, pick, empty }: {
  data: EarningsAnalytics | undefined; loading: boolean; error: unknown; pick: 'topTrucks' | 'topDrivers'; empty: string;
}) {
  if (error) return <Quiet>Couldn’t load this. {getApiErrorMessage(error)}</Quiet>;
  if (loading) return <Leaderboard loading limit={5} />;
  const rows = data?.[pick];
  if (!rows) return <Quiet>Not available right now.</Quiet>;
  return (
    <Leaderboard limit={5} empty={<Quiet>{empty}</Quiet>}
      rows={rows.map((row) => ({ id: row.id, label: row.label, value: row.total, display: row.total == null ? <NotAvailable /> : <ShortMoney value={row.total} /> }))} />
  );
}

/* ---------------- Financial reports ---------------- */

function Statements() {
  const navigate = useNavigate();
  const earnings = useGetEarningsAnalyticsQuery('12m');
  const months = earnings.currentData?.months;
  const loading = !earnings.currentData && !earnings.error;
  const { status, download } = useReportDownload();
  const today = lagosToday();
  const monthRange = (key: string) => {
    const [year, month] = key.split('-').map(Number);
    const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    return { from: `${key}-01`, to: last < today ? last : today };
  };

  type StatementRow = MonthRow & { change: number | null; isNew: boolean; total?: boolean };
  const rows: StatementRow[] | null = months
    ? [...months].reverse().map((row, index, list) => {
      const prior = list[index + 1];
      return {
        ...row,
        change: prior && prior.earnings > 0 ? ((row.earnings - prior.earnings) / prior.earnings) * 100 : null,
        isNew: Boolean(prior) && prior.earnings === 0 && row.earnings > 0,
      };
    }) : null;
  if (rows?.length) {
    const earned = rows.reduce((sum, row) => sum + row.earnings, 0), spent = rows.reduce((sum, row) => sum + row.expenses, 0);
    rows.push({ month: 'total', label: 'Total', longLabel: `${rows.length}-month total`, earnings: earned, expenses: spent, net: earned - spent, change: null, isNew: false, total: true });
  }
  const strong = (row: StatementRow, value: React.ReactNode) => row.total ? <strong>{value}</strong> : value;

  return (
    <div className={styles.stack}>
      <Panel title="Earnings and expenses" description="The last 12 calendar months, Lagos time" action={<TextLink onClick={() => navigate('/earnings-wallet')}>Earnings & Wallet</TextLink>}>
        {earnings.error ? <LoadError compact what="monthly earnings" error={earnings.error} onRetry={earnings.refetch} />
          : loading ? <SectionLoading />
          : !months ? <Quiet>Monthly earnings aren’t available right now.</Quiet>
          : (
            <TrendChart type="bar" height={240} labels={months.map((m) => m.label)} tooltipLabels={months.map((m) => m.longLabel)}
              series={[{ name: 'Earnings', color: VIZ[0], points: months.map((m) => m.earnings) }, { name: 'Expenses', color: VIZ[2], points: months.map((m) => m.expenses) }]}
              format={fmtMoneyFull} axisFormat={fmtMoney} emptyLabel="No earnings or expenses in the last 12 months" />
          )}
        <p className={styles.note}>{EXPENSES_NOTE}</p>
      </Panel>

      <Panel title="Monthly statement" description="Newest month first. The current month runs to today. Download a month to get its job payments." flush>
        {earnings.error ? <LoadError compact what="the monthly statement" error={earnings.error} onRetry={earnings.refetch} />
          : loading ? <div style={{ padding: '0 20px 18px' }}><SectionLoading /></div>
          : !rows ? <Quiet>The monthly statement isn’t available right now.</Quiet>
          : (
            <DataTable rows={rows} rowKey={(row) => row.month}
              emptyLabel="No months to show yet."
              columns={[
                { key: 'month', header: 'Month', render: (row) => strong(row, row.longLabel) },
                { key: 'earnings', header: 'Earnings', align: 'right', render: (row) => strong(row, fmtMoneyFull(row.earnings)) },
                { key: 'expenses', header: 'Expenses', align: 'right', render: (row) => strong(row, fmtMoneyFull(row.expenses)) },
                { key: 'net', header: 'Net', align: 'right', render: (row) => <strong style={{ color: row.net < 0 ? 'var(--tk-danger)' : undefined }}>{fmtMoneyFull(row.net)}</strong> },
                {
                  key: 'change', header: 'Earnings vs month before', align: 'right',
                  render: (row) => row.change == null ? <span className="tk-meta">{row.isNew ? 'New' : ''}</span>
                    : <span style={{ color: row.change > 0 ? 'var(--tk-success)' : row.change < 0 ? 'var(--tk-danger)' : undefined }}>{percentChange(row.change).change}</span>,
                },
                {
                  key: 'download', header: <span className="tk-sr-only">Download</span>, align: 'center', width: 64,
                  render: (row) => {
                    if (row.total) return <span />;
                    const current = status[row.month];
                    const { from, to } = monthRange(row.month);
                    return (
                      <IconButton tone="outline" size={30}
                        icon={current?.state === 'done' ? 'check' : current?.state === 'error' ? 'rotate-cw' : 'download'}
                        disabled={current?.state === 'busy'}
                        label={current?.state === 'error' ? `Couldn’t download ${row.longLabel}. ${current.message} Try again.` : `Download job payments for ${row.longLabel} (CSV)`}
                        onClick={() => download(row.month, JOB_PAYMENTS, from, to)} />
                    );
                  },
                },
              ]} />
          )}
      </Panel>

      <ReportDownloads onOpenTransactions={() => navigate('/transactions')} />
    </div>
  );
}
