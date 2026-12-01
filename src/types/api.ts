// What every server-side backend call gives back. No exceptions to catch: check `ok`.
export interface ApiError {
  /** HTTP status. 0 means the backend could not be reached. */
  status: number;
  /** The backend's error code, for example "ACCOUNT_ROLE_EXISTS". */
  code?: string;
  /** Safe to show to the person as it is. */
  message: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };
