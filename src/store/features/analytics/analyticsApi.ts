import type { BaseQueryApi } from '@reduxjs/toolkit/query';
import { baseApi, unwrapApiResponseData } from '../../api/baseApi';
import {
  bidSummaryView, earningsAnalyticsView, text, transactionPageView, transactionTypesView, transactionView,
  type BidSummary, type EarningsAnalytics, type Period, type Transaction, type TransactionPage, type TransactionType,
} from './analyticsContracts';

type Result<T> = { data: T } | { error: { status: 'CUSTOM_ERROR'; error: string } | unknown };
type RunQuery = (args: unknown) => Promise<{ data?: unknown; error?: unknown }>;
type AuthState = { auth: { account?: { id?: string; actualUserId?: string; apiRole?: string; truckerType?: string } | null; activeCompanyId?: string | null } };

const unavailable = (error: string) => ({ error: { status: 'CUSTOM_ERROR' as const, error } });
const identity = (state: AuthState) => JSON.stringify([state.auth.account?.id, state.auth.account?.actualUserId, state.auth.activeCompanyId]);

/** Runs one company-scoped request and drops the answer if the signed-in company changed meanwhile. */
async function companyCall<T>(api: BaseQueryApi, baseQuery: RunQuery, request: unknown, map: (data: unknown) => T | null, what: string): Promise<Result<T>> {
  const state = api.getState() as AuthState;
  const account = state.auth.account;
  if (!account?.id || account.apiRole !== 'TRUCKER' || account.truckerType !== 'COMPANY') return unavailable('Sign in with your trucking-company account to see this.');
  const company = identity(state);
  const result = await baseQuery(request);
  if (identity(api.getState() as AuthState) !== company) return unavailable('Your company session changed. Please reload.');
  if (result.error) return { error: result.error };
  const data = map(result.data);
  return data === null ? unavailable(`The API did not return valid ${what}.`) : { data };
}

/** Reads a file response (CSV or PDF) without passing its contents through the transport logger. */
const fileResponse = async (response: Response) => {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) return response.json();
  return { blob: await response.blob(), contentType, disposition: response.headers.get('content-disposition') ?? '' };
};

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const filenameFrom = (disposition: string, fallback: string) => /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1] ?? fallback;

export type ExportKind = 'earnings' | 'payouts' | 'trips' | 'jobs';
export interface TransactionFilters {
  page: number;
  limit: number;
  type?: string;
  direction?: 'CREDIT' | 'DEBIT' | '';
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
}

