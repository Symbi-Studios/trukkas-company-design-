// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
'use client';

import { useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from '../router';
import { Badge, Button, Card, DataTable, EmptyState, IconButton, PageHeader, Skeleton, SkeletonRow, StatCard, NotAvailable, orNA } from '../ds';
import { jobTitle } from '../domain/jobs';
import { jobDetailHref } from '../domain/jobLinks';
import { ReceiptModal } from '../components/Receipt';
import { PayoutReceiptModal } from '../components/PayoutReceiptModal';
import { EarningsExpensesChart } from '../components/EarningsExpensesChart';
import { useGetCompanyWalletQuery, useGetWalletEarningsQuery, useGetWalletJobsQuery, useGetWalletTransactionsQuery } from '../store/features/wallet/walletApi';
import { EMPTY_WALLET, EMPTY_WALLET_EARNINGS, walletJobReceipt } from '../store/features/wallet/walletContracts';
import { useGetOnboardingBankQuery } from '../store/features/auth/onboardingApi';
import { WalletWithdrawModal, useWalletWithdrawalAttempt } from '../components/WalletWithdrawModal';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { useToast } from '../components/Toast';
import { useTopBarSearch } from '../pageSearch';
import { formatNaira } from '../mock/format';
import { LoadError } from '../components/LoadError';
import { fraction, when } from '../domain/text';

const money = (value) => typeof value === 'number' && Number.isFinite(value) ? formatNaira(value) : '—';

export function EarningsWallet() {
  const { currentData: wallet = EMPTY_WALLET, error: walletError, isLoading: walletLoading } = useGetCompanyWalletQuery(undefined, { refetchOnMountOrArgChange: true });
  const { currentData: earnings = EMPTY_WALLET_EARNINGS, error: earningsError, isLoading: earningsLoading } = useGetWalletEarningsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { currentData: transactions, error: transactionsError, isLoading: transactionsLoading } = useGetWalletTransactionsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { currentData: jobData, error: jobsError, isLoading: jobsLoading } = useGetWalletJobsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { currentData: bank, error: bankError, isLoading: bankLoading } = useGetOnboardingBankQuery(undefined, { refetchOnMountOrArgChange: true });
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [payoutReceiptId, setPayoutReceiptId] = useState(null);
  const navigate = useNavigate();
  const company = useSelector((state) => state.auth.account);
  const withdrawalAttempt = useWalletWithdrawalAttempt(company?.id, company?.actualUserId);
  const showToast = useToast();
  const [query, setQuery] = useState('');
  useTopBarSearch(setQuery);
  const q = query.trim().toLowerCase();
  const matches = (...values) => !q || values.some((v) => String(v || '').toLowerCase().includes(q));
  const visibleJobRows = (jobData?.rows ?? []).filter(({ job }) => matches(job.id, job.number, jobTitle(job), job.poster.name));
  const visibleTransactions = (transactions ?? []).filter((t) => matches(t.id, t.reference, t.desc, t.date, t.type, t.status, t.jobNumber));
  const metric = (loading, value) => loading ? <Skeleton width={100} height={28} /> : money(value);

  return (
    <div style={{ display: 'grid', gap: 'var(--tk-grid-gap)' }}>
      <PageHeader title="Earnings & Wallet" description="Job payments are held in escrow and released to your wallet per truck: 20% when the trip starts, 50% after pickup and 30% when the container is returned." actions={<Button icon="banknote" onClick={() => setWithdrawOpen(true)}>Withdraw to Bank</Button>} />
      <section className="tk-money-stats">
        <StatCard icon="wallet" tint="green" label="Wallet Balance" value={metric(walletLoading, walletError ? null : wallet.available)} caption="Available balance" />
        <StatCard icon="lock-keyhole" tint="purple" label="Held in Escrow" value={metric(earningsLoading, earningsError ? null : earnings.heldInEscrow)} caption={`${earningsError || earnings.heldJobs == null ? '' : `${earnings.heldJobs} active job(s) · `}Released as trips progress`} />
        <StatCard icon="hourglass" tint="amber" label="Pending Withdrawal" value={metric(earningsLoading, earningsError ? null : earnings.pendingPayout)} caption="Being sent to your bank" />
        <StatCard icon="banknote" tint="blue" label="Earnings This Month" value={metric(earningsLoading, earningsError ? null : earnings.earningsThisMonth)} delta={earningsError || earnings.change === null ? undefined : `${Math.abs(earnings.change)}%`} direction={earnings.change !== null && earnings.change < 0 ? 'down' : 'up'} caption={earningsError || earnings.earningsLastMonth === null ? undefined : `vs ${formatNaira(earnings.earningsLastMonth)} last month`} />
      </section>
      <Card>
        <h3 className="tk-title" style={{ margin: '0 0 12px' }}>Earnings vs Expenses</h3>
        {earningsLoading ? <SkeletonRow variant="chart" /> : earningsError ? <LoadError icon="wallet" what="earnings" error={earningsError} /> : earnings.monthlyTrend === null ? <NotAvailable /> : <EarningsExpensesChart trend={earnings.monthlyTrend} />}
      </Card>
      <Card style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="tk-meta">Payout bank account</span>
        <strong>{bankLoading ? <Skeleton width={200} height={20} /> : bankError ? getApiErrorMessage(bankError) : bank ? `${bank.bankName} •••• ${bank.last4} (${bank.accountName})` : bank === null ? 'Not set — add one in Company Settings' : <NotAvailable />}</strong>
      </Card>
      <Card pad="none">
        <h3 className="tk-title" style={{ margin: 0, padding: '16px 16px 0' }}>Earnings by Job</h3>
        {jobsLoading ? <SkeletonRow columns={6} /> : jobsError ? <LoadError icon="briefcase" what="jobs" error={jobsError} /> : <DataTable
          rows={visibleJobRows}
          rowKey={(r) => r.job.id}
          onRowClick={(r) => navigate(jobDetailHref(r.job.id))}
          columns={[
            { key: 'job', header: 'Job', render: ({ job }) => <span style={{ display: 'grid' }}><strong style={{ color: 'var(--tk-ink-900)' }}>{jobTitle(job)}</strong><span className="tk-meta">{job.number} · {job.poster.name}</span></span> },
            { key: 'trips', header: 'Trips Delivered', render: (row) => fraction(row.delivered, row.required) },
            { key: 'gross', header: 'Gross', align: 'right', render: ({ earnings }) => money(earnings?.totals.gross) },
            { key: 'net', header: 'Released / Held', align: 'right', render: ({ earnings }) => (
              <span style={{ display: 'grid', justifyItems: 'end' }}>
                <strong>{money(earnings?.released)}</strong>
                <small className="tk-meta">{earnings?.released == null || earnings?.totals.gross == null ? '—' : `${money(Math.max(0, earnings.totals.gross - earnings.released))} held`}</small>
              </span>
            ) },
            { key: 'status', header: 'Payout', render: ({ earnings }) => (earnings?.status ? <Badge tone={earnings.status === 'PAID' ? 'success' : 'neutral'}>{earnings.status}</Badge> : <NotAvailable />) },
            { key: 'receipt', header: 'Receipt', align: 'center', width: 80, render: (r) => <IconButton icon="receipt" tone="outline" size={30} disabled={!r.earnings?.complete} label={`Earnings receipt for ${r.job.id}`} onClick={(e) => { e.stopPropagation(); setReceipt(walletJobReceipt(r, company)); }} /> },
          ]}
        />}
        {!jobsLoading && !jobsError && q && visibleJobRows.length === 0 && <p className="tk-meta" style={{ margin: 0, padding: 16 }}>No jobs match your search.</p>}
      </Card>
      <Card pad="none">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 16px 0' }}>
          <h3 className="tk-title" style={{ margin: 0 }}>Transaction History</h3>
          <Button variant="ghost" size="sm" iconRight="arrow-right" onClick={() => navigate('/transactions')}>View all</Button>
        </div>
        {transactionsLoading ? <SkeletonRow columns={7} /> : transactionsError ? <LoadError icon="wallet" what="transactions" error={transactionsError} /> : <DataTable
          rows={visibleTransactions}
          rowKey={(t) => t.id}
          columns={[
            { key: 'date', header: 'Date', render: (t) => t.date },
            { key: 'desc', header: 'Description', render: (t) => t.desc },
            { key: 'type', header: 'Type', render: (t) => <Badge tone={t.type === 'Credit' ? 'success' : 'neutral'}>{t.type}</Badge> },
            { key: 'amount', header: 'Amount', align: 'right', render: (t) => <strong style={{ color: t.amount !== null && t.amount >= 0 ? 'var(--tk-success)' : 'var(--tk-ink-900)' }}>{money(t.amount)}</strong> },
            { key: 'balance', header: 'Balance After', align: 'right', render: (t) => money(t.balanceAfter) },
            { key: 'status', header: 'Status', render: (t) => <Badge tone={t.status === 'Completed' ? 'success' : 'info'}>{t.status}</Badge> },
            { key: 'receipt', header: 'Receipt', align: 'center', width: 80, render: (t) => t.receiptId ? <IconButton icon="receipt" tone="outline" size={30} label={`Receipt for ${t.receiptId}`} onClick={() => setPayoutReceiptId(t.receiptId)} /> : <NotAvailable /> },
          ]}
        />}
        {!transactionsLoading && !transactionsError && q && visibleTransactions.length === 0 && <p className="tk-meta" style={{ margin: 0, padding: 16 }}>No transactions match your search.</p>}
      </Card>
      <ReceiptModal receipt={receipt} open={!!receipt} onClose={() => setReceipt(null)} />
      {payoutReceiptId && <PayoutReceiptModal key={payoutReceiptId} id={payoutReceiptId} onClose={() => setPayoutReceiptId(null)} />}
      {withdrawOpen && <WalletWithdrawModal onClose={() => setWithdrawOpen(false)} onDone={(result) => { setWithdrawOpen(false); showToast(`${result.reference}: withdrawal request submitted. Awaiting approval.`); }} available={walletError ? null : wallet.available} bank={bankError ? undefined : bank} attempt={withdrawalAttempt} companyId={company?.id} />}
    </div>
  );
}
