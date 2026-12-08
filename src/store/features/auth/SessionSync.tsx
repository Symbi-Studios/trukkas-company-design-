'use client';

import React from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';

const CHANNEL = 'trukkas-company-session';

/**
 * Keeps open tabs on the same session. The session lives in a shared httpOnly
 * cookie, so signing in, signing out or switching company in one tab changes
 * what every other tab's requests act on. When this tab's signed-in identity
 * changes it tells the others (ids only, nothing is stored); a tab showing a
 * different identity reloads so it never shows or edits the wrong company.
 */
export function SessionSync() {
  const identity = useSelector((state: RootState) => {
    const { account, activeCompanyId } = state.auth;
    return account?.id ? JSON.stringify([account.id, account.actualUserId ?? null, activeCompanyId ?? null]) : null;
  });
  const current = React.useRef(identity);
  const channel = React.useRef<BroadcastChannel | null>(null);

  React.useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const bc = new BroadcastChannel(CHANNEL);
    channel.current = bc;
    bc.onmessage = (event) => {
      const next = typeof event.data?.identity === 'string' || event.data?.identity === null ? event.data.identity : undefined;
      if (next !== undefined && next !== current.current) window.location.reload();
    };
    return () => { bc.close(); channel.current = null; };
  }, []);

  React.useEffect(() => {
    if (identity === current.current) return;
    current.current = identity;
    channel.current?.postMessage({ identity });
  }, [identity]);

  return null;
}
