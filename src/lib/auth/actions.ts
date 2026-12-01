'use server';

import { isAdultDate } from '../../store/features/auth/onboardingContracts';
import type { ActionFailure, AuthActionResult, TwoFactorChallenge } from '../../types/auth';
import { callBackend, failureCode, failureOf, isRecord, unwrapData } from './backend';
import { buildSession, type BuiltSession } from './company-session';
import { clearSessionCookies, getAccessToken, saveSession } from './session';

// These run on the Next.js server. The screen sends the form; the tokens that come back from the
// backend go straight into httpOnly cookies and are never sent to the browser.
// Everything that arrives here comes from the browser, so it is checked again.

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const EMAIL = /^\S+@\S+\.\S+$/;

const fail = (status: number, message: string): AuthActionResult => ({ ok: false, status, message });
const failWith = (failure: ActionFailure): AuthActionResult => ({ ok: false, ...failure });
const timestamp = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value))
    ? Date.parse(value)
    : null;

/** The cookies are saved only once the company session is confirmed. */
async function commit(built: BuiltSession): Promise<AuthActionResult> {
  if (!built.ok) return failWith(built.failure);
  await saveSession(built.tokens);
  return { ok: true, kind: 'session', session: built.session };
}

/** When the backend wants a second step, this is the challenge; otherwise null. */
function readChallenge(data: unknown, purpose: TwoFactorChallenge['purpose']): AuthActionResult | null {
  if (!isRecord(data) || data.twoFactorRequired !== true) return null;
  const challengeId = text(data.challengeId);
  const expiresAt = timestamp(data.expiresAt);
  if (!challengeId || !['TOTP', 'SMS'].includes(String(data.method)) || expiresAt === null || expiresAt <= Date.now()) {
    return fail(502, 'The API did not return a valid sign-in challenge. Please sign in again.');
  }
  return {
    ok: true,
    kind: 'twoFactor',
    challenge: {
      id: challengeId,
      method: data.method === 'SMS' ? 'sms' : 'app',
      maskedPhone: typeof data.maskedPhone === 'string' ? data.maskedPhone : null,
      codeSent: typeof data.codeSent === 'boolean' ? data.codeSent : null,
      expiresAt: String(data.expiresAt),
      purpose,
    },
  };
}

async function companyLoginResult(data: unknown): Promise<AuthActionResult> {
  return readChallenge(data, 'companyLogin') ?? commit(await buildSession(data, true));
}

function twoFactorBody(input: { challengeId?: string; code?: string; backupCode?: string }) {
  const challengeId = text(input.challengeId);
  if (!challengeId) return null;
  const backup = text(input.backupCode);
  if (backup && /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/i.test(backup)) {
    return { challengeId, backupCode: backup.replace(/-/g, '').toUpperCase().replace(/^(.{4})(.{4})$/, '$1-$2') };
  }
  const code = text(input.code);
  return code && /^\d{6}$/.test(code) ? { challengeId, code } : null;
}

const TWO_FACTOR_HELP = 'Enter a six-digit authenticator code or an eight-character backup code.';

export async function loginAction(input: { email: string; password: string }): Promise<AuthActionResult> {
  const email = text(input?.email);
  const password = typeof input?.password === 'string' ? input.password : '';
  if (!email || !password) return fail(400, 'Enter your email and password.');

  const reply = await callBackend('/auth/login', { body: { identifier: email, password, accountRole: 'TRUCKER' } });
  if (!reply.ok) {
    if (failureCode(reply.json) === 'NO_ACCOUNT_FOR_ROLE') {
      const roles = (unwrapData(reply.json) as { availableRoles?: unknown } | null)?.availableRoles;
      const availableRoles = Array.isArray(roles) ? roles.filter((role): role is string => role === 'FORWARDER' || role === 'DRIVER') : [];
      return { ok: true, kind: 'companyAccountRequired', availableRoles };
    }
    return failWith(failureOf(reply));
  }
  return companyLoginResult(unwrapData(reply.json));
}