export const analyticsApi = baseApi.enhanceEndpoints({ addTagTypes: ['CompanyAnalytics', 'CompanyWalletTransactions', 'CompanyWalletTransaction'] }).injectEndpoints({
  overrideExisting: process.env.NODE_ENV === 'development',
  endpoints: (builder) => ({
    getEarningsAnalytics: builder.query<EarningsAnalytics, Period>({
      queryFn: (period, api, _options, baseQuery) => companyCall(api, baseQuery as RunQuery,
        { url: '/company/earnings', params: { period } },
        (data) => earningsAnalyticsView(unwrapApiResponseData(data)), 'earnings') as never,
      providesTags: ['CompanyAnalytics'],
    }),
    // The summary always covers every bid the company ever placed; from/to only filter the rows.
    getBidSummary: builder.query<BidSummary, void>({
      queryFn: (_arg, api, _options, baseQuery) => companyCall(api, baseQuery as RunQuery,
        { url: '/company/bids', params: { page: 1, limit: 1 } },
        (data) => bidSummaryView(unwrapApiResponseData(data)), 'bid figures') as never,
      providesTags: ['CompanyAnalytics'],
    }),
    getTransactionTypes: builder.query<TransactionType[], void>({
      queryFn: (_arg, api, _options, baseQuery) => companyCall(api, baseQuery as RunQuery, '/wallets/transaction-types',
        (data) => transactionTypesView(unwrapApiResponseData(data)), 'transaction types') as never,
      keepUnusedDataFor: 3600,
    }),
    getTransactions: builder.query<TransactionPage, TransactionFilters>({
      queryFn: (filters, api, _options, baseQuery) => {
        const params: Record<string, string | number> = { page: filters.page, limit: filters.limit };
        for (const key of ['type', 'direction', 'status', 'dateFrom', 'dateTo'] as const) if (filters[key]) params[key] = filters[key] as string;
        if (text(filters.search)) params.search = (filters.search as string).trim();
        return companyCall(api, baseQuery as RunQuery, { url: '/wallets/transactions', params },
          (data) => transactionPageView(unwrapApiResponseData(data), filters.page), 'transactions') as never;
      },
      providesTags: ['CompanyWalletTransactions'],
    }),
    getTransaction: builder.query<Transaction, string>({
      queryFn: (id, api, _options, baseQuery) => companyCall(api, baseQuery as RunQuery, `/wallets/transactions/${encodeURIComponent(id)}`,
        (data) => {
          const source = (unwrapApiResponseData(data) as { transaction?: Record<string, unknown> } | null)?.transaction;
          const view = source ? transactionView(source) : null;
          return view?.id === id ? view : null;
        }, 'transaction details') as never,
      providesTags: (_result, _error, id) => [{ type: 'CompanyWalletTransaction', id }],
    }),
    downloadTransactionReceipt: builder.mutation<true, { id: string; reference: string | null }>({
      queryFn: ({ id, reference }, api, _options, baseQuery) => companyCall(api, baseQuery as RunQuery,
        { url: `/wallets/transactions/${encodeURIComponent(id)}/receipt`, responseHandler: fileResponse },
        (data) => {
          const file = data as { blob?: Blob; contentType?: string; disposition?: string };
          if (!(file?.blob instanceof Blob) || !file.contentType?.toLowerCase().includes('application/pdf')) return null;
          saveFile(file.blob, filenameFrom(file.disposition ?? '', `trukkas-receipt-${reference ?? id}.pdf`));
          return true as const;
        }, 'receipt') as never,
    }),
    disputeTransaction: builder.mutation<{ reference: string | null }, { id: string; reason: string; message: string }>({
      queryFn: ({ id, reason, message }, api, _options, baseQuery) => companyCall(api, baseQuery as RunQuery,
        { url: `/wallets/transactions/${encodeURIComponent(id)}/dispute`, method: 'POST', body: { reason, message } },
        (data) => {
          const thread = (unwrapApiResponseData(data) as { thread?: { id?: unknown; reference?: unknown } } | null)?.thread;
          return text(thread?.id) ? { reference: text(thread?.reference) } : null;
        }, 'dispute ticket') as never,
      invalidatesTags: (_result, _error, { id }) => [{ type: 'CompanyWalletTransaction', id }],
    }),
    exportCompanyCsv: builder.mutation<true, { kind: ExportKind; from?: string; to?: string; paymentKind?: 'JOB_PAYMENT' | 'WITHDRAWAL'; filename: string }>({
      queryFn: ({ kind, from, to, paymentKind, filename }, api, _options, baseQuery) => companyCall(api, baseQuery as RunQuery,
        { url: `/company/export/${kind}`, params: { ...(from ? { from } : {}), ...(to ? { to } : {}), ...(paymentKind ? { kind: paymentKind } : {}) }, responseHandler: fileResponse },
        (data) => {
          const file = data as { blob?: Blob; contentType?: string; disposition?: string };
          if (!(file?.blob instanceof Blob) || !file.contentType?.toLowerCase().includes('text/csv')) return null;
          // The screen names the file by its range; the server's name only carries today's date.
          saveFile(file.blob, filename);
          return true as const;
        }, 'CSV file') as never,
    }),
  }),
});

export const {
  useGetEarningsAnalyticsQuery, useGetBidSummaryQuery, useGetTransactionTypesQuery, useGetTransactionsQuery, useGetTransactionQuery,
  useDownloadTransactionReceiptMutation, useDisputeTransactionMutation, useExportCompanyCsvMutation,
} = analyticsApi;
