// @ts-nocheck -- existing job API uses legacy types.
import { baseApi, unwrapApiResponseData } from '../../api/baseApi';
import { count, rows, text } from './jobContracts';

const unavailable = (error) => ({ error: { status: 'CUSTOM_ERROR', error } });
const clean = (v) => text(v);
const bool = (v) => typeof v === 'boolean' ? v : null;
const item = (v) => ({ id: clean(v?.id), label: clean(v?.label), status: clean(v?.status), driverId: clean(v?.driver?.id), driverName: clean(v?.driver?.name), truckId: clean(v?.truck?.id), plate: clean(v?.truck?.plateNumber), cancelDeadline: clean(v?.cancelDeadline), reason: clean(v?.lastUnassignment?.reason), actions: { canAssign: bool(v?.actions?.canAssign), canReassign: bool(v?.actions?.canReassign), canCancel: bool(v?.actions?.canCancel) } });
function scoped(api, baseQuery) {
  const identity = () => { const { account, activeCompanyId } = api.getState().auth; return JSON.stringify([account?.id, account?.actualUserId, activeCompanyId]); };
  const initial = identity();
  return async (arg) => {
    const { account, activeCompanyId } = api.getState().auth;
    if (account?.apiRole !== 'TRUCKER' || account?.truckerType !== 'COMPANY' || account.id !== activeCompanyId || identity() !== initial) return unavailable('Sign in with your trucking-company account.');
    const result = await baseQuery(arg);
    return identity() === initial ? result : unavailable('Your company session changed. Reload this award.');
  };
}
const tags = ['CompanyJobs', 'CompanyTrips', 'CompanyTrip', 'CompanyDashboard'];
export const awardsApi = baseApi.enhanceEndpoints({ addTagTypes: tags }).injectEndpoints({ endpoints: (builder) => ({
  getCompanyAward: builder.query({
    async queryFn(id, api, _opts, query) {
      if (!clean(id)) return unavailable('Award unavailable.');
      const result = await scoped(api, query)(`/company/awards/${encodeURIComponent(id)}`);
      if (result.error) return result;
      const a = unwrapApiResponseData(result.data)?.award;
      if (a?.id !== id || !rows(a.loads) || a.loads.some((v) => !clean(v.id))) return unavailable('The API did not return a valid award.');
      return { data: { id: a.id, status: clean(a.status), deadline: clean(a.assignmentDeadline), loads: a.loads.map(item) } };
    }, providesTags: tags,
  }),
  getAwardCandidates: builder.query({
    async queryFn({ awardId, loadId }, api, _opts, query) {
      if (!clean(awardId) || !clean(loadId)) return unavailable('Load unavailable.');
      const result = await scoped(api, query)({ url: `/company/awards/${encodeURIComponent(awardId)}/loads/${encodeURIComponent(loadId)}/candidates` });
      if (result.error) return result;
      const d = unwrapApiResponseData(result.data);
      if (d?.load?.id !== loadId || !rows(d.drivers) || !rows(d.trucks)) return unavailable('The API did not return valid candidates.');
      return { data: { drivers: d.drivers.filter((v) => clean(v.id) && (v.eligible === true || (Array.isArray(v.reasons) && v.reasons.length > 0 && v.reasons.every((r) => r.code === 'NO_TRUCK')))).map((v) => ({ id: v.id, name: clean(v.name) })), trucks: d.trucks.filter((v) => v.eligible === true && clean(v.id)).map((v) => ({ id: v.id, plate: clean(v.plateNumber) })) } };
    }, providesTags: tags,
  }),
  assignAwardLoad: builder.mutation({
    async queryFn({ awardId, loadId, driverId, truckId }, api, _opts, query) {
      if (![awardId, loadId, driverId, truckId].every(clean)) return unavailable('Select a driver and truck.');
      const result = await scoped(api, query)({ url: `/company/awards/${encodeURIComponent(awardId)}/loads/${encodeURIComponent(loadId)}/assignment`, method: 'PATCH', body: { driverId, truckId } });
      if (result.error) return result;
      const d = unwrapApiResponseData(result.data);
      return d?.award?.id === awardId && d?.load?.id === loadId && d.load.driver?.id === driverId && d.load.truck?.id === truckId ? { data: item(d.load) } : unavailable('The assignment could not be confirmed. Reload the award.');
    }, invalidatesTags: tags,
  }),
  cancelAwardLoad: builder.mutation({
    async queryFn({ awardId, loadId }, api, _opts, query) {
      if (![awardId, loadId].every(clean)) return unavailable('Load unavailable.');
      const result = await scoped(api, query)({ url: `/company/awards/${encodeURIComponent(awardId)}/loads/${encodeURIComponent(loadId)}/cancel`, method: 'POST', body: {} });
      if (result.error) return result;
      const d = unwrapApiResponseData(result.data);
      return d?.award?.id === awardId && d?.load?.id === loadId && d.load.status === 'AWAITING_ASSIGNMENT' ? { data: item(d.load) } : unavailable('The cancellation could not be confirmed. Reload the award.');
    }, invalidatesTags: tags,
  }),
}) });
export const { useGetCompanyAwardQuery, useGetAwardCandidatesQuery, useAssignAwardLoadMutation, useCancelAwardLoadMutation } = awardsApi;