export async function verifyTwoFactorAction(input: { challengeId: string; code?: string; backupCode?: string }): Promise<AuthActionResult> {
  const body = twoFactorBody(input);
  if (!body) return fail(400, TWO_FACTOR_HELP);
  const reply = await callBackend('/auth/2fa/verify', { body });
  if (!reply.ok) return failWith(failureOf(reply));
  return commit(await buildSession(unwrapData(reply.json), true));
}

// An existing forwarder or driver adds a trucking-company account. The existing account's tokens stay
// inside this function: only a confirmed company session ever reaches the cookies.
async function addCompanyFromSession(data: unknown, password: string, identifier: string): Promise<AuthActionResult> {
  const session = isRecord(data) ? data : {};
  const user = isRecord(session.user) ? session.user : {};
  if (user.role === 'TRUCKER') return companyLoginResult(data);
  const accessToken = text(session.accessToken);
  if (!['FORWARDER', 'DRIVER'].includes(String(user.role)) || !text(user.id) || !accessToken || !text(session.refreshToken)) {
    return fail(502, 'The API did not confirm your existing account. Please sign in again.');
  }
  const added = await callBackend('/auth/accounts', { body: { role: 'TRUCKER', password }, token: accessToken });
  if (!added.ok) {
    if (failureCode(added.json) === 'ACCOUNT_ROLE_EXISTS') {
      const login = await callBackend('/auth/login', { body: { identifier, password, accountRole: 'TRUCKER' } });
      return login.ok ? companyLoginResult(unwrapData(login.json)) : failWith(failureOf(login));
    }
    return failWith(failureOf(added));
  }
  const addedData = unwrapData(added.json);
  if (!isRecord(addedData) || !isRecord(addedData.user) || addedData.user.role !== 'TRUCKER') {
    return fail(502, 'The API did not confirm the new trucking account. Sign in to resume company setup.');
  }
  return companyLoginResult(addedData);
}

export async function addCompanyAccountAction(input: {
  email: string;
  password: string;
  challengeId?: string;
  challengePurpose?: TwoFactorChallenge['purpose'];
  code?: string;
  backupCode?: string;
}): Promise<AuthActionResult> {
  const identifier = text(input?.email);
  const password = typeof input?.password === 'string' ? input.password : '';
  if (!identifier || !EMAIL.test(identifier) || !password) return fail(400, 'Enter your existing Trukkas email and current password.');

  if (input.challengeId) {
    const body = twoFactorBody(input);
    if (!body) return fail(400, TWO_FACTOR_HELP);
    const verified = await callBackend('/auth/2fa/verify', { body });
    if (!verified.ok) return failWith(failureOf(verified));
    const data = unwrapData(verified.json);
    return input.challengePurpose === 'companyLogin' ? commit(await buildSession(data, true)) : addCompanyFromSession(data, password, identifier);
  }

  // a retry after a partial success resumes the account already created
  const company = await callBackend('/auth/login', { body: { identifier, password, accountRole: 'TRUCKER' } });
  if (company.ok) return companyLoginResult(unwrapData(company.json));
  if (failureCode(company.json) !== 'NO_ACCOUNT_FOR_ROLE') return failWith(failureOf(company));

  const roles = (unwrapData(company.json) as { availableRoles?: unknown } | null)?.availableRoles;
  let existing = await callBackend('/auth/login', { body: { identifier, password } });
  if (failureCode(existing.json) === 'ACCOUNT_SELECTION_REQUIRED') {
    // either existing role can authorize adding the missing company role
    const role = Array.isArray(roles) ? ['FORWARDER', 'DRIVER'].find((item) => roles.includes(item)) : null;
    if (!role) return failWith(failureOf(existing));
    existing = await callBackend('/auth/login', { body: { identifier, password, accountRole: role } });
  }
  if (!existing.ok) return failWith(failureOf(existing));
  const data = unwrapData(existing.json);
  return readChallenge(data, 'addCompanyAccount') ?? addCompanyFromSession(data, password, identifier);
}

