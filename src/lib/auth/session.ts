import 'server-only';
import { cookies } from 'next/headers';
import type { AuthTokens } from '../../types/auth';
import { ACCESS_COOKIE, dropSessionCookies, writeSessionCookies } from './cookies';

// Runs on the Next.js server only. Reading is fine anywhere on the server.
// saveSession / clearSessionCookies WRITE cookies, so call them only from a
// server action or a route handler (never while a page is rendering).

export async function getAccessToken(): Promise<string | null> {
  return (await cookies()).get(ACCESS_COOKIE)?.value ?? null;
}

export async function saveSession(tokens: AuthTokens): Promise<void> {
  writeSessionCookies(await cookies(), tokens);
}

export async function clearSessionCookies(): Promise<void> {
  dropSessionCookies(await cookies());
}
