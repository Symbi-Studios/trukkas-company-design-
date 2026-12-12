'use client';

import { useEffect } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { io } from 'socket.io-client';
import { getSocketTicketAction } from '../../../lib/realtime/actions';
import { baseApi } from '../../api/baseApi';
import { jobsApi } from '../jobs/jobsApi';
import { notificationsApi } from './notificationsApi';
import { showToast } from '../../../components/Toast';
import type { AppDispatch, AppStore, RootState } from '../../store';

// Public origin of the socket server (no path, no secret). The browser connects here directly,
// but it proves who it is with a one-time ticket from the Next.js server, never with a token.
const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? '';

// Used only when the socket cannot connect (for example the ticket endpoint is not live yet).
const POLL_MS = 30_000;

// Jobs and bids change the lists, the dashboard and the bell.
// assignment_deadline_warning comes 5 minutes before a won job's driver deadline; assignment_expired when it passed.
const JOB_EVENTS = ['job.new', 'job.bid_accepted', 'job.bid_declined', 'job.bid_expired', 'job.expired', 'job.unavailable', 'job.price_changed', 'job.status_changed', 'job.item_assignment', 'job.assignment_deadline_warning', 'job.assignment_expired', 'award.load_updated'];

interface AccountParts {
  companyId?: string;
  personId?: string;
  activeCompanyId: string | null;
}

const sessionKey = (parts: AccountParts) => JSON.stringify([parts.companyId, parts.personId, parts.activeCompanyId]);

/** One authenticated connection for the bell, the notification feeds and the job lists. */
export function NotificationLiveUpdates() {
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore() as AppStore;
  const companyId = useSelector((state: RootState) => state.auth.account?.id);
  const personId = useSelector((state: RootState) => state.auth.account?.actualUserId ?? state.auth.account?.id);
  const activeCompanyId = useSelector((state: RootState) => state.auth.activeCompanyId);

  useEffect(() => {
    if (!companyId || !personId) return undefined;
    const parts = { companyId, personId, activeCompanyId };
    const session = sessionKey(parts);
    const read = (): AccountParts => {
      const { account, activeCompanyId: active } = store.getState().auth;
      return { companyId: account?.id, personId: account?.actualUserId ?? account?.id, activeCompanyId: active };
    };

    let stopped = false;
    let accepted = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let poller: ReturnType<typeof setInterval> | undefined;
    const current = () => !stopped && sessionKey(read()) === session;

    const refresh = () => {
      if (!current() || timer !== undefined) return;
      // Coalesce bursts and use REST as the authority. Never invent unread totals.
      timer = setTimeout(() => {
        timer = undefined;
        if (!current()) return;
        dispatch(notificationsApi.util.invalidateTags(['Notifications', 'CompanyDashboard']));
        // Announcements arrive as notifications; refresh the Announcements tab and banner too.
        dispatch(baseApi.util.invalidateTags(['CompanyAnnouncements'] as never));
        dispatch(baseApi.util.invalidateTags(['CompanyConversations', 'CompanyThread', 'CompanyMessageUnread'] as never));
        dispatch(jobsApi.util.invalidateTags(['CompanyJobs', 'CompanyTrips', 'CompanyTrip']));
      }, 200);
    };
    const startPolling = () => {
      if (poller === undefined && !stopped) poller = setInterval(refresh, POLL_MS);
    };
    const stopPolling = () => {
      clearInterval(poller);
      poller = undefined;
    };

    if (!SOCKET_URL) {
      startPolling();
      return () => {
        stopped = true;
        clearTimeout(timer);
        stopPolling();
      };
    }

    const socket = io(SOCKET_URL, {
      // a new ticket on every connect and reconnect: it works once and lasts 60 seconds
      auth: (send) => {
        void getSocketTicketAction().then((result) => send(result.ok ? { ticket: result.data.ticket } : {}));
      },
      transports: ['websocket'],
      autoConnect: false,
      forceNew: true,
    });
    socket.on('connected', (message) => {
      if (!current() || message?.userId !== personId) return;
      accepted = true;
      stopPolling();
      refresh(); // Recover arrivals missed during a disconnect.
    });
    socket.on('notification.new', (message) => {
      if (!accepted || !current() || typeof message?.notification?.id !== 'string'
        || !message.notification.id.trim() || !Number.isSafeInteger(message.unreadCount) || message.unreadCount < 0) return;
      refresh();
    });
    // A wallet transaction was created or changed status; the balance is already committed.
    socket.on('wallet.transaction_updated', (message) => {
      if (!accepted || !current() || typeof message?.transactionId !== 'string') return;
      dispatch(baseApi.util.invalidateTags([
        'CompanyWallet', 'CompanyWalletTransactions', 'CompanyAnalytics', 'CompanyPayouts',
        { type: 'CompanyWalletTransaction', id: message.transactionId },
      ] as never));
    });
    socket.on('chat.message', (message) => {
      if (!accepted || !current() || typeof message?.conversationId !== 'string' || !message.conversationId.trim()) return;
      dispatch(baseApi.util.invalidateTags(['CompanyConversations', 'CompanyThread', 'CompanyMessageUnread'] as never));
    });
    socket.on('chat.read', (message) => {
      if (!accepted || !current() || typeof message?.jobId !== 'string') return;
      dispatch(baseApi.util.invalidateTags(['CompanyConversations', 'CompanyThread', 'CompanyMessageUnread'] as never));
    });
    for (const event of JOB_EVENTS) {
      socket.on(event, (message) => {
        if (!accepted || !current()) return;
        refresh();
        if (event === 'job.price_changed' && typeof message?.baseDelivery === 'number'
          && Number.isFinite(message.baseDelivery) && typeof message?.previousBaseDelivery === 'number'
          && Number.isFinite(message.previousBaseDelivery) && message.baseDelivery > message.previousBaseDelivery) {
          const jobNumber = typeof message.jobNumber === 'string' ? message.jobNumber.trim() : '';
          showToast(jobNumber ? `The forwarder raised the price for ${jobNumber}.` : 'A forwarder raised the price of a job.', 'info');
        }
      });
    }
    socket.on('disconnect', () => {
      accepted = false;
      startPolling();
    });
    socket.on('connect_error', startPolling);
    socket.connect();
    startPolling();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stopPolling();
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [companyId, personId, activeCompanyId, dispatch, store]);

  return null;
}
