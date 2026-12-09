// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
import { baseApi, unwrapApiResponseData } from '../../api/baseApi';
import { validMoneyAmount } from '../../../domain/money';
import { bidTruckLimits, count, earningsView, jobReviewView, jobView, lifetimeEarningsView, paperworkView, rows, text } from './jobContracts';
import type { BiddingView } from './jobContracts';

interface SubmitCountedBid {
  jobId: string;
  truckCount: number;
  priceMode: 'COUNTER' | 'ACCEPT_LISTED';
  pricePerTruck?: number;
  bidding: BiddingView;
  idempotencyKey?: string;
}

const unavailable = (error) => ({ error: { status: 'CUSTOM_ERROR', error } });
const changedTags = ['CompanyJobs', 'CompanyDashboard', 'CompanyTrips', 'CompanyTrip'];
const signedIn = (api) => {
  const { account, activeCompanyId } = api.getState().auth;
  return account?.apiRole === 'TRUCKER' && account.truckerType === 'COMPANY' && account.id === activeCompanyId
    ? null : unavailable('Sign in with your trucking-company account to manage jobs.');
};

function companyQuery(api, baseQuery) {
  const identity = () => {
    const { account, activeCompanyId } = api.getState().auth;
    return JSON.stringify([account?.id, account?.actualUserId, activeCompanyId]);
  };
  const company = identity();
  return async (args) => {
    if (api.signal.aborted) return unavailable('The job request was cancelled.');
    if (identity() !== company) return unavailable('Your company session changed. Reload Jobs before continuing.');
    const result = await baseQuery(args);
    return identity() === company ? result : unavailable('Your company session changed. Reload Jobs before continuing.');
  };
}

// Read every documented page for the existing local filters and pagination.
async function collection(baseQuery, api, url, key, params = {}) {
  const resultRows = [];
  let total = null, pages = 1;
  for (let page = 1; page <= pages; page += 1) {
    if (api.signal.aborted) return unavailable('The job request was cancelled.');
    const result = await baseQuery({ url, params: { ...params, page, limit: 100 } });
    if (result.error) return result;
    const data = unwrapApiResponseData(result.data), items = rows(data?.[key]), pagination = data?.pagination;
    if (!items || pagination?.page !== page || count(pagination?.total) === null || count(pagination?.totalPages) === null) return unavailable('The API did not return a valid job collection and pagination.');
    if (page === 1) { total = pagination.total; pages = pagination.totalPages; }
    if ((total > 0 && pages === 0) || pagination.total !== total || pagination.totalPages !== pages || (page < pages && !items.length)) return unavailable('The jobs changed while loading. Please reload.');
    resultRows.push(...items);
    if (resultRows.length > total) return unavailable('The API returned invalid job pagination.');
  }
  if (resultRows.length !== total || resultRows.some((item) => !text(item.id)) || new Set(resultRows.map((item) => item.id)).size !== total) return unavailable('The API did not return the complete job collection.');
  return { data: resultRows };
}

