'use client';

import React from 'react';
import { useDispatch, useStore } from 'react-redux';
import { Banner, Button, EmptyState } from '../ds';
import { baseApi } from '../store/api/baseApi';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import type { AppDispatch, RootState } from '../store/store';

/** Refetches every request that failed, so one "Try again" covers whatever on the page didn't load. */
export function useRetryFailed() {
  const store = useStore<RootState>();
  const dispatch = useDispatch<AppDispatch>();
  return React.useCallback(() => {
    const queries = store.getState()[baseApi.reducerPath].queries;
    Object.values(queries).forEach((query) => {
      if (query?.status !== 'rejected' || !query.endpointName) return;
      const endpoint = (baseApi.endpoints as Record<string, { initiate: (arg: unknown, options: object) => unknown }>)[query.endpointName];
      if (endpoint) dispatch(endpoint.initiate(query.originalArgs, { forceRefetch: true, subscribe: false }) as never);
    });
  }, [store, dispatch]);
}

/**
 * The failed-load state: says what didn't load, why (in plain words), and offers Try again.
 * Pass `onRetry` (usually the query's `refetch`) to retry just that request; without it,
 * every failed request on the page is retried.
 */
export function LoadError({ error, what, icon = 'cloud-off', onRetry, compact = false }: {
  error: unknown; what?: string; icon?: string; onRetry?: () => void; compact?: boolean;
}) {
  const retryFailed = useRetryFailed();
  const [busy, setBusy] = React.useState(false);
  function retry() {
    setBusy(true);
    (onRetry ?? retryFailed)();
    window.setTimeout(() => setBusy(false), 800);
  }
  return (
    <EmptyState icon={icon} style={compact ? { padding: '20px 16px' } : undefined}
      title={what ? `Couldn’t load ${what}` : 'Couldn’t load this'}
      description={getApiErrorMessage(error)}
      action={<Button size="sm" variant="outline" icon="refresh-cw" disabled={busy} onClick={retry}>Try again</Button>} />
  );
}

/**
 * A page-wide problem (a failed load or a failed action) shown as the alert bar under the top bar,
 * never in the page subtitle. Load failures get Try again; action failures can be dismissed.
 */
export function PageError({ error, title, onRetry, onClose }: {
  error: unknown; title?: string; onRetry?: () => void; onClose?: () => void;
}) {
  const retryFailed = useRetryFailed();
  if (!error) return null;
  return (
    <Banner page tone="danger" title={title} onClose={onClose}
      action={onClose ? undefined : <Button size="sm" variant="outline" icon="refresh-cw" onClick={onRetry ?? retryFailed}>Try again</Button>}>
      {getApiErrorMessage(error)}
    </Banner>
  );
}
