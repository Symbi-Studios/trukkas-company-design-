// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
import { baseApi, unwrapApiResponseData } from '../../api/baseApi';
import { addCompanyAccountAction, loginAction, logoutAction, redeemInviteAction, signUpAction, verifyTwoFactorAction } from '../../../lib/auth/actions';
import { setCredentials } from './authSlice';
import { companyFormBody, companyFormView, registrationTermsConsent } from './onboardingContracts';
import { otpMetadata } from '../../api/otpContracts';

const post = (url, body) => ({ url, method: 'POST', body });
const unavailable = (message) => ({ error: { status: 'CUSTOM_ERROR', error: message } });
const timestamp = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const safeCount = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;

function confirmedMessage(response, failureMessage) {
  const data = unwrapApiResponseData(response);
  return typeof data?.message === 'string' && data.message.trim()
    ? { data: { confirmed: true } } : unavailable(failureMessage);
}

function otpFailure(result) {
  const data = unwrapApiResponseData(result.error?.data);
  return { ...result, error: { ...result.error, remainingAttempts: safeCount(data?.remainingAttempts) } };
}

function registrationOtp(response) {
  const data = unwrapApiResponseData(response);
  const otp = data?.otp;
  const expiresAt = timestamp(otp?.expiresAt);
  const resendAvailableAt = timestamp(otp?.resendAvailableAt);
  const sessionExpiresAt = timestamp(data?.sessionExpiresAt);
  const remainingResends = safeCount(otp?.remainingResends);
  const remainingAttempts = safeCount(otp?.remainingAttempts);
  if (typeof data?.sessionToken !== 'string' || !data.sessionToken.trim()
    || otp?.length !== 6
    || expiresAt === null || resendAvailableAt === null || sessionExpiresAt === null
    || !Number.isSafeInteger(otp?.retryAfterSeconds) || otp.retryAfterSeconds < 0
    || remainingResends === null || remainingAttempts === null
    || expiresAt <= Date.now() || sessionExpiresAt <= Date.now() || resendAvailableAt > expiresAt) {
    return unavailable('The API did not return valid OTP expiry, resend, and attempt details. Request a new code.');
  }
  return { data: {
    sessionToken: data.sessionToken, sessionExpiresAt,
    otp: { length: otp.length, expiresAt, resendAvailableAt, retryAfterSeconds: otp.retryAfterSeconds,
      remainingResends, remainingAttempts },
  } };
}

function resentOtp(response) {
  const data = unwrapApiResponseData(response);
  const otp = data?.otp;
  const expiresAt = timestamp(otp?.expiresAt);
  const resendAvailableAt = timestamp(otp?.resendAvailableAt);
  const remainingResends = safeCount(otp?.remainingResends);
  const remainingAttempts = safeCount(otp?.remainingAttempts);
  if (otp?.length !== 6
    || expiresAt === null || resendAvailableAt === null
    || !Number.isSafeInteger(otp?.retryAfterSeconds) || otp.retryAfterSeconds < 0
    || remainingResends === null || remainingAttempts === null
    || expiresAt <= Date.now() || resendAvailableAt > expiresAt) {
    return unavailable('The API did not return valid OTP expiry, resend, and attempt details. Request a new code.');
  }
  return { data: { otp: { length: otp.length, expiresAt, resendAvailableAt, retryAfterSeconds: otp.retryAfterSeconds,
    remainingResends, remainingAttempts } } };
}

export const authFailureCode = (error) => error?.data?.code ?? unwrapApiResponseData(error?.data)?.code;
const existingRegistration = (result) => authFailureCode(result.error) === 'EMAIL_ALREADY_REGISTERED'
  ? { data: { companyAccountRequired: true } } : result;

// The sign-in steps run on the Next.js server (lib/auth/actions.ts) and set the cookies there.
// This turns their answer into what the screens already expect from these mutations.
// A server failure with the backend's own body keeps that body, so the screens still read error.data.code.
function fromAction(result) {
  if (!result.ok) {
    return result.body !== undefined
      ? { error: { status: result.status, data: result.body } }
      : unavailable(result.message);
  }
  if (result.kind === 'session') return { data: { account: result.session.account, activeCompanyId: result.session.activeCompanyId } };
  if (result.kind === 'twoFactor') return { data: { twoFactorRequired: true, challenge: result.challenge } };
  return { data: { companyAccountRequired: true, availableRoles: result.availableRoles } };
}

