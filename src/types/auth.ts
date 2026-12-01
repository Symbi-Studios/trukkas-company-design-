import type { CompanyAccount } from '../store/features/auth/authSlice';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

/** What the browser keeps after sign-in. It never contains a token: those live in httpOnly cookies. */
export interface CompanySessionData {
  account: CompanyAccount;
  activeCompanyId: string;
}

// The second step of a sign-in when the account has two-factor on.
export interface TwoFactorChallenge {
  id: string;
  method: 'sms' | 'app';
  maskedPhone: string | null;
  codeSent: boolean | null;
  expiresAt: string;
  purpose: 'companyLogin' | 'addCompanyAccount';
}

/** A failed server action. `body` is the backend's own error body when there was one. */
export interface ActionFailure {
  /** HTTP status. 0 means the backend could not be reached. */
  status: number;
  message: string;
  body?: unknown;
}

export type AuthActionResult =
  | { ok: true; kind: 'session'; session: CompanySessionData }
  | { ok: true; kind: 'twoFactor'; challenge: TwoFactorChallenge }
  | { ok: true; kind: 'companyAccountRequired'; availableRoles: string[] }
  | ({ ok: false } & ActionFailure);
