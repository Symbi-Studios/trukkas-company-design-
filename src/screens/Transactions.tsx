'use client';

import { useEffect, useState } from 'react';
import { Link } from '../router';
import {
  Badge, Button, Card, CopyableId, DataTable, DatePicker, DrawerFacts, DrawerSection, EmptyState, IconButton, Modal, NotAvailable,
  PageHeader, Pagination, SearchField, Select, SideDrawer, SkeletonRow, TableToolbar, Textarea,
} from '../ds';
import { LoadError } from '../components/LoadError';
import { useToast } from '../components/Toast';
import { jobDetailHref } from '../domain/jobLinks';
import { formatNairaAmount } from '../domain/money';
import { syncTopBarSearch, useTopBarSearch } from '../pageSearch';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import {
  useDisputeTransactionMutation, useDownloadTransactionReceiptMutation, useGetTransactionQuery, useGetTransactionTypesQuery, useGetTransactionsQuery,
  type TransactionFilters,
} from '../store/features/analytics/analyticsApi';
import { DISPUTE_REASONS, TRANSACTION_STATUSES, dateTimeLabel, type Transaction } from '../store/features/analytics/analyticsContracts';

const DIRECTIONS = [{ value: 'CREDIT', label: 'Money in' }, { value: 'DEBIT', label: 'Money out' }];

/** What reached or left the wallet: money in is net of fees, money out is the gross amount debited. */
function SignedAmount({ row }: { row: Transaction }) {
  const credit = row.direction === 'CREDIT';
  const value = credit ? row.net : row.amount;
  if (value == null || !row.direction) return <NotAvailable />;
  return <strong style={{ color: credit ? 'var(--tk-success)' : 'var(--tk-ink-900)', whiteSpace: 'nowrap' }}>{credit ? '+' : '−'}{formatNairaAmount(value)}</strong>;
}

function StatusBadge({ row }: { row: Transaction }) {
  // An escrow movement's own state ("Held in escrow", "Released") says more than COMPLETED.
  if (row.escrowLabel) return <Badge tone="info" dot>{row.escrowLabel}</Badge>;
  return row.statusLabel ? <Badge tone={row.statusTone as 'success'} dot>{row.statusLabel}</Badge> : <NotAvailable />;
}