function onboardingAccount(user, companyId, companyProfile) {
  if (!companyId || user?.id !== companyId || user.role !== 'TRUCKER' || user.truckerType !== 'COMPANY'
    || typeof user.onboarding?.complete !== 'boolean'
    || (user.onboarding.complete === false && (typeof user.onboarding.nextStep !== 'string' || !user.onboarding.nextStep.trim()))) {
    throw new Error('The API could not confirm your company registration progress. Please try again.');
  }
  return {
    companyName: typeof user.businessName === 'string' && user.businessName.trim() ? user.businessName : '—',
    cacNumber: typeof user.cacNumber === 'string' ? user.cacNumber : null,
    businessAddress: typeof user.businessAddress === 'string' ? user.businessAddress : null,
    businessType: typeof user.businessType === 'string' ? user.businessType : null,
    phoneVerified: typeof user.phoneVerified === 'boolean' ? user.phoneVerified : null,
    kycStatus: typeof user.kycStatus === 'string' ? user.kycStatus : null,
    kycRejectionReason: typeof user.kyc?.rejectionReason === 'string' && user.kyc.rejectionReason.trim() ? user.kyc.rejectionReason.trim() : null,
    registrationTermsConsent: registrationTermsConsent(user),
    onboardingCompany: companyFormView(user, companyProfile),
    onboardingStep: user.onboarding.nextStep ?? null,
    onboardingComplete: user.onboarding.complete,
  };
}

async function storeSession(_arg, { dispatch, getState, queryFulfilled }) {
  const previousAccount = getState().auth.account;
  try {
    const { data } = await queryFulfilled;
    if (getState().auth.account !== previousAccount) return;
    if (!data?.account || !data.activeCompanyId) return;
    dispatch(setCredentials({ account: data.account, activeCompanyId: data.activeCompanyId }));
    // Cached company data and permissions belong to the previous session.
    dispatch(baseApi.util.resetApiState());
  } catch {
    // The form owns the request error; never create a partial local session.
  }
}

function companyRequestAccount(api) {
  const { account, activeCompanyId } = api.getState().auth;
  return account?.id && account.id === activeCompanyId && account.apiRole === 'TRUCKER' && account.truckerType === 'COMPANY' ? account : null;
}

const changedSession = () => unavailable('Your company session changed while this request was running. Please reload before continuing.');

function companyOnboardingQuery(api, baseQuery) {
  const identity = () => {
    const { account, activeCompanyId } = api.getState().auth;
    return JSON.stringify([account?.id, account?.actualUserId, activeCompanyId]);
  };
  const company = identity();
  return async (args) => {
    if (api.signal.aborted) return unavailable('The registration request was cancelled.');
    if (!companyRequestAccount(api) || identity() !== company) return changedSession();
    const result = await baseQuery(args);
    return identity() === company ? result : changedSession();
  };
}

async function syncOnboardingAccount(_arg, { dispatch, getState, queryFulfilled }) {
  const account = getState().auth.account;
  try {
    const { data } = await queryFulfilled;
    if (!account || getState().auth.account !== account) return;
    dispatch(setCredentials({ account: { ...account, ...data } }));
  } catch {
    // The form owns the error. Only confirmed responses update registration progress.
  }
}

