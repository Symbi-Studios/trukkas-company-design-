// Amounts sent to the API must be expressible in whole kobo.
export function validMoneyAmount(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  const input = String(value).trim();
  return /^\d+(?:\.\d{1,2})?$/.test(input) && Number.isFinite(Number(input));
}

/** Exact naira amount with kobo: ₦1,530,000.00. */
export function formatNairaAmount(value: unknown) {
  if (!(typeof value === 'number' || (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()))) || !Number.isFinite(Number(value))) return '—';
  const amount = Number(value);
  return (amount < 0 ? '-' : '') + '₦' + Math.abs(amount).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Short money for stat cards: ₦850, ₦750k, ₦750.6k, ₦1.53m, ₦1.2b. Pair with the full amount in a tooltip. */
export function formatNairaShort(value: unknown) {
  const n = Number(value);
  if (value == null || value === '' || typeof value === 'boolean' || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  const units: Array<[number, string]> = [[1e3, 'k'], [1e6, 'm'], [1e9, 'b'], [1e12, 't']];
  for (let i = units.length - 1; i >= 0; i -= 1) {
    const [size, suffix] = units[i];
    if (abs < size) continue;
    // Thousands keep one decimal (₦530.7k); millions and up keep two (₦1.53m).
    const places = size === 1e3 ? 10 : 100;
    const rounded = Math.round((abs / size) * places) / places;
    // 999,960 rounds to "1000k"; show it as the next unit up instead.
    if (rounded >= 1000 && units[i + 1]) return `${sign}₦1${units[i + 1][1]}`;
    return `${sign}₦${String(rounded)}${suffix}`;
  }
  return `${sign}₦${abs.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
}

/** Reads "₦1,530,000.00" / "-₦500" / "NGN 20,000" back into a number; null for anything else. */
export function parseNairaText(text: unknown) {
  if (typeof text !== 'string') return null;
  const clean = text.replace(/[\s  ]/g, '').replace(/−/g, '-');
  const match = clean.match(/^([+-])?(?:₦|NGN)([+-])?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?$/i);
  if (!match || (match[1] && match[2])) return null;
  const n = Number(match[3].replace(/,/g, '') + (match[4] || ''));
  return Number.isFinite(n) ? ((match[1] || match[2]) === '-' ? -n : n) : null;
}
