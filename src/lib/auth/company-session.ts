import 'server-only';
import { cache } from 'react';
import { companySession, type CompanyAccess, type CompanyProfile } from '../../store/features/auth/authSession';
import type { ActionFailure, AuthTokens, CompanySessionData } from '../../types/auth';
import { callBackend, failureOf, isRecord, unwrapData, type BackendReply } from './backend';
import { getAccessToken } from './session';

// Turns tokens into a confirmed company session: the profile says it is a trucking company and
// /team/me says who is signed in (the owner or a team member). Runs on the Next.js server only.

const get = (path: string, token: string): Promise<BackendReply> => callBackend(path, { method: 'GET', token });
const userOf = (reply: BackendReply): CompanyProfile | null => {
  const user = isRecord(unwrapData(reply.json)) ? (unwrapData(reply.json) as Record<string, unknown>).user : null;
  return isRecord(user) && typeof user.id === 'string' ? (user as unknown as CompanyProfile) : null;
};

export type BuiltSession =
  | { ok: true; tokens: AuthTokens; session: CompanySessionData }
  | { ok: false; failure: ActionFailure };

const failed = (message: string): BuiltSession => ({ ok: false, failure: { status: 502, message } });

/**
 * The login answer (tokens and user) becomes a company session. Nothing is saved here:
 * the caller saves the cookies only when the session is confirmed.
 * `resume`: an interrupted company signup is continued (the account has no trucker type yet).
 */
export async function buildSession(data: unknown, resume: boolean): Promise<BuiltSession> {
  if (
    !isRecord(data) ||
    typeof data.accessToken !== 'string' || !data.accessToken.trim() ||
    typeof data.refreshToken !== 'string' || !data.refreshToken.trim() ||
    !isRecord(data.user) || typeof data.user.id !== 'string' || !data.user.id
  ) {
    return failed('The API did not return a complete session. Please sign in again.');
  }
  const token = data.accessToken;
  const login = data.user as { id: string; actualUserId?: unknown };

  let profileReply = await get('/profile', token);
  if (!profileReply.ok) return { ok: false, failure: failureOf(profileReply) };
  let user = userOf(profileReply);

  // Resume an interrupted company signup without recreating the account. Never change an
  // existing INDIVIDUAL account or a team member's account type.
  if (resume && !login.actualUserId && user?.id === login.id && user.role === 'TRUCKER'
    && user.truckerType === null && user.onboarding?.complete === false) {
    const selected = await callBackend('/auth/register/trucker-type', { body: { truckerType: 'COMPANY' }, token });
    if (!selected.ok) return { ok: false, failure: failureOf(selected) };
    profileReply = await get('/profile', token);
    if (!profileReply.ok) return { ok: false, failure: failureOf(profileReply) };
    user = userOf(profileReply);
  }

  const accessReply = await get('/team/me', token);
  if (!accessReply.ok) return { ok: false, failure: failureOf(accessReply) };

  try {
    const session = companySession({ id: login.id }, user, unwrapData(accessReply.json) as CompanyAccess | null);
    return { ok: true, tokens: { accessToken: data.accessToken, refreshToken: data.refreshToken }, session };
  } catch (error) {
    return failed(error instanceof Error ? error.message : 'Could not open your company session.');
  }
}

/**
 * The signed-in company for the page that is rendering, or null. proxy.ts renewed the token before this runs.
 * Cached for one request, so the layout and a page can both ask without calling the backend twice.
 */
export const getCompanyAccount = cache(async (): Promise<CompanySessionData | null> => {
  const token = await getAccessToken();
  if (!token) return null;
  const [profileReply, accessReply] = await Promise.all([get('/profile', token), get('/team/me', token)]);
  if (!profileReply.ok || !accessReply.ok) return null;
  const user = userOf(profileReply);
  if (!user) return null;
  try {
    return companySession({ id: user.id }, user, unwrapData(accessReply.json) as CompanyAccess | null);
  } catch {
    return null;
  }
});