export const jobsApi = baseApi.enhanceEndpoints({ addTagTypes: ['CompanyJobs', 'CompanyJob', 'CompanyDashboard', 'CompanyTrips', 'CompanyTrip', 'CompanyDrivers', 'CompanyFleet'] }).injectEndpoints({
  endpoints: (builder) => ({
    getAvailableJobs: builder.query({
      async queryFn(_arg, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        const listed = await collection(baseQuery, api, '/jobs/available', 'jobs');
        if (listed.error) return listed;
        // Export jobs are out of scope for the company dashboard in v1 (decided 24 Nov 2026).
        const available = { data: listed.data.filter((job) => job.movementType !== 'EXPORT') };
        const bids = await collection(baseQuery, api, '/company/bids', 'bids', { tab: 'active' });
        if (bids.error) return bids;
        if (bids.data.some((bid) => !text(bid.job?.id))) return unavailable('The API did not identify the job attached to a bid.');
        const byJob = new Map(bids.data.map((bid) => [bid.job?.id, bid]));
        const jobs = new Map(available.data.map((job) => [job.id, jobView(job, 'market', byJob.get(job.id))]));
        // Keep real open bids visible even if a fleet change means that job no
        // longer appears in the capability-matched marketplace collection.
        const extras = bids.data.filter((bid) => !jobs.has(bid.job.id));
        for (let offset = 0; offset < extras.length; offset += 4) {
          if (api.signal.aborted) return unavailable('The job request was cancelled.');
          const batch = extras.slice(offset, offset + 4);
          const details = await Promise.all(batch.map((bid) => baseQuery(`/jobs/${encodeURIComponent(bid.job.id)}`)));
          for (let index = 0; index < details.length; index += 1) {
            const result = details[index];
            if (result.error) return result;
            const bid = batch[index], job = jobView(unwrapApiResponseData(result.data), 'detail', bid);
            if (job?.id !== bid.job.id) return unavailable('The API did not return the requested bid’s job.');
            jobs.set(job.id, job);
          }
        }
        return { data: [...jobs.values()] };
      },
      providesTags: ['CompanyJobs'],
    }),
    getMyJobs: builder.query({
      async queryFn(_arg, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        const assigned = await collection(baseQuery, api, '/company/jobs', 'jobs');
        if (assigned.error) return assigned;
        const bids = await collection(baseQuery, api, '/company/bids', 'bids', { tab: 'active' });
        if (bids.error) return bids;
        const byId = new Map(assigned.data.map((job) => [job.id, null]));
        for (const bid of bids.data) {
          const job = jobView(bid.job, 'bid', bid);
          if (!job) return unavailable('The API did not identify the job attached to a bid.');
          if (!byId.has(job.id)) byId.set(job.id, job);
        }
        // Enrich company rows and open offers with the full job terms, so the
        // existing local filters and company inspector use the same contract.
        const ids = [...byId.keys()];
        const byJob = new Map(bids.data.map((bid) => [bid.job.id, bid]));
        for (let offset = 0; offset < ids.length; offset += 4) {
          if (api.signal.aborted) return unavailable('The job request was cancelled.');
          const batch = ids.slice(offset, offset + 4);
          const results = await Promise.all(batch.map((id) => baseQuery(`/jobs/${encodeURIComponent(id)}`)));
          for (let index = 0; index < results.length; index += 1) {
            const result = results[index];
            if (result.error) return result;
            const id = batch[index];
            const job = jobView(unwrapApiResponseData(result.data), 'detail', byJob.get(id));
            if (job?.id !== id) return unavailable('The API did not return the requested job.');
            byId.set(id, job);
          }
        }
        return { data: [...byId.values()] };
      },
      providesTags: ['CompanyJobs'],
    }),
    getJobsAwaitingDrivers: builder.query({
      // Won jobs waiting for the company to give every truck a driver, soonest deadline first.
      // One light call (no per-job detail) so the app-wide prompt can poll it.
      async queryFn(_arg, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        const result = await collection(baseQuery, api, '/company/jobs', 'jobs', { group: 'AWAITING_ASSIGNMENT' });
        if (result.error) return result;
        const deadline = (value) => {
          const at = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
          return Number.isFinite(at) ? at : null;
        };
        return { data: result.data
          .filter((job) => job.status === 'AWAITING_ASSIGNMENT')
          .map((job) => ({ id: job.id, number: text(job.jobNumber) ?? '—', deadline: deadline(job.assignmentDeadline) }))
          .sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity)) };
      },
      providesTags: ['CompanyJobs'],
    }),
    getMyJobLifetimeEarnings: builder.query({
      async queryFn(_arg, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        const result = await baseQuery({ url: '/company/earnings', params: { period: '30d' } });
        if (result.error) return result;
        return { data: lifetimeEarningsView(unwrapApiResponseData(result.data)) };
      },
      providesTags: ['CompanyJobs', 'CompanyDashboard', 'CompanyTrips'],
    }),
    getJobReview: builder.query({
      async queryFn(id, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (!text(id)) return unavailable('This job has no API ID.');
        const result = await collection(baseQuery, api, '/company/reviews', 'reviews', { jobId: id, sort: 'newest' });
        if (result.error) return result;
        if (result.data.some((review) => review.jobId !== id || !['COMPANY', 'DRIVER'].includes(review.reviewed?.type))) return unavailable('The API did not identify whether a job review rates the company or a driver.');
        const companyReviews = result.data.filter((review) => review.reviewed.type === 'COMPANY');
        if (companyReviews.length > 1) return unavailable('The API returned multiple company reviews for this job.');
        const review = companyReviews.length ? jobReviewView(companyReviews[0]) : null;
        if (companyReviews.length && !review) return unavailable('The API did not return a valid job rating.');
        return { data: { review } };
      },
      providesTags: ['CompanyJobs', 'CompanyDashboard'],
    }),
    getJobDetail: builder.query({
      async queryFn(id, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (!text(id)) return unavailable('This job has no API ID.');
        const result = await baseQuery(`/jobs/${encodeURIComponent(id)}`);
        if (result.error) return result;
        const job = jobView(unwrapApiResponseData(result.data));
        return job?.id === id ? { data: job } : unavailable('The API did not return the requested job.');
      },
      providesTags: (_data, _error, id) => ['CompanyJobs', { type: 'CompanyJob', id }],
    }),
    getJobEarnings: builder.query({
      async queryFn(job, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (!text(job?.id)) return unavailable('This job has no API ID.');
        const result = await baseQuery(`/company/trips/${encodeURIComponent(job.id)}`);
        if (result.error) return result;
        const trip = unwrapApiResponseData(result.data)?.trip;
        if (trip?.id !== job.id) return unavailable('The API did not identify this job’s trip.');
        return { data: earningsView(trip, job) };
      },
      providesTags: ['CompanyJobs'],
    }),
    getJobPaperwork: builder.query({
      async queryFn(id, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (!text(id)) return unavailable('This job has no API ID.');
        const result = await baseQuery(`/company/trips/${encodeURIComponent(id)}`);
        if (result.error) return result;
        const trip = unwrapApiResponseData(result.data)?.trip;
        if (trip?.id !== id || trip.jobId !== id) return unavailable('The API did not identify this job’s trip.');
        return { data: paperworkView(trip) };
      },
      providesTags: (_data, _error, id) => ['CompanyJobs', { type: 'CompanyTrip', id }],
    }),
    getJobDispatchOptions: builder.query({
      async queryFn(_arg, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        const result = await collection(baseQuery, api, '/company/drivers', 'drivers', { status: 'ACTIVE', availability: 'AVAILABLE' });
        if (result.error) return result;
        return { data: result.data.filter((driver) => driver.status === 'ACTIVE' && driver.availability === 'AVAILABLE' && text(driver.truck?.id)).map((driver) => ({
          id: driver.id, name: text(driver.name) ?? '—', licenseClass: text(driver.license?.class) ?? '—',
          truckId: driver.truck.id, plate: text(driver.truck.plateNumber) ?? '—',
          makeModel: [text(driver.truck.make), text(driver.truck.model)].filter(Boolean).join(' ') || '—', location: text(driver.truck.locationLabel) ?? '—',
        })) };
      },
      providesTags: ['CompanyJobs', 'CompanyDrivers', 'CompanyFleet', 'CompanyTrips'],
    }),
    submitMultiTruckBid: builder.mutation({
      async queryFn({ jobId, truckCount, priceMode, pricePerTruck, bidding, idempotencyKey }: SubmitCountedBid, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        const limits = bidTruckLimits(bidding);
        if (!text(jobId) || !limits || bidding.canBid !== true) return unavailable('Bidding is unavailable. Reload the job and try again.');
        if (!Number.isSafeInteger(truckCount) || truckCount < limits.min || truckCount > limits.cap) return unavailable('Check the number of trucks and try again.');
        if (!['ACCEPT_LISTED', 'COUNTER'].includes(priceMode)) return unavailable('Choose a price for this bid.');
        if (priceMode === 'ACCEPT_LISTED' && (!text(bidding.priceVersion) || bidding.listedPricePerTruck == null)) return unavailable('The forwarder’s offer is unavailable. Reload the job.');
        if (priceMode === 'COUNTER' && (!validMoneyAmount(pricePerTruck) || Number(pricePerTruck) < 1 || !Number.isSafeInteger(Math.round(Number(pricePerTruck) * 100)) || (bidding.minPerTruck != null && Number(pricePerTruck) < bidding.minPerTruck) || (bidding.maxPerTruck != null && Number(pricePerTruck) > bidding.maxPerTruck))) return unavailable('Enter a valid price per truck within the allowed range.');
        const price = priceMode === 'COUNTER' ? Number(pricePerTruck) : bidding.listedPricePerTruck;
        // A bid can cover fewer trucks than the job lists, so the total is always trucks × price per truck.
        const expectedTotal = Math.round(price * 100) * truckCount;
        if (!Number.isSafeInteger(expectedTotal)) return unavailable('Enter a valid total bid.');
        const body = priceMode === 'COUNTER' ? { truckCount, priceMode, pricePerTruck: price } : { truckCount, priceMode, priceVersion: bidding.priceVersion };
        const headers = typeof idempotencyKey === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(idempotencyKey) ? { 'x-idempotency-key': idempotencyKey } : undefined;
        const result = await baseQuery({ url: `/jobs/${encodeURIComponent(jobId)}/bids`, method: 'POST', body, ...(headers ? { headers } : {}) });
        if (result.error) return result;
        const saved = unwrapApiResponseData(result.data);
        return saved?.jobId === jobId && text(saved.bidId) && saved.status === 'PENDING' && saved.truckCount === truckCount && saved.priceMode === priceMode && saved.currency === 'NGN' && typeof saved.pricePerTruck === 'number' && Math.round(saved.pricePerTruck * 100) === Math.round(price * 100) && typeof saved.totalAmount === 'number' && Math.round(saved.totalAmount * 100) === expectedTotal
          ? { data: { id: saved.bidId } } : unavailable('The API did not confirm the bid. Reload the job before trying again.');
      },
      invalidatesTags: changedTags,
    }),
    withdrawJobBid: builder.mutation({
      async queryFn({ jobId, bidId }, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (!text(jobId) || !text(bidId)) return unavailable('The API has not identified this bid.');
        const result = await baseQuery({ url: `/company/bids/${encodeURIComponent(bidId)}/withdraw`, method: 'POST' });
        if (result.error) return result;
        const saved = unwrapApiResponseData(result.data);
        return saved?.bidId === bidId && saved.jobId === jobId && saved.status === 'WITHDRAWN' ? { data: { id: bidId } } : unavailable('The API did not confirm withdrawal. Reload the job before trying again.');
      },
      invalidatesTags: changedTags,
    }),
    setSavedJob: builder.mutation({
      async queryFn({ jobId, saved }, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (!text(jobId) || typeof saved !== 'boolean') return unavailable('The job’s saved state is unavailable.');
        const result = await baseQuery({ url: `/jobs/saved-jobs/${encodeURIComponent(jobId)}`, method: 'PUT', body: { saved } });
        if (result.error) return result;
        const confirmed = unwrapApiResponseData(result.data);
        return confirmed?.jobId === jobId && confirmed.saved === saved ? { data: { saved } } : unavailable('The API did not confirm the saved state. Reload the job.');
      },
      invalidatesTags: changedTags,
    }),
    dispatchJobDriver: builder.mutation({
      async queryFn({ jobId, driverId, truckId }, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (![jobId, driverId, truckId].every(text)) return unavailable('Select a driver and their assigned truck.');
        const options = jobsApi.endpoints.getJobDispatchOptions.select(undefined)(api.getState());
        if (options.isError || options.status !== 'fulfilled' || !options.data?.some((driver) => driver.id === driverId && driver.truckId === truckId)) {
          return unavailable('Load and select an available driver and their assigned truck before dispatching.');
        }
        const result = await baseQuery({ url: `/jobs/${encodeURIComponent(jobId)}/assignment/dispatch`, method: 'POST', body: { driverId, truckId } });
        if (result.error) return result;
        const assignment = unwrapApiResponseData(result.data)?.assignment;
        return assignment?.jobId === jobId && assignment.tripId === jobId && assignment.driverId === driverId && assignment.truckId === truckId && assignment.status === 'DRIVER_ASSIGNED' ? { data: { id: assignment.tripId, truckPlate: text(assignment.plateNumber) ?? '—' } } : unavailable('The API did not confirm dispatch. Reload the job before trying again.');
      },
      invalidatesTags: changedTags,
    }),
    reassignJobDriver: builder.mutation({
      // After a driver declines (or before they accept), hand the job to another driver. They go through the same accept step.
      async queryFn({ jobId, driverId }, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (![jobId, driverId].every(text)) return unavailable('Select a driver.');
        const result = await baseQuery({ url: `/jobs/${encodeURIComponent(jobId)}/assignment/reassign`, method: 'POST', body: { driverId } });
        if (result.error) return result;
        return unwrapApiResponseData(result.data)?.job?.id === jobId ? { data: { jobId } } : unavailable('The API did not confirm the new driver. Reload the trip before trying again.');
      },
      invalidatesTags: changedTags,
    }),
    setJobDeclined: builder.mutation({
      // "Not interested" hides the job from this company's Find Jobs list; undo brings it back.
      async queryFn({ jobId, declined }, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (!text(jobId) || typeof declined !== 'boolean') return unavailable('This job has no API ID.');
        const result = await baseQuery({ url: `/jobs/${encodeURIComponent(jobId)}/decline`, method: declined ? 'POST' : 'DELETE' });
        if (result.error) return result;
        return unwrapApiResponseData(result.data)?.declined === declined ? { data: { jobId, declined } } : unavailable('The API did not confirm the change. Reload Find Jobs.');
      },
      invalidatesTags: ['CompanyJobs'],
    }),
    assignJobLoad: builder.mutation({
      // Give one container (or bulk rack) of a multi-truck job to a driver and truck; driverId null removes it.
      async queryFn({ jobId, kind, itemId, driverId, truckId }, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (![jobId, itemId].every(text) || !['container', 'rack'].includes(kind) || (driverId !== null && !text(driverId))) return unavailable('Select a driver for this load.');
        const path = kind === 'container' ? 'containers' : 'racks';
        const body = { driverId, ...(driverId && text(truckId) ? { truckId } : {}) };
        const result = await baseQuery({ url: `/jobs/${encodeURIComponent(jobId)}/${path}/${encodeURIComponent(itemId)}/assignment`, method: 'PATCH', body });
        return result.error ? result : { data: { jobId, itemId } };
      },
      invalidatesTags: changedTags,
    }),
    sendJobMessage: builder.mutation({
      async queryFn({ jobId, receiverId, content }, api, _options, baseQuery) {
        const blocked = signedIn(api); if (blocked) return blocked;
        baseQuery = companyQuery(api, baseQuery);
        if (!text(jobId) || !text(receiverId)) return unavailable('The API has not identified this job’s forwarder.');
        const message = text(content);
        if (!message || message.length > 500) return unavailable('Enter a message of 500 characters or fewer.');
        const result = await baseQuery({ url: '/messaging/send', method: 'POST', body: { jobId, receiverId, content: message } });
        if (result.error) return result;
        const saved = unwrapApiResponseData(result.data)?.message;
        return text(saved?.id) && saved.jobId === jobId && saved.receiverId === receiverId && saved.content === message ? { data: { id: saved.id } } : unavailable('The API did not confirm the sent message. Check the conversation before trying again.');
      },
    }),
  }),
});

export const { useGetAvailableJobsQuery, useGetMyJobsQuery, useGetJobsAwaitingDriversQuery, useGetMyJobLifetimeEarningsQuery, useGetJobReviewQuery, useGetJobDetailQuery, useGetJobEarningsQuery, useLazyGetJobEarningsQuery, useGetJobPaperworkQuery, useGetJobDispatchOptionsQuery, useSubmitMultiTruckBidMutation, useWithdrawJobBidMutation, useSetSavedJobMutation, useDispatchJobDriverMutation, useSendJobMessageMutation, useReassignJobDriverMutation, useSetJobDeclinedMutation, useAssignJobLoadMutation,
} = jobsApi;
