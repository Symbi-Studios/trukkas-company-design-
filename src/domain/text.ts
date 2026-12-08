// Small text helpers for values the API may leave out. A missing part never renders as "—":
// these return null so the caller can drop the phrase, or the UI can show "Not available".

/** "3 of 5" (or "3/5" with sep "/"); null when either side is missing. */
export function fraction(part: unknown, whole: unknown, sep = ' of ') {
  return part == null || whole == null || part === '—' || whole === '—' ? null : `${part}${sep}${whole}`;
}

/** `fn(value)` when the value is present, otherwise null. */
export function when<T>(value: T | null | undefined, fn: (value: T) => string) {
  return value == null || (value as unknown) === '—' || (value as unknown) === '' ? null : fn(value);
}
