// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { clearSession } from '../features/auth/authSlice';
import { getApiErrorMessage } from './getApiErrorMessage';
import { pinLockoutView } from './pinContracts';

// The browser never calls the Trukkas backend. It calls this route on the app's own Next.js server,
// which adds the token from the httpOnly cookie (see app/api/backend/[...path]/route.ts).
const baseUrl = '/api/backend';
const apiLoggingDisabled = String(process.env.NEXT_PUBLIC_API_LOGGING ?? '').trim().toLowerCase() === 'false';
const apiLoggingEnabled = process.env.NODE_ENV !== 'production' && !apiLoggingDisabled;
const publicEndpoints = new Set([
  'loginAccount', 'verifyTwoFactorLogin', 'resendTwoFactorLoginCode', 'addCompanyAccount', 'signUpAccount', 'forgotAccountPassword', 'resetAccountPassword',
  'checkAccountEmail', 'startAccountRegistration', 'resendAccountCode', 'verifyAccountPhone',
  'acceptAccountInvite', 'redeemCompanyInvite',
]);
const reauthExcludedPaths = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
]);
const rawBaseQuery = fetchBaseQuery({ baseUrl, credentials: 'same-origin' });

let requestSequence = 0;

const privateLogField = /^q$|^account$|account(?:no|number)$|^sentTo$|authorization|cookie|token|password|secret|credential|identifier|challenge|backupcode|otp|^code$|pin|email|phone|licen[cs]e|^number$|name|address|destination|^origin$|latitude|longitude|coordinates|location|description|details|dateofbirth|\bdob\b|nin|bvn|bio|avatar|photo|content|message|attachment|^body$|^subject$|^topic$|reason|comment|^reply$|instruction|notes?|documentnumber|^url$/i;
function bodyForLog(body, seen = new WeakSet()) {
  if (body == null || typeof body === 'number' || typeof body === 'boolean') return body;
  if (typeof body === 'string') return '[REDACTED]';
  if (typeof body !== 'object') return '[REDACTED]';
  if (seen.has(body)) return '[Circular]';
  seen.add(body);
  if (Array.isArray(body)) return body.map((value) => bodyForLog(value, seen));
  if (body instanceof FormData || body instanceof Blob || body instanceof URLSearchParams) return '[REDACTED]';
  return Object.fromEntries(Object.entries(body).map(([key, value]) => [key, privateLogField.test(key) ? '[REDACTED]' : bodyForLog(value, seen)]));
}

function requestUrlForLog(args) {
  const config = typeof args === 'string' ? { url: args } : args;
  const path = config.url || '';
  let url = /^[a-z][a-z\d+.-]*:|^\/\//i.test(path)
    ? path
    : baseUrl + (path.startsWith('?') ? '' : '/') + path.replace(/^\/+/, '');
  if (config.params) {
    const params = config.params instanceof URLSearchParams ? config.params
      : new URLSearchParams(Object.fromEntries(Object.entries(config.params).filter(([, value]) => value !== undefined)));
    url += (url.includes('?') ? '&' : '?') + params.toString();
  }
  try {
    const parsed = new URL(url, 'http://app.local');
    for (const key of [...parsed.searchParams.keys()]) if (privateLogField.test(key) || /search|plate/i.test(key)) parsed.searchParams.set(key, '[REDACTED]');
    return parsed.origin === 'http://app.local' ? parsed.pathname + parsed.search : parsed.href;
  } catch { return url; }
}

