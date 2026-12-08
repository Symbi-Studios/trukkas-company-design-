'use client';

import React from 'react';
import { Provider } from 'react-redux';
import { makeStore } from './store';
import { setCredentials } from './features/auth/authSlice';
import { SessionSync } from './features/auth/SessionSync';
import type { CompanySessionData } from '../types/auth';

// The Next.js server reads the signed-in company (from the httpOnly cookie) and hands it to the
// browser here. The browser never holds a token and keeps nothing in localStorage: the old
// AuthRefreshManager and authStorage are gone, because token renewal now happens on the server.
export function StoreProvider({ initialAuth, children }: { initialAuth: CompanySessionData | null; children: React.ReactNode }) {
  const [store] = React.useState(() => {
    const created = makeStore();
    if (initialAuth) created.dispatch(setCredentials(initialAuth));
    return created;
  });
  return <Provider store={store}><SessionSync />{children}</Provider>;
}