function useDebounced<T>(value: T, delay = 300) {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setCurrent(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return current;
}

export function Transactions() {
  const showToast = useToast();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [direction, setDirection] = useState<'' | 'CREDIT' | 'DEBIT'>('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [openId, setOpenId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const debouncedSearch = useDebounced(search);

  useTopBarSearch((text) => { setSearch(text); setPage(1); });

  const filters: TransactionFilters = { page, limit, type, direction, status, dateFrom, dateTo, search: debouncedSearch };
  const { currentData: data, error, isFetching, refetch } = useGetTransactionsQuery(filters);
  const { currentData: types } = useGetTransactionTypesQuery();
  const [downloadReceipt] = useDownloadTransactionReceiptMutation();
  const filtered = Boolean(search || type || direction || status || dateFrom || dateTo);
  const loading = !data && !error;

  function clear() {
    setSearch(''); syncTopBarSearch(''); setType(''); setDirection(''); setStatus(''); setDateFrom(''); setDateTo(''); setPage(1);
  }
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPage(1); };

  async function receipt(row: Transaction) {
    setDownloading(row.id);
    try {
      await downloadReceipt({ id: row.id, reference: row.reference }).unwrap();
    } catch (failure) {
      showToast(`Couldn’t download the receipt. ${getApiErrorMessage(failure)}`, 'error');
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--tk-grid-gap)' }}>
      <PageHeader title="Transactions"
        description="Every movement in and out of your wallet. Open one to see the details, download its receipt or report a problem with it." />

      <Card pad="none">
        <TableToolbar
          search={<SearchField placeholder="Search by reference or description..." value={search}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => { setSearch(e.target.value); syncTopBarSearch(e.target.value); setPage(1); }} />}
          filters={(
            <>
              <Select aria-label="Type" value={type} placeholder="All types"
                options={[{ value: '', label: 'All types' }, ...(types ?? []).map((item) => ({ value: item.type, label: item.label }))]}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => change(setType)(e.target.value)} />
              <Select aria-label="Money in or out" value={direction} placeholder="In and out"
                options={[{ value: '', label: 'In and out' }, ...DIRECTIONS]}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => change(setDirection)(e.target.value as '' | 'CREDIT' | 'DEBIT')} />
              <Select aria-label="Status" value={status} placeholder="All statuses"
                options={[{ value: '', label: 'All statuses' }, ...TRANSACTION_STATUSES.map(({ value, label }) => ({ value, label }))]}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => change(setStatus)(e.target.value)} />
              <DatePicker aria-label="From" placeholder="From" value={dateFrom} max={dateTo || undefined}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => change(setDateFrom)(e.target.value)} />
              <DatePicker aria-label="To" placeholder="To" value={dateTo} min={dateFrom || undefined}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => change(setDateTo)(e.target.value)} />
            </>
          )}
          onClear={filtered ? clear : undefined}
        />
        {loading ? <SkeletonRow columns={6} />
          : error ? <LoadError icon="arrow-left-right" what="transactions" error={error} onRetry={refetch} />
          : data!.rows.length === 0 ? (
            filtered
              ? <EmptyState icon="search" title="No transactions match" description="Try other filters or clear them." action={<Button variant="secondary" onClick={clear}>Clear filters</Button>} />
              : <EmptyState icon="arrow-left-right" title="No transactions yet" description="Job payments and withdrawals to your bank show up here." />
          ) : (
            <div style={{ opacity: isFetching ? 0.6 : 1, transition: 'opacity var(--tk-dur-fast) var(--tk-ease)' }}>
              <DataTable rows={data!.rows} rowKey={(row) => row.id} onRowClick={(row) => setOpenId(row.id)}
                columns={[
                  { key: 'date', header: 'Date', render: (row) => <span style={{ whiteSpace: 'nowrap' }}>{dateTimeLabel(row.createdAt) ?? <NotAvailable />}</span> },
                  {
                    key: 'what', header: 'Transaction',
                    render: (row) => (
                      <span style={{ display: 'grid' }}>
                        <span>{row.label ?? row.description ?? <NotAvailable />}</span>
                        <span className="tk-meta">{row.reference ?? ''}</span>
                      </span>
                    ),
                  },
                  {
                    key: 'job', header: 'Job',
                    render: (row) => row.jobId
                      ? <Link to={jobDetailHref(row.jobId)} onClick={(e: React.MouseEvent) => e.stopPropagation()}>{row.jobNumber ?? row.jobId}</Link>
                      : <span className="tk-meta">Not linked to a job</span>,
                  },
                  { key: 'status', header: 'Status', render: (row) => <StatusBadge row={row} /> },
                  { key: 'amount', header: 'Amount', align: 'right', render: (row) => <SignedAmount row={row} /> },
                  {
                    key: 'receipt', header: 'Receipt', align: 'center', width: 80,
                    render: (row) => <IconButton icon="receipt" tone="outline" size={30} label={`Download receipt for ${row.reference ?? 'this transaction'}`}
                      disabled={downloading !== null} onClick={(e: React.MouseEvent) => { e.stopPropagation(); void receipt(row); }} />,
                  },
                ]} />
              <Pagination page={page} pageCount={Math.max(1, data!.pageCount)} pageSize={limit} total={data!.total}
                onPage={setPage} onPageSize={(size) => { setLimit(size); setPage(1); }} />
            </div>
          )}
      </Card>

      {openId && <TransactionDrawer id={openId} preview={data?.rows.find((row) => row.id === openId)} onClose={() => setOpenId(null)}
        onReceipt={receipt} downloading={downloading === openId} />}
    </div>
  );
}