async function runLoggedBaseQuery(query, args, api, extraOptions, label = api.endpoint) {
  if (!apiLoggingEnabled) return query(args, api, extraOptions);

  const requestId = ++requestSequence;
  const prefix = '[API #' + requestId + '] ';
  const startedAt = Date.now();
  const config = typeof args === 'string' ? { url: args } : args;
  const details = {
    requestId,
    endpoint: label,
    operation: api.type,
    method: (config.method || 'GET').toUpperCase(),
    url: requestUrlForLog(args),
    params: bodyForLog(config.params),
    configuredHeaders: bodyForLog(Object.fromEntries(new Headers(config.headers).entries())),
    body: bodyForLog(config.body),
    startedAt: new Date(startedAt).toISOString(),
  };

  // Log immediately so requests that are pending or fail are still visible.
  console.info(prefix + 'REQUEST ' + details.method + ' ' + details.url, details);

  let result;
  try {
    result = await query(args, api, extraOptions);
  } catch (error) {
    console.error(prefix + 'FAILED ' + details.method + ' ' + details.url, {
      request: details,
      durationMs: Date.now() - startedAt,
      completedAt: new Date().toISOString(),
      error,
    });
    throw error;
  }

  const request = result.meta?.request;
  const response = result.meta?.response;
  const statusCode = response?.status
    ?? (result.error?.status === 'PARSING_ERROR' ? result.error.originalStatus
      : typeof result.error?.status === 'number' ? result.error.status : null);
  const method = request?.method || details.method;
  const url = requestUrlForLog(request?.url || details.url);
  const durationMs = Date.now() - startedAt;
  const responseBody = result.error ? result.error.data : result.data;

  console.groupCollapsed(prefix + method + ' ' + url + ' → '
    + (statusCode ?? result.error?.status ?? 'complete') + ' (' + durationMs + 'ms)');
  console.info('Request:', {
    ...details,
    method,
    url,
    headers: request ? bodyForLog(Object.fromEntries(request.headers.entries())) : details.configuredHeaders,
  });
  console.info('Response:', {
    requestId,
    endpoint: label,
    statusCode,
    statusText: response?.statusText,
    ok: response?.ok,
    url: response?.url ? requestUrlForLog(response.url) : undefined,
    headers: response ? bodyForLog(Object.fromEntries(response.headers.entries())) : undefined,
    redirected: response?.redirected,
    type: response?.type,
    durationMs,
    completedAt: new Date().toISOString(),
    body: bodyForLog(responseBody),
  });
  if (result.error) {
    const message = getApiErrorMessage(result.error);
    const transportMessage = typeof result.error.error === 'string' ? result.error.error : null;
    // RTK Query returns handled request failures as data. console.error would
    // turn these (including recoverable 401s) into Next.js development overlays.
    console.warn(prefix + method + ' ' + url + ' → '
      + (statusCode ?? result.error.status ?? 'REQUEST_ERROR') + ': ' + message
      + (transportMessage && transportMessage !== message ? ' ' + transportMessage : ''), {
      requestId,
      endpoint: label,
      method,
      url,
      status: result.error.status ?? null,
      statusCode,
      message,
      transportMessage,
      durationMs,
      body: bodyForLog(responseBody),
    });
  }
  console.groupEnd();
  return result;
}

// The route handler already tried to renew the session, so a 401 that reaches here means it is over.
function clearExpiredSession(api) {
  api.dispatch(clearSession());
  api.dispatch(baseApi.util.resetApiState());
  if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) window.location.assign('/login?expired=1');
}

export function unwrapApiResponseData(response) {
  let data = response;
  while (
    data && typeof data === 'object' && !Array.isArray(data)
    && data.data && typeof data.data === 'object' && !Array.isArray(data.data)
  ) {
    data = data.data;
  }
  return data;
}

const pinSession = (api) => {
  const { account, activeCompanyId } = api.getState().auth;
  return JSON.stringify([account?.id, account?.actualUserId, activeCompanyId]);
};

function syncPinSecurity(result, args, api, session) {
  if (publicEndpoints.has(api.endpoint) || typeof args !== 'object' || !args.body
    || !['POST', 'PATCH'].includes((args.method || 'GET').toUpperCase())
    || pinSession(api) !== session) return;
  const path = args.url.split('?')[0];
  const approvesPin = typeof args.body.transactionPin === 'string' || typeof args.body.currentPin === 'string'
    || path === '/profile/transaction-pin' || path === '/profile/transaction-pin/reset';
  if (!approvesPin) return;
  const data = unwrapApiResponseData(result.error ? result.error.data : result.data);
  if (data && Object.hasOwn(data, 'lockout') && baseApi.endpoints.getOnboardingSecurity) {
    const lockout = pinLockoutView(data.lockout);
    api.dispatch(baseApi.util.updateQueryData('getOnboardingSecurity', undefined, (security) => {
      if (security.pin) security.pin.lockout = lockout;
    }));
  }
  // Successful PIN entry clears prior failures; rejected approvals can add one.
  // Read the authoritative state even when the write response has no lockout.
  api.dispatch(baseApi.util.invalidateTags(['AuthOnboardingSecurity']));
}

async function baseQueryWithSession(args, api, extraOptions) {
  const session = pinSession(api);
  const result = await runLoggedBaseQuery(rawBaseQuery, args, api, extraOptions);
  syncPinSecurity(result, args, api, session);
  const path = (typeof args === 'string' ? args : args.url).split('?')[0];

  // This 401 is a rejected financial approval, not an expired login session.
  if (['TRANSACTION_PIN_INVALID', 'TRANSACTION_PIN_LOCKED'].includes(unwrapApiResponseData(result.error?.data)?.code)) return result;
  if (path === '/profile/password' && result.error?.status === 401 && unwrapApiResponseData(result.error.data)?.message === 'Current password is incorrect') return result;
  if (result.error?.status !== 401 || publicEndpoints.has(api.endpoint) || reauthExcludedPaths.has(path)) return result;

  // A pending request from another company or member must not end the session that replaced it.
  if (pinSession(api) === session) clearExpiredSession(api);
  return result;
}

export const baseApi = createApi({
  reducerPath: 'baseApi',
  baseQuery: baseQueryWithSession,
  tagTypes: ['Notifications', 'AuthOnboardingDocuments', 'AuthOnboardingTrucks', 'AuthOnboardingBank', 'AuthOnboardingSecurity', 'AuthOnboardingStatus', 'AuthDirectorVerification', 'CompanyDashboard'],
  endpoints: () => ({}),
});