export const authApi = baseApi.injectEndpoints({
  overrideExisting: process.env.NODE_ENV === 'development',
  endpoints: (builder) => ({
    loginAccount: builder.mutation({
      async queryFn({ email, password }) {
        return fromAction(await loginAction({ email, password }));
      },
      onQueryStarted: storeSession,
    }),
    verifyTwoFactorLogin: builder.mutation({
      async queryFn(values) {
        return fromAction(await verifyTwoFactorAction(values));
      },
      onQueryStarted: storeSession,
    }),
    resendTwoFactorLoginCode: builder.mutation({
      async queryFn({ challengeId }, _api, _options, baseQuery) {
        if (typeof challengeId !== 'string' || !challengeId.trim()) return unavailable('Sign in again to request a new code.');
        const result = await baseQuery(post('/auth/2fa/resend', { challengeId }));
        if (result.error) return result;
        const data = unwrapApiResponseData(result.data);
        return typeof data?.maskedPhone === 'string' && timestamp(data.codeExpiresAt) !== null && Number.isFinite(data.resendAfterSeconds) && data.resendAfterSeconds >= 0
          ? { data: { maskedPhone: data.maskedPhone, resendAfterSeconds: data.resendAfterSeconds } }
          : unavailable('We couldn’t confirm that a code was sent. Please check before trying again.');
      },
    }),
    addCompanyAccount: builder.mutation({
      async queryFn(values) {
        return fromAction(await addCompanyAccountAction(values));
      },
      onQueryStarted: storeSession,
    }),
    checkAccountEmail: builder.mutation({
      query: ({ email }) => post('/auth/check-email', { email: email.trim() }),
      transformResponse: unwrapApiResponseData,
    }),
    startAccountRegistration: builder.mutation({
      async queryFn({ phone }, _api, _options, baseQuery) {
        const number = typeof phone === 'string' ? phone.replace(/\s/g, '') : '';
        if (!/^\+234\d{10}$/.test(number)) return unavailable('Enter a valid Nigerian mobile number.');
        const checked = await baseQuery(post('/auth/check-phone', { phone: number }));
        if (checked.error) return existingRegistration(checked);
        const available = unwrapApiResponseData(checked.data)?.available;
        if (available === false) return unavailable('This phone number is already registered. Sign in to its existing account or use a different number.');
        if (available !== true) return unavailable('Phone availability could not be confirmed. Try again.');
        const result = await baseQuery(post('/auth/register/init', { phone: number, countryCode: '+234', role: 'TRUCKER' }));
        return result.error ? existingRegistration(result) : registrationOtp(result.data);
      },
    }),
    resendAccountCode: builder.mutation({
      async queryFn({ sessionToken }, _api, _options, baseQuery) {
        if (typeof sessionToken !== 'string' || !sessionToken.trim()) return unavailable('Start phone verification again to request a new code.');
        const result = await baseQuery(post('/auth/resend-otp', { sessionToken }));
        return result.error ? result : resentOtp(result.data);
      },
    }),
    verifyAccountPhone: builder.mutation({
      async queryFn({ sessionToken, code }, _api, _options, baseQuery) {
        if (typeof sessionToken !== 'string' || !sessionToken.trim() || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
          return unavailable('Enter the six-digit code from your phone.');
        }
        const result = await baseQuery(post('/auth/register/verify-otp', { sessionToken, code }));
        return result.error ? otpFailure(result) : confirmedMessage(result.data, 'The API did not confirm phone verification. Try again.');
      },
    }),
    signUpAccount: builder.mutation({
      async queryFn(values) {
        return fromAction(await signUpAction(values));
      },
      onQueryStarted: storeSession,
    }),
    saveOnboardingCompany: builder.mutation({
      async queryFn(form, api, _options, baseQuery) {
        const account = companyRequestAccount(api);
        if (!account) return unavailable('Sign in with your company account to save registration details.');
        baseQuery = companyOnboardingQuery(api, baseQuery);
        let body;
        try { body = companyFormBody(form); }
        catch (error) { return unavailable(error.message); }
        if (typeof form.entity !== 'string' || !form.entity.trim()) return unavailable('Choose a business type.');
        const details = await baseQuery({ url: '/profile', method: 'PATCH', body: {
          businessType: form.entity, directorName: form.directorName.trim(),
          directorDateOfBirth: form.directorDob, ...(form.role?.trim() ? { directorRole: form.role.trim() } : {}),
        } });
        if (details.error) return details;
        if (api.getState().auth.account !== account) return changedSession();
        const result = await baseQuery(post('/auth/register/company-profile', body));
        if (result.error) return result;
        if (api.getState().auth.account !== account) return changedSession();
        const data = unwrapApiResponseData(result.data);
        const resultProfile = await baseQuery('/profile');
        if (resultProfile.error) return unavailable('Company details were saved, but the updated profile could not be loaded. Sign in again to resume setup.');
        if (api.getState().auth.account !== account) return changedSession();
        const user = unwrapApiResponseData(resultProfile.data)?.user;
        try { return { data: onboardingAccount(user, account.id, data?.companyProfile) }; }
        catch (error) { return unavailable(error.message); }
      },
      onQueryStarted: syncOnboardingAccount,
      invalidatesTags: (_data, error) => error ? [] : ['AuthDirectorVerification'],
    }),
    retryCompanyVerification: builder.mutation({
      async queryFn(_arg, api, _options, baseQuery) {
        const account = companyRequestAccount(api);
        if (!account) return unavailable('Sign in with your company account to retry business verification.');
        baseQuery = companyOnboardingQuery(api, baseQuery);
        const current = await baseQuery('/profile');
        if (current.error) return current;
        if (api.getState().auth.account !== account) return changedSession();
        const user = unwrapApiResponseData(current.data)?.user;
        if (user?.id !== account.id || user.role !== 'TRUCKER' || user.truckerType !== 'COMPANY') return unavailable('The API did not confirm this company profile.');
        if (user.kycStatus !== 'REJECTED') return unavailable('Company verification can only be retried after a rejection.');
        if (![user.businessName, user.cacNumber, user.businessAddress].every((value) => typeof value === 'string' && value.trim())) return unavailable('Save the company name, RC/BN number and business address before retrying.');
        const submitted = await baseQuery(post('/auth/register/verify-business'));
        if (submitted.error) return submitted;
        const response = unwrapApiResponseData(submitted.data);
        if (response?.kycStatus !== 'IN_REVIEW') return unavailable('The API did not confirm that the company verification was resubmitted.');
        const readback = await baseQuery('/profile');
        if (readback.error) return unavailable('The retry was submitted, but the company status could not be reloaded. Refresh the page before trying again.');
        if (api.getState().auth.account !== account) return changedSession();
        try {
          const progress = onboardingAccount(unwrapApiResponseData(readback.data)?.user, account.id);
          return progress.kycStatus === 'IN_REVIEW' ? { data: progress } : unavailable('The API did not confirm the updated company verification status.');
        } catch (error) { return unavailable(error.message); }
      },
      onQueryStarted: syncOnboardingAccount,
      invalidatesTags: (_data, error) => error ? [] : ['AuthOnboardingStatus', 'CompanyDashboard'],
    }),
    getOnboardingStatus: builder.query({
      async queryFn(_arg, api, _options, baseQuery) {
        const account = companyRequestAccount(api);
        if (!account) return unavailable('Sign in with your company account to resume registration.');
        baseQuery = companyOnboardingQuery(api, baseQuery);
        const result = await baseQuery('/profile');
        if (result.error) return result;
        if (api.getState().auth.account !== account) return changedSession();
        try { return { data: onboardingAccount(unwrapApiResponseData(result.data)?.user, account.id) }; }
        catch (error) { return unavailable(error.message); }
      },
      onQueryStarted: syncOnboardingAccount,
      providesTags: ['AuthOnboardingStatus'],
    }),
    finishCompanyOnboarding: builder.mutation({
      async queryFn({ acceptedTerms } = {}, api, _options, baseQuery) {
        const account = companyRequestAccount(api);
        if (!account) return unavailable('Sign in with your company account to finish registration.');
        baseQuery = companyOnboardingQuery(api, baseQuery);
        const profile = await baseQuery('/profile');
        if (profile.error) return profile;
        if (api.getState().auth.account !== account) return changedSession();
        const user = unwrapApiResponseData(profile.data)?.user;
        let progress;
        try { progress = onboardingAccount(user, account.id); }
        catch (error) { return unavailable(error.message); }
        // Companies may submit after their profile even when trucks were skipped.
        if (!['ADD_TRUCKS', 'SUBMIT_FOR_REVIEW'].includes(user.onboarding?.nextStep)) {
          return { data: progress };
        }
        const submitted = await baseQuery(post('/auth/register/submit', acceptedTerms === true ? { acceptedTerms: true } : undefined));
        if (submitted.error) return submitted;
        if (api.getState().auth.account !== account) return changedSession();
        const data = unwrapApiResponseData(submitted.data);
        return data?.status === 'PENDING_REVIEW'
          ? { data: { ...progress, onboardingStep: 'AWAITING_REVIEW', onboardingComplete: false } }
          : unavailable('The API did not confirm submission for review.');
      },
      onQueryStarted: syncOnboardingAccount,
    }),
    logoutAccount: builder.mutation({
      // The cookies are cleared on the Next.js server whatever the backend says.
      async queryFn() {
        const { serverConfirmed } = await logoutAction();
        return serverConfirmed ? { data: { confirmed: true } } : unavailable('The API did not confirm server logout.');
      },
    }),
    acceptAccountInvite: builder.mutation({
      async queryFn({ email, code, newPassword }, _api, _options, baseQuery) {
        if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())
          || typeof code !== 'string' || code.trim().length !== 8
          || typeof newPassword !== 'string' || newPassword.length < 8) {
          return unavailable('Enter your invited email, eight-character invite code, and a password with at least eight characters.');
        }
        const result = await baseQuery(post('/auth/invite/accept', { email: email.trim(), code: code.trim(), newPassword }));
        return result.error ? result : confirmedMessage(result.data, 'The API did not confirm account activation. Try signing in before using the code again.');
      },
    }),
    redeemCompanyInvite: builder.mutation({
      async queryFn(values) {
        return fromAction(await redeemInviteAction(values));
      },
      onQueryStarted: storeSession,
    }),
    forgotAccountPassword: builder.mutation({
      async queryFn({ email }, _api, _options, baseQuery) {
        if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) return unavailable('Enter your registered email address.');
        const result = await baseQuery(post('/auth/forgot-password', { email: email.trim() }));
        if (result.error) return result;
        const confirmed = confirmedMessage(result.data, 'The API did not confirm the password reset request. Try again.');
        if (confirmed.error) return confirmed;
        const source = unwrapApiResponseData(result.data);
        const otp = otpMetadata(source?.otp);
        if (source?.otp != null && !otp) return unavailable('The API did not return valid password recovery code expiry and resend details.');
        // A generic response must not reveal whether the email is registered.
        return { data: { ...confirmed.data, email: email.trim().toLowerCase(), otp } };
      },
    }),
    resetAccountPassword: builder.mutation({
      async queryFn({ email, token, newPassword }, api, _options, baseQuery) {
        if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())
          || typeof token !== 'string' || !/^\d{6}$/.test(token.trim())
          || typeof newPassword !== 'string' || newPassword.length < 8) {
          return unavailable('Enter your email, six-digit reset code, and a password with at least eight characters.');
        }
        const recovery = authApi.endpoints.forgotAccountPassword.select('password-recovery')(api.getState()).data;
        if (recovery?.email === email.trim().toLowerCase() && recovery.otp?.expiresAt <= Date.now()) return unavailable('This reset code has expired. Request a new code.');
        if (recovery?.email === email.trim().toLowerCase() && recovery.otp?.remainingAttempts === 0) return unavailable('No verification attempts remain. Request a new code.');
        const result = await baseQuery(post('/auth/reset-password', { email: email.trim(), otp: token.trim(), newPassword }));
        return result.error ? otpFailure(result) : confirmedMessage(result.data, 'The API did not confirm the password reset. Try signing in before requesting another code.');
      },
    }),
  }),
});

export const {
  useLoginAccountMutation, useVerifyTwoFactorLoginMutation, useResendTwoFactorLoginCodeMutation, useAddCompanyAccountMutation, useCheckAccountEmailMutation,
  useStartAccountRegistrationMutation, useResendAccountCodeMutation, useVerifyAccountPhoneMutation,
  useSignUpAccountMutation, useSaveOnboardingCompanyMutation, useFinishCompanyOnboardingMutation,
  useLazyGetOnboardingStatusQuery, useRetryCompanyVerificationMutation,
  useLogoutAccountMutation, useForgotAccountPasswordMutation, useResetAccountPasswordMutation,
  useAcceptAccountInviteMutation, useRedeemCompanyInviteMutation,
} = authApi;
