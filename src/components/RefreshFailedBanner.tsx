import { Banner, Button } from '../ds';

/**
 * Shown above a detail page when a background refresh fails but the last
 * loaded details are still on screen. Open dialogs and typed text stay put.
 */
export function RefreshFailedBanner({ error, onRetry, retrying = false }: { error: unknown; onRetry: () => void; retrying?: boolean }) {
  if (!error) return null;
  return (
    <Banner tone="warning" title="Couldn’t refresh"
      action={<Button size="sm" variant="outline" icon="refresh-cw" disabled={retrying} onClick={onRetry}>{retrying ? 'Retrying…' : 'Retry'}</Button>}>
      Showing the last loaded details. They may be out of date.
    </Banner>
  );
}