export async function signUpAction(input: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  dateOfBirth: string;
  sessionToken: string;
  acceptedTerms: boolean;
}): Promise<AuthActionResult> {
  if (input?.acceptedTerms !== true) return fail(400, 'Accept the terms to continue.');
  const firstName = text(input.firstName);
  const lastName = text(input.lastName);
  const sessionToken = text(input.sessionToken);
  if (!firstName || !lastName || !text(input.dateOfBirth) || !sessionToken) {
    return fail(400, 'Enter your first and last name, date of birth, and verify your phone before creating an account.');
  }
  if (!isAdultDate(input.dateOfBirth)) return fail(400, 'You must be at least 18 years old to register.');
  const email = text(input.email);
  if (!email || !EMAIL.test(email) || typeof input.password !== 'string' || input.password.length < 8) {
    return fail(400, 'Enter a valid email and a password with at least 8 characters.');
  }

  const created = await callBackend('/auth/register/create-account', {
    body: {
      sessionToken, firstName, lastName, dateOfBirth: input.dateOfBirth,
      email: email.toLowerCase(), password: input.password, confirmPassword: input.password, acceptedTerms: true,
    },
  });
  if (!created.ok) {
    if (failureCode(created.json) === 'EMAIL_ALREADY_REGISTERED') return { ok: true, kind: 'companyAccountRequired', availableRoles: [] };
    return failWith(failureOf(created));
  }
  const data = unwrapData(created.json);
  if (!isRecord(data) || !text(data.accessToken) || !text(data.refreshToken) || !isRecord(data.user) || data.user.role !== 'TRUCKER') {
    return fail(502, 'The API did not return a trucking account session. Please sign in again.');
  }

  const selected = await callBackend('/auth/register/trucker-type', { body: { truckerType: 'COMPANY' }, token: String(data.accessToken) });
  if (!selected.ok) {
    return fail(502, 'Your account was created, but company setup could not be completed. Sign in to continue company setup; do not register again.');
  }
  const built = await buildSession(data, false);
  if (!built.ok) return failWith(built.failure);
  built.session.account = { ...built.session.account, registrationTermsConsent: true };
  return commit(built);
}

export async function redeemInviteAction(input: {
  code: string;
  firstName: string;
  lastName: string;
  phone: string;
  password: string;
}): Promise<AuthActionResult> {
  const number = typeof input?.phone === 'string' ? input.phone.replace(/[\s()-]/g, '') : '';
  const code = text(input?.code);
  const firstName = text(input?.firstName);
  const lastName = text(input?.lastName);
  if (!code || !firstName || !lastName || !/^(?:\+234|0)\d{10}$/.test(number) || typeof input.password !== 'string' || input.password.length < 8) {
    return fail(400, 'Enter your invite code, first and last name, Nigerian phone number, and a password with at least eight characters.');
  }
  const reply = await callBackend('/team/invites/redeem', {
    body: { code, firstName, lastName, phone: number, countryCode: '+234', password: input.password },
  });
  if (!reply.ok) return failWith(failureOf(reply));

  const data = unwrapData(reply.json);
  const memberId = isRecord(data) && isRecord(data.user) ? data.user.actualUserId : null;
  const built = await buildSession(data, false);
  if (!built.ok || built.session.account.isOwner !== false || typeof memberId !== 'string' || !memberId || built.session.account.actualUserId !== memberId) {
    return fail(502, 'Your invitation was redeemed, but your company session could not be opened. Sign in with your new password to continue; ask your company admin if access is still unavailable.');
  }
  return commit(built);
}

// The cookies are always cleared on this device, even when the backend cannot confirm the logout.
export async function logoutAction(): Promise<{ serverConfirmed: boolean }> {
  const token = await getAccessToken();
  let serverConfirmed = false;
  if (token) serverConfirmed = (await callBackend('/auth/logout', { token })).ok;
  await clearSessionCookies();
  return { serverConfirmed };
}