function TransactionDrawer({ id, preview, onClose, onReceipt, downloading }: {
  id: string; preview?: Transaction; onClose: () => void; onReceipt: (row: Transaction) => void; downloading: boolean;
}) {
  const { currentData: detail, error, refetch } = useGetTransactionQuery(id);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const row = detail ?? preview;
  const loadingDetail = !detail && !error;
  const withdrawal = row?.type === 'WITHDRAWAL';

  return (
    <SideDrawer label="Transaction details" onClose={onClose}
      eyebrow={row?.label ?? 'Transaction'}
      title={row ? <SignedAmount row={row} /> : 'Transaction'}
      meta={row ? <StatusBadge row={row} /> : undefined}
      footer={row && (
        <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          {detail?.dispute?.open
            ? <Badge tone="warning" dot>Problem reported{detail.dispute.reference ? ` · ${detail.dispute.reference}` : ''}</Badge>
            : <Button variant="ghost" icon="flag" disabled={!detail} onClick={() => setDisputeOpen(true)}>Report a problem</Button>}
          <Button icon="download" disabled={downloading} onClick={() => onReceipt(row)}>{downloading ? 'Downloading…' : 'Download receipt'}</Button>
        </div>
      )}>
      {error && <LoadError compact what="the full details" error={error} onRetry={refetch} />}
      {row && (
        <>
          <DrawerSection title="Details">
            <DrawerFacts items={[
              { label: 'Reference', value: row.reference ? <CopyableId id={row.reference} size="sm" /> : null },
              { label: 'Date', value: dateTimeLabel(row.createdAt) },
              { label: 'Type', value: row.label },
              { label: 'Job', value: row.jobId ? <Link to={jobDetailHref(row.jobId)}>{row.jobNumber ?? row.jobId}</Link> : 'Not linked to a job' },
              { label: 'Description', value: row.description, wide: true },
              ...(row.failureReason ? [{ label: 'Why it failed', value: row.failureReason, wide: true }] : []),
            ]} />
          </DrawerSection>
          <DrawerSection title="Money">
            <DrawerFacts items={[
              { label: withdrawal ? 'Amount withdrawn' : 'Amount', value: row.amount == null ? null : formatNairaAmount(row.amount) },
              { label: 'Fee', value: row.fee == null ? null : formatNairaAmount(row.fee), sub: row.receipt?.feePercent != null ? `${row.receipt.feePercent}%` : undefined },
              { label: withdrawal ? 'To your bank' : 'Net', value: row.net == null ? null : formatNairaAmount(row.net) },
              { label: 'Wallet balance after', value: loadingDetail ? 'Loading…' : row.balanceAfter == null ? null : formatNairaAmount(row.balanceAfter) },
              ...(withdrawal ? [
                { label: 'Paid to', value: row.paidTo },
                { label: 'Paid on', value: dateTimeLabel(row.receipt?.paidAt ?? null) ?? (row.status === 'FAILED' || row.status === 'REVERSED' ? 'Not paid' : row.status === 'COMPLETED' ? null : 'Not paid yet') },
              ] : row.paidFrom ? [{ label: 'Paid from', value: row.paidFrom }] : []),
            ]} />
          </DrawerSection>
        </>
      )}
      {disputeOpen && detail && <DisputeModal transaction={detail} onClose={() => setDisputeOpen(false)} />}
    </SideDrawer>
  );
}

function DisputeModal({ transaction, onClose }: { transaction: Transaction; onClose: () => void }) {
  const showToast = useToast();
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [dispute, { isLoading }] = useDisputeTransactionMutation();
  const ready = reason && message.trim().length >= 10;

  async function submit() {
    try {
      const result = await dispute({ id: transaction.id, reason, message: message.trim() }).unwrap();
      showToast(result.reference ? `Problem reported. Support ticket ${result.reference} is open.` : 'Problem reported. Support will get back to you.');
      onClose();
    } catch (failure) {
      showToast(`Couldn’t report the problem. ${getApiErrorMessage(failure)}`, 'error');
    }
  }

  return (
    <Modal open onClose={onClose} title="Report a problem"
      description={`About ${transaction.reference ?? 'this transaction'}. This opens a support ticket; you’ll see replies in Support.`}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!ready || isLoading} onClick={submit}>{isLoading ? 'Sending…' : 'Send to support'}</Button>
        </>
      )}>
      <div style={{ display: 'grid', gap: 14 }}>
        <Select label="What went wrong?" value={reason} placeholder="Choose one" options={DISPUTE_REASONS}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setReason(e.target.value)} />
        <Textarea label="Tell us more" rows={4} maxLength={5000} value={message}
          placeholder="For example: I withdrew ₦50,000 on Monday but it hasn’t reached my bank."
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setMessage(e.target.value)} />
      </div>
    </Modal>
  );
}
