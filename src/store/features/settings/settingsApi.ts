// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
import { baseApi, unwrapApiResponseData } from '../../api/baseApi';
import { clearSession, setCredentials } from '../auth/authSlice';
import { profileApi } from '../profile/profileApi';
import { companyFormView } from '../auth/onboardingContracts';
import { onboardingApi, bankRequestResult, syncOnboardingBank } from '../auth/onboardingApi';
import { logoutAction } from '../../../lib/auth/actions';

const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;
const bool = (value) => typeof value === 'boolean' ? value : null;
export const settingsUnavailable = (error) => ({ error: { status: 'CUSTOM_ERROR', error } });
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }).format(new Date(value)) : '—';
const epoch = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;

export function settingsAccess(api, owner = false) {
  const account = api.getState().auth.account;
  const result = profileApi.endpoints.getMyProfileAccess.select()(api.getState());
  const access = result.data;
  if (!account || result.isError || access?.companyId !== account.id || access?.userId !== (account.actualUserId ?? account.id) || (owner ? access.isOwner !== true : access.canEdit !== true)) {
    return settingsUnavailable(owner ? 'Only the company owner can manage the team and roles.' : 'You need settings.edit permission to change company settings.');
  }
  return null;
}

// The security read describes the company; 2FA writes target the signed-in person.
// Only the owner represents the same account for both operations.
function settingsTwoFactorAccess(api) {
  const blocked = settingsAccess(api);
  if (blocked) return blocked;
  const access = profileApi.endpoints.getMyProfileAccess.select()(api.getState()).data;
  return access?.isOwner === true ? null
    : settingsUnavailable('Only the company owner can change the company account two-factor settings.');
}

function twoFactorProof(code, backupCode) {
  if (typeof code === 'string' && /^\d{6}$/.test(code)) return { code };
  const backup = typeof backupCode === 'string' ? backupCode.trim().toUpperCase() : '';
  return /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(backup)
    ? { backupCode: backup.replace('-', '').replace(/^(.{4})(.{4})$/, '$1-$2') } : null;
}

function settingsBankAccess(api) {
  const account = api.getState().auth.account;
  const result = profileApi.endpoints.getMyProfileAccess.select()(api.getState());
  return !account || result.isError || result.data?.companyId !== account.id || result.data?.userId !== (account.actualUserId ?? account.id) || result.data?.canManageBank !== true
    ? settingsUnavailable('You don’t have permission to change the payout account.') : null;
}

export function settingsCompanyQuery(api, baseQuery) {
  const identity = () => {
    const { account, activeCompanyId } = api.getState().auth;
    return JSON.stringify([account?.id, account?.actualUserId, activeCompanyId]);
  };
  const company = identity();
  return async (args) => {
    if (api.signal.aborted) return settingsUnavailable('The settings request was cancelled.');
    const account = api.getState().auth.account;
    if (!account || account.apiRole !== 'TRUCKER' || account.truckerType !== 'COMPANY' || identity() !== company) return settingsUnavailable('Your company session changed. Reload settings.');
    const result = await baseQuery(args);
    return !api.signal.aborted && identity() === company ? result : settingsUnavailable('Your company session changed. Reload settings.');
  };
}

export const EMPTY_COMPANY_SETTINGS = { name: '—', rcNumber: '—', email: '—', phone: '—', address: '—', founded: '—', industry: '—', verification: '—' };
function companyResult(response, api) {
  const user = unwrapApiResponseData(response)?.user;
  if (!user?.id || user.id !== api.getState().auth.account?.id || user.role !== 'TRUCKER' || user.truckerType !== 'COMPANY') return settingsUnavailable('The API did not return your company profile.');
  const details = user.companyProfile;
  return { data: {
    id: user.id,
    company: {
      ...EMPTY_COMPANY_SETTINGS, name: text(user.businessName) ?? '—', rcNumber: text(user.cacNumber) ?? '—',
      address: text(user.businessAddress) ?? '—', email: text(details?.companyEmail) ?? '—', phone: text(details?.companyPhone) ?? '—',
      founded: Number.isInteger(details?.yearFounded) && details.yearFounded >= 1900 && details.yearFounded <= new Date().getUTCFullYear() ? String(details.yearFounded) : '—',
      industry: text(details?.industry) ?? '—',
      verification: ({ VERIFIED: 'Verified', IN_REVIEW: 'Pending Review', PENDING: 'Pending', REJECTED: 'Rejected' })[user.kycStatus] ?? '—',
    },
    accountChanges: { companyName: text(user.businessName) ?? '—', cacNumber: text(user.cacNumber), businessAddress: text(user.businessAddress), businessType: text(user.businessType), onboardingCompany: companyFormView(user) },
  } };
}

async function syncCompany(_arg, { dispatch, getState, queryFulfilled }) {
  const account = getState().auth.account;
  try {
    const { data } = await queryFulfilled;
    if (account && getState().auth.account === account && data?.id === account.id) dispatch(setCredentials({ account: { ...account, ...data.accountChanges } }));
  } catch { /* Keep the last confirmed company details. */ }
}

function notificationView(response) {
  const data = unwrapApiResponseData(response);
  return {
    ...Object.fromEntries(['newJobs', 'tripUpdates', 'payouts', 'documents', 'reviews', 'security']
      .map((key) => [key, bool(data?.emailCategories?.[key])])),
    loginAlerts: bool(data?.loginAlerts),
  };
}

function settingsBankResult(result, bankName, accountNumber) {
  const mapped = bankRequestResult(result);
  if (mapped.error) return mapped;
  const account = unwrapApiResponseData(result.data)?.account;
  return text(account?.bankName)?.toLowerCase() === bankName.trim().toLowerCase() && account?.accountNo === accountNumber
    ? mapped : settingsUnavailable('The API did not confirm the selected bank and account number. Reload the payout account before retrying.');
}

export const settingsApi = baseApi.enhanceEndpoints({ addTagTypes: ['CompanySettings', 'SettingsNotifications', 'SettingsSessions', 'Profile'] }).injectEndpoints({
  overrideExisting: process.env.NODE_ENV === 'development',
  endpoints: (builder) => ({
    saveSettingsBank: builder.mutation({
      async queryFn({ bankName, accountNumber }, api, _options, baseQuery) {
        const blocked = settingsBankAccess(api); if (blocked) return blocked;
        baseQuery = settingsCompanyQuery(api, baseQuery);
        const current = onboardingApi.endpoints.getOnboardingBank.select()(api.getState());
        if (current.isError || current.data !== null) return settingsUnavailable('Load and confirm that no payout account is saved before adding one.');
        if (!text(bankName) || typeof accountNumber !== 'string' || !/^\d{10}$/.test(accountNumber)) return settingsUnavailable('Choose a supported bank and enter a 10-digit account number.');
        const result = await baseQuery({ url: '/wallets/bank-account', method: 'POST', body: { bankName, bankAccountNo: accountNumber } });
        return settingsBankResult(result, bankName, accountNumber);
      },
      onQueryStarted: syncOnboardingBank,
      invalidatesTags: (_data, error) => error ? [] : ['AuthOnboardingBank'],
    }),
    updateSettingsBank: builder.mutation({
      async queryFn({ bankName, accountNumber, transactionPin }, api, _options, baseQuery) {
        const blocked = settingsBankAccess(api); if (blocked) return blocked;
        baseQuery = settingsCompanyQuery(api, baseQuery);
        const current = onboardingApi.endpoints.getOnboardingBank.select()(api.getState());
        if (current.isError || !current.data) return settingsUnavailable('Load your saved payout account before changing it.');
        if (!text(bankName) || typeof accountNumber !== 'string' || !/^\d{10}$/.test(accountNumber) || typeof transactionPin !== 'string' || !/^\d{4}$/.test(transactionPin)) {
          return settingsUnavailable('Choose a supported bank, enter a 10-digit account number and approve with your four-digit PIN.');
        }
        const result = await baseQuery({ url: '/wallets/bank-account', method: 'PATCH', body: { bankName, bankAccountNo: accountNumber, transactionPin } });
        return settingsBankResult(result, bankName, accountNumber);
      },
      onQueryStarted: syncOnboardingBank,
      invalidatesTags: (_data, error) => error ? [] : ['AuthOnboardingBank'],
    }),
    getCompanySettings: builder.query({
      async queryFn(_arg, api, _options, baseQuery) {
        baseQuery = settingsCompanyQuery(api, baseQuery);
        const result = await baseQuery('/profile');
        return result.error ? result : companyResult(result.data, api);
      },
      onQueryStarted: syncCompany,
      providesTags: ['CompanySettings', 'Profile'],
    }),
    updateCompanySettings: builder.mutation({
      async queryFn(changes, api, _options, baseQuery) {
        const blocked = settingsAccess(api); if (blocked) return blocked;
        baseQuery = settingsCompanyQuery(api, baseQuery);
        const fields = { name: 'businessName', rcNumber: 'cacNumber', address: 'businessAddress', email: 'companyEmail', phone: 'companyPhone', founded: 'yearFounded', industry: 'industry' };
        if (Object.keys(changes).some((key) => !Object.hasOwn(fields, key))) return settingsUnavailable('The company form contains an unsupported field.');
        const body = {};
        for (const [key, value] of Object.entries(changes)) {
          if (typeof value !== 'string') return settingsUnavailable('Enter valid company details.');
          const next = value.trim();
          if (['name', 'rcNumber', 'address'].includes(key) && !next) return settingsUnavailable('Company name, RC number and address cannot be blank.');
          if ((key === 'name' && next.length > 150) || (key === 'rcNumber' && next.length > 30) || (key === 'address' && next.length > 300)) return settingsUnavailable('Company name, RC number or address exceeds the supported length.');
          if (key === 'email' && next && !/^\S+@\S+\.\S+$/.test(next)) return settingsUnavailable('Enter a valid company email.');
          if (key === 'phone' && next && !/^\+?\d{10,15}$/.test(next.replace(/\s/g, ''))) return settingsUnavailable('Enter a valid company phone.');
          if (key === 'founded' && next && (!/^\d{4}$/.test(next) || Number(next) < 1900 || Number(next) > new Date().getUTCFullYear())) return settingsUnavailable('Enter a year founded between 1900 and this year.');
          if (key === 'industry' && next.length > 80) return settingsUnavailable('Industry must be 80 characters or fewer.');
          body[fields[key]] = key === 'founded' ? (next ? Number(next) : null) : key === 'phone' ? next.replace(/\s/g, '') || null : ['email', 'industry'].includes(key) ? next || null : next;
        }
        if (!Object.keys(body).length) return settingsUnavailable('There are no company changes to save.');
        const account = api.getState().auth.account;
        const result = await baseQuery({ url: '/profile', method: 'PATCH', body });
        if (result.error) return result;
        if (api.getState().auth.account !== account) return settingsUnavailable('Your company session changed. Reload company settings.');
        const saved = companyResult(result.data, api);
        if (saved.error) return saved;
        const user = unwrapApiResponseData(result.data).user;
        const nested = ['companyEmail', 'companyPhone', 'yearFounded', 'industry'];
        const confirmed = Object.entries(body).every(([key, expected]) => {
          const actual = nested.includes(key) ? user.companyProfile?.[key] : user[key];
          if (key === 'yearFounded') return expected === null ? actual == null : actual === expected;
          if (expected === null) return actual == null || actual === '';
          if (typeof actual !== 'string') return false;
          return key === 'companyEmail' ? actual.trim().toLowerCase() === expected.toLowerCase()
            : key === 'companyPhone' ? actual.replace(/\s/g, '') === expected : actual.trim() === expected;
        });
        return confirmed ? saved : settingsUnavailable('The API did not confirm the saved company changes. Reload company settings before retrying.');
      },
      onQueryStarted: syncCompany,
      invalidatesTags: (_data, error) => error ? [] : ['CompanySettings', 'Profile'],
    }),
    changeSettingsPassword: builder.mutation({
      async queryFn({ currentPassword, newPassword, confirmPassword }, api, _options, baseQuery) {
        const blocked = settingsAccess(api); if (blocked) return blocked;
        baseQuery = settingsCompanyQuery(api, baseQuery);
        if (!text(currentPassword) || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword !== confirmPassword) return settingsUnavailable('Enter your current password and matching new passwords of at least 8 characters.');
        const result = await baseQuery({ url: '/profile/password', method: 'PATCH', body: { currentPassword, newPassword, confirmPassword } });
        if (result.error) return result;
        return text(unwrapApiResponseData(result.data)?.message) ? { data: { changed: true } } : settingsUnavailable('The API did not confirm the password change. Please sign in again before retrying.');
      },
            async onQueryStarted(_arg, { dispatch, getState, queryFulfilled }) {
        const accountId = getState().auth.account?.id;
        try {
          await queryFulfilled;
          // A password change ends the session. Clear the cookies on the Next.js server too, not only the browser state.
          if (getState().auth.account?.id === accountId) {
            await logoutAction();
            dispatch(clearSession());
            dispatch(baseApi.util.resetApiState());
          }
        } catch { /* The form shows the error. */ }
      },
    }),
    saveSettingsPin: builder.mutation({
      async queryFn({ newPin, confirmPin, currentPin }, api, _options, baseQuery) {
        const blocked = settingsAccess(api); if (blocked) return blocked;
        baseQuery = settingsCompanyQuery(api, baseQuery);
        const current = onboardingApi.endpoints.getOnboardingSecurity.select()(api.getState());
        if (current.isError || typeof current.data?.pin?.set !== 'boolean') return settingsUnavailable('Load your current PIN status before saving.');
        if (typeof newPin !== 'string' || !/^\d{4}$/.test(newPin) || newPin !== confirmPin) return settingsUnavailable('Enter and confirm a matching 4-digit PIN.');
        if (current.data.pin.set && (typeof currentPin !== 'string' || !/^\d{4}$/.test(currentPin))) return settingsUnavailable('Enter your current four-digit PIN.');
        const result = await baseQuery({ url: '/profile/transaction-pin', method: 'PATCH', body: { newPin, confirmPin, ...(current.data.pin.set ? { currentPin } : {}) } });
        if (result.error) return result;
        return unwrapApiResponseData(result.data)?.transactionPinSet === true ? { data: { transactionPinSet: true } }
          : settingsUnavailable('The API did not confirm that your PIN was saved.');
      },
      async onQueryStarted(_arg, { dispatch, getState, queryFulfilled }) {
        const account = getState().auth.account;
        try {
          await queryFulfilled;
          if (!account || getState().auth.account !== account) return;
          dispatch(onboardingApi.util.updateQueryData('getOnboardingSecurity', undefined, (security) => { security.pin.set = true; }));
        } catch { /* The form shows the error; keep the confirmed PIN status. */ }
      },
      invalidatesTags: (_data, error) => error ? [] : ['AuthOnboardingSecurity'],
    }),
    requestSettingsPinReset: builder.mutation({
      async queryFn(_arg, api, _options, baseQuery) {
        const blocked = settingsAccess(api); if (blocked) return blocked;
        baseQuery = settingsCompanyQuery(api, baseQuery);
        const result = await baseQuery({ url: '/profile/transaction-pin/forgot', method: 'POST' });
        if (result.error) {
          const seconds = unwrapApiResponseData(result.error.data)?.retryAfterSeconds;
          return { error: { ...result.error, retryAt: Number.isFinite(seconds) && seconds > 0 ? Date.now() + seconds * 1000 : null } };
        }
        const data = unwrapApiResponseData(result.data);
        const expiresAt = epoch(data?.expiresAt), resendAt = epoch(data?.resendAvailableAt);
        if (!text(data?.message) || expiresAt === null || resendAt === null || expiresAt <= Date.now() || resendAt > expiresAt) return settingsUnavailable('The API did not confirm the PIN reset code expiry and resend time.');
        return { data: { expiresAt, resendAt } };
      },
    }),
    resetSettingsPin: builder.mutation({
      async queryFn({ code, newPin, confirmPin }, api, _options, baseQuery) {
        const blocked = settingsAccess(api); if (blocked) return blocked;
        baseQuery = settingsCompanyQuery(api, baseQuery);
        if (typeof code !== 'string' || !/^\d{6}$/.test(code) || typeof newPin !== 'string' || !/^\d{4}$/.test(newPin) || newPin !== confirmPin) return settingsUnavailable('Enter the reset code and matching four-digit PINs.');
        const result = await baseQuery({ url: '/profile/transaction-pin/reset', method: 'POST', body: { code, newPin, confirmPin } });
        if (result.error) return result;
        return unwrapApiResponseData(result.data)?.transactionPinSet === true ? { data: { transactionPinSet: true } } : settingsUnavailable('The API did not confirm your new PIN.');
      },
      invalidatesTags: (_data, error) => error ? [] : ['AuthOnboardingSecurity'],
    }),
    setupSettingsTwoFactor: builder.mutation({
      async queryFn(method = 'TOTP', api, _options, baseQuery) {
        const blocked = settingsTwoFactorAccess(api); if (blocked) return blocked;
        if (!['TOTP', 'SMS'].includes(method)) return settingsUnavailable('Choose a verification method.');
        const result = await settingsCompanyQuery(api, baseQuery)({ url: '/profile/two-factor/setup', method: 'POST', body: { method } });
        if (result.error) return result;
        const data = unwrapApiResponseData(result.data);
        if (method === 'SMS') return data?.method === 'SMS' && text(data.maskedPhone) && epoch(data.codeExpiresAt) !== null && Number.isFinite(data.resendAfterSeconds) && data.resendAfterSeconds >= 0
          ? { data: { maskedPhone: data.maskedPhone, codeExpiresAt: data.codeExpiresAt, resendAfterSeconds: data.resendAfterSeconds } }
          : settingsUnavailable('We couldn’t confirm that a code was sent. Please check before trying again.');
        return data?.method === 'TOTP' && text(data.secret) && typeof data.otpauthUrl === 'string' && data.otpauthUrl.startsWith('otpauth://totp/')
          ? { data: { secret: data.secret, otpauthUrl: data.otpauthUrl } }
          : settingsUnavailable('The API did not return a valid authenticator setup key.');
      },
    }),
    enableSettingsTwoFactor: builder.mutation({
      async queryFn({ code, method = 'TOTP' }, api, _options, baseQuery) {
        const blocked = settingsTwoFactorAccess(api); if (blocked) return blocked;
        if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return settingsUnavailable('Enter the six-digit authenticator code.');
        const result = await settingsCompanyQuery(api, baseQuery)({ url: '/profile/two-factor/enable', method: 'POST', body: { code } });
        if (result.error) return result;
        const data = unwrapApiResponseData(result.data);
        const codes = data?.backupCodes;
        if (data?.twoFactor?.enabled !== true || data.twoFactor.method !== method || !Array.isArray(codes)
          || !codes.length || codes.some((value) => typeof value !== 'string' || !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(value))) {
          return settingsUnavailable('Two-factor setup was not confirmed with backup codes. Reload security settings before retrying.');
        }
        return { data: { backupCodes: codes } };
      },
      invalidatesTags: ['AuthOnboardingSecurity', 'SettingsTeam'],
    }),
    sendSettingsTwoFactorCode: builder.mutation({
      async queryFn(_arg, api, _options, baseQuery) {
        const blocked = settingsTwoFactorAccess(api); if (blocked) return blocked;
        const result = await settingsCompanyQuery(api, baseQuery)({ url: '/profile/two-factor/send-code', method: 'POST' });
        if (result.error) return result;
        const data = unwrapApiResponseData(result.data);
        return text(data?.maskedPhone) && epoch(data.codeExpiresAt) !== null && Number.isFinite(data.resendAfterSeconds) && data.resendAfterSeconds >= 0
          ? { data: { maskedPhone: data.maskedPhone, resendAfterSeconds: data.resendAfterSeconds } }
          : settingsUnavailable('We couldn’t confirm that a code was sent. Please check before trying again.');
      },
    }),
    disableSettingsTwoFactor: builder.mutation({
      async queryFn({ currentPassword, code, backupCode }, api, _options, baseQuery) {
        const blocked = settingsTwoFactorAccess(api); if (blocked) return blocked;
        const proof = twoFactorProof(code, backupCode);
        if (!text(currentPassword) || !proof) return settingsUnavailable('Enter your current password and a six-digit authenticator code or backup code.');
        const result = await settingsCompanyQuery(api, baseQuery)({ url: '/profile/two-factor/disable', method: 'POST', body: { currentPassword, ...proof } });
        if (result.error) return result;
        return unwrapApiResponseData(result.data)?.twoFactor?.enabled === false
          ? { data: { disabled: true } } : settingsUnavailable('The API did not confirm two-factor was turned off.');
      },
      invalidatesTags: ['AuthOnboardingSecurity', 'SettingsTeam'],
    }),
    regenerateSettingsBackupCodes: builder.mutation({
      async queryFn({ currentPassword, code, backupCode }, api, _options, baseQuery) {
        const blocked = settingsTwoFactorAccess(api); if (blocked) return blocked;
        const proof = twoFactorProof(code, backupCode);
        if (!text(currentPassword) || !proof) return settingsUnavailable('Enter your current password and a six-digit authenticator code or backup code.');
        const result = await settingsCompanyQuery(api, baseQuery)({ url: '/profile/two-factor/backup-codes', method: 'POST', body: { currentPassword, ...proof } });
        if (result.error) return result;
        const data = unwrapApiResponseData(result.data);
        const codes = data?.backupCodes;
        return Array.isArray(codes) && codes.length && codes.every((value) => typeof value === 'string' && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(value))
          ? { data: { backupCodes: codes } } : settingsUnavailable('The API did not return replacement backup codes. Reload security settings before retrying.');
      },
      invalidatesTags: ['AuthOnboardingSecurity', 'SettingsTeam'],
    }),
    updateSettingsSignInAlerts: builder.mutation({
      async queryFn({ enabled }, api, _options, baseQuery) {
        const blocked = settingsAccess(api); if (blocked) return blocked;
        if (typeof enabled !== 'boolean') return settingsUnavailable('Choose whether to receive sign-in alert emails.');
        const result = await settingsCompanyQuery(api, baseQuery)({ url: '/profile/security-settings/sign-in-alerts', method: 'PATCH', body: { enabled } });
        if (result.error) return result;
        return unwrapApiResponseData(result.data)?.signInAlerts?.enabled === enabled
          ? { data: { enabled } } : settingsUnavailable('The API did not confirm the sign-in alert preference.');
      },
      invalidatesTags: ['AuthOnboardingSecurity', 'SettingsNotifications'],
    }),
    revokeSettingsSession: builder.mutation({
      async queryFn({ id }, api, _options, baseQuery) {
        const blocked = settingsAccess(api); if (blocked) return blocked;
        if (typeof id !== 'string' || !id.trim()) return settingsUnavailable('The session ID is missing.');
        const sessions = settingsApi.endpoints.getSettingsSessions.select()(api.getState());
        if (sessions.isError || !sessions.data?.some((session) => session.id === id && session.current === false)) return settingsUnavailable('Load a confirmed session from another device before signing it out.');
        const result = await settingsCompanyQuery(api, baseQuery)({ url: '/profile/sessions/' + encodeURIComponent(id), method: 'DELETE' });
        if (result.error) return result;
        const data = unwrapApiResponseData(result.data);
        return data?.id === id && data.status === 'ENDED' ? { data: { ended: true } }
          : settingsUnavailable('The API did not confirm the session was ended.');
      },
      invalidatesTags: ['SettingsSessions'],
    }),
    getSettingsSessions: builder.query({
      async queryFn(_arg, api, _options, baseQuery) {
        const result = await settingsCompanyQuery(api, baseQuery)('/profile/sessions');
        if (result.error) return result;
        const data = unwrapApiResponseData(result.data);
        if (!Array.isArray(data?.sessions) || data.sessions.some((row) => !row || typeof row !== 'object' || Array.isArray(row) || !text(row.id)) || new Set(data.sessions.map((row) => row.id)).size !== data.sessions.length) return settingsUnavailable('The API did not return valid sessions.');
        const active = data.sessions.filter((row) => row.status === 'ACTIVE');
        return { data: active.map((row) => ({ id: text(row.id), device: text(row.device) ?? '—', ip: text(row.ipAddress) ?? '—', location: text(row.location) ?? '—', lastActive: date(row.lastActiveAt), current: typeof row.isCurrent === 'boolean' ? row.isCurrent : null })) };
      },
      providesTags: ['SettingsSessions'],
    }),
    getSettingsNotifications: builder.query({
      async queryFn(_arg, api, _options, baseQuery) {
        const result = await settingsCompanyQuery(api, baseQuery)('/profile/notification-settings');
        return result.error ? result : { data: notificationView(result.data) };
      },
      providesTags: ['SettingsNotifications'],
    }),
    updateSettingsNotifications: builder.mutation({
      async queryFn(changes, api, _options, baseQuery) {
        const blocked = settingsAccess(api); if (blocked) return blocked;
        baseQuery = settingsCompanyQuery(api, baseQuery);
        const fields = { newJobs: 'emailNewJobs', tripUpdates: 'emailTripUpdates', payouts: 'emailPayouts', documents: 'emailDocuments', reviews: 'emailReviews' };
        const entries = Object.entries(changes);
        if (!entries.length || entries.some(([key, value]) => !Object.hasOwn(fields, key) || typeof value !== 'boolean')) return settingsUnavailable('Choose supported email preferences. Security alerts must stay on.');
        const account = api.getState().auth.account;
        const result = await baseQuery({ url: '/profile/notification-settings', method: 'PATCH', body: Object.fromEntries(entries.map(([key, value]) => [fields[key], value])) });
        if (result.error) return result;
        if (api.getState().auth.account !== account) return settingsUnavailable('Your company session changed. Please reload your preferences.');
        // Read back because older PATCH examples omit the emailCategories wrapper.
        const saved = await baseQuery('/profile/notification-settings');
        if (saved.error) return settingsUnavailable('Preferences were sent, but could not be confirmed. Reload before trying again.');
        if (api.getState().auth.account !== account) return settingsUnavailable('Your company session changed. Please reload your preferences.');
        const view = notificationView(saved.data);
        return entries.every(([key, value]) => view[key] === value) ? { data: view }
          : settingsUnavailable('The API did not confirm the saved email preferences. Reload before trying again.');
      },
      invalidatesTags: ['SettingsNotifications'],
    }),
  }),
});

export const { useSaveSettingsBankMutation, useUpdateSettingsBankMutation, useGetCompanySettingsQuery, useUpdateCompanySettingsMutation, useChangeSettingsPasswordMutation, useSaveSettingsPinMutation, useRequestSettingsPinResetMutation, useResetSettingsPinMutation, useGetSettingsSessionsQuery, useGetSettingsNotificationsQuery, useUpdateSettingsNotificationsMutation, useSetupSettingsTwoFactorMutation, useEnableSettingsTwoFactorMutation, useSendSettingsTwoFactorCodeMutation, useDisableSettingsTwoFactorMutation, useRegenerateSettingsBackupCodesMutation, useUpdateSettingsSignInAlertsMutation, useRevokeSettingsSessionMutation } = settingsApi;
