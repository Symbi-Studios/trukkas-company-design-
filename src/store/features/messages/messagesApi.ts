import type { BaseQueryApi } from '@reduxjs/toolkit/query';
import { baseApi, unwrapApiResponseData } from '../../api/baseApi';

/*
 * Company ↔ driver chat (one private thread per trip) and Trukkas announcements.
 * There is no conversation-list endpoint, so the inbox reads the company's trips and
 * each trip's thread. Forwarders never take part (no forwarder contact in the app).
 */

type Row = Record<string, unknown>;
type RunQuery = (args: unknown) => Promise<{ data?: unknown; error?: unknown }>;
type AuthState = { auth: { account?: { id?: string; actualUserId?: string; apiRole?: string; truckerType?: string } | null; activeCompanyId?: string | null } };

const unavailable = (error: string) => ({ error: { status: 'CUSTOM_ERROR' as const, error } });
const identity = (state: AuthState) => JSON.stringify([state.auth.account?.id, state.auth.account?.actualUserId, state.auth.activeCompanyId]);
const object = (value: unknown): Row | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : null;
const list = (value: unknown): Row[] | null => Array.isArray(value) && value.every((item) => object(item)) ? value as Row[] : null;
const text = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value.trim() : null;
const count = (value: unknown): number | null => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : null;
const iso = (value: unknown): string | null => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;

/** Wraps baseQuery so an answer for a company that is no longer signed in is dropped. */
function companyQuery(api: BaseQueryApi, baseQuery: RunQuery) {
  const state = api.getState() as AuthState;
  const account = state.auth.account;
  if (!account?.id || account.apiRole !== 'TRUCKER' || account.truckerType !== 'COMPANY') return null;
  const company = identity(state);
  return async (args: unknown): Promise<{ data?: unknown; error?: unknown }> => {
    const result = await baseQuery(args);
    if (identity(api.getState() as AuthState) !== company) return unavailable('Your company session changed. Please reload.');
    return result;
  };
}
const signedOut = unavailable('Sign in with your trucking-company account to see messages.');

/** Reads every page of a paginated collection. */
async function allPages(api: BaseQueryApi, run: RunQuery, url: string, key: string, params: Row = {}) {
  const items: Row[] = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    if (api.signal.aborted) return unavailable('The request was cancelled.');
    const result = await run({ url, params: { ...params, page, limit: 100 } });
    if (result.error) return { error: result.error };
    const data = object(unwrapApiResponseData(result.data));
    const rows = list(data?.[key]), pagination = object(data?.pagination), total = count(pagination?.totalPages);
    if (!rows || total === null) return unavailable(`The API did not return valid ${key}.`);
    pages = Math.min(total, 50);
    items.push(...rows);
  }
  return { data: items };
}

/* ---------- Views ---------- */

export interface ChatMessage { id: string; mine: boolean; body: string; attachmentUrl: string | null; read: boolean; createdAt: string | null }
export interface Conversation {
  tripId: string;
  tripNumber: string | null;
  status: string | null;
  open: boolean;
  origin: string | null;
  destination: string | null;
  truckPlate: string | null;
  driver: { id: string; name: string | null; avatarUrl: string | null };
  messages: ChatMessage[];
  last: ChatMessage | null;
  unread: number;
  /** newest message, else when the trip was created; for sorting */
  activityAt: string | null;
}

const CLOSED = ['COMPLETED', 'CANCELLED'];

function messageView(row: Row, driverId: string): ChatMessage | null {
  const id = text(row.id), sender = text(row.senderId);
  if (!id || !sender) return null;
  return {
    id, mine: sender !== driverId, body: typeof row.content === 'string' ? row.content : '',
    attachmentUrl: text(row.attachmentUrl), read: row.isRead === true, createdAt: iso(row.createdAt),
  };
}

function threadView(rows: Row[], driverId: string) {
  const messages = rows.map((row) => messageView(row, driverId));
  if (messages.some((message) => !message)) return null;
  return (messages as ChatMessage[]).sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
}

function conversationView(trip: Row, rows: Row[]): Conversation | null {
  const driver = object(trip.driver), driverId = text(driver?.id), tripId = text(trip.id);
  if (!driverId || !tripId) return null;
  const messages = threadView(rows, driverId);
  if (!messages) return null;
  const status = text(trip.status), last = messages.at(-1) ?? null;
  return {
    tripId, tripNumber: text(trip.tripNumber) ?? text(trip.jobNumber), status, open: !!status && !CLOSED.includes(status),
    origin: text(trip.origin), destination: text(trip.destination), truckPlate: text(trip.truckPlate),
    driver: { id: driverId, name: text(driver?.name) ?? text(trip.driverName), avatarUrl: text(driver?.avatarUrl) },
    messages, last, unread: messages.filter((message) => !message.mine && !message.read).length,
    activityAt: last?.createdAt ?? iso(trip.acceptedAt) ?? iso(trip.createdAt),
  };
}

export const ANNOUNCEMENT_TYPES: Record<string, { label: string; icon: string }> = {
  NOTICE: { label: 'Notice', icon: 'calendar-days' },
  UPDATE: { label: 'Update', icon: 'info' },
  FEATURE: { label: 'New feature', icon: 'sparkles' },
  REMINDER: { label: 'Reminder', icon: 'clock-3' },
  SYSTEM: { label: 'System', icon: 'megaphone' },
  CAMPAIGN: { label: 'From Trukkas', icon: 'send' },
};
const PRIORITY_ORDER = ['URGENT', 'HIGH', 'NORMAL', 'LOW'];

export interface Announcement {
  id: string;
  title: string;
  message: string;
  type: string;
  priority: 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW';
  pinned: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  requiresAcknowledgement: boolean;
  acknowledgedAt: string | null;
  seen: boolean;
}

function announcementView(row: Row): Announcement | null {
  const id = text(row.id), title = text(row.title), message = typeof row.message === 'string' ? row.message.trim() : null;
  const priority = PRIORITY_ORDER.includes(row.priority as string) ? row.priority as Announcement['priority'] : 'NORMAL';
  if (!id || !title || message === null) return null;
  return {
    id, title, message, type: text(row.type) ?? 'NOTICE', priority, pinned: row.pinned === true,
    publishedAt: iso(row.publishedAt), expiresAt: iso(row.expiresAt),
    requiresAcknowledgement: row.requiresAcknowledgement === true, acknowledgedAt: iso(row.acknowledgedAt), seen: Boolean(iso(row.seenAt)),
  };
}

/** Still waiting on the company: unacknowledged when asked, or urgent. */
export const needsAttention = (item: Announcement) => item.requiresAcknowledgement ? !item.acknowledgedAt : item.priority === 'URGENT' && !item.seen;

/* ---------- Endpoints ---------- */

export const messagesApi = baseApi.enhanceEndpoints({ addTagTypes: ['CompanyConversations', 'CompanyThread', 'CompanyMessageUnread', 'CompanyAnnouncements'] }).injectEndpoints({
  overrideExisting: process.env.NODE_ENV === 'development',
  endpoints: (builder) => ({
    getConversations: builder.query<Conversation[], void>({
      async queryFn(_arg, api, _options, baseQuery) {
        const run = companyQuery(api, baseQuery as RunQuery);
        if (!run) return signedOut;
        const trips = await allPages(api, run, '/company/trips', 'trips');
        if ('error' in trips) return trips as never;
        const withDriver = trips.data.filter((trip) => text(object(trip.driver)?.id) && text(trip.id));
        const conversations: Conversation[] = [];
        for (let offset = 0; offset < withDriver.length; offset += 4) {
          const batch = await Promise.all(withDriver.slice(offset, offset + 4).map(async (trip) => {
            const thread = await allPages(api, run, `/company/trips/${encodeURIComponent(trip.id as string)}/messages`, 'messages');
            if ('error' in thread) return thread;
            const view = conversationView(trip, thread.data);
            return view ? { data: view } : unavailable('The API did not return a valid conversation.');
          })) as ({ data: Conversation } | { error: unknown })[];
          for (const item of batch) {
            if ('error' in item) return item as never;
            conversations.push(item.data);
          }
        }
        conversations.sort((a, b) => (b.activityAt ?? '').localeCompare(a.activityAt ?? ''));
        return { data: conversations };
      },
      providesTags: ['CompanyConversations'],
    }),
    getThread: builder.query<ChatMessage[], { tripId: string; driverId: string }>({
      async queryFn({ tripId, driverId }, api, _options, baseQuery) {
        const run = companyQuery(api, baseQuery as RunQuery);
        if (!run) return signedOut;
        const thread = await allPages(api, run, `/company/trips/${encodeURIComponent(tripId)}/messages`, 'messages');
        if ('error' in thread) return thread as never;
        const view = threadView(thread.data, driverId);
        return view ? { data: view } : unavailable('The API did not return a valid conversation.');
      },
      providesTags: (_result, _error, { tripId }) => [{ type: 'CompanyThread', id: tripId }],
    }),
    sendDriverMessage: builder.mutation<{ id: string }, { tripId: string; content: string }>({
      async queryFn({ tripId, content }, api, _options, baseQuery) {
        const run = companyQuery(api, baseQuery as RunQuery);
        if (!run) return signedOut;
        const body = content.trim();
        if (!body || body.length > 500) return unavailable('Write a message of 500 characters or fewer.');
        const result = await run({ url: `/company/trips/${encodeURIComponent(tripId)}/messages`, method: 'POST', body: { content: body } });
        if (result.error) return { error: result.error };
        const id = text(object(unwrapApiResponseData(result.data))?.id);
        return id ? { data: { id } } : unavailable('The API did not confirm the message. Check the conversation before sending it again.');
      },
      // Sends are never retried automatically: a lost answer could still have delivered the message.
      invalidatesTags: (_result, _error, { tripId }) => [{ type: 'CompanyThread', id: tripId }, 'CompanyConversations', 'CompanyTripMessages' as never],
    }),
    markMessagesRead: builder.mutation<true, { tripId: string; ids: string[] }>({
      async queryFn({ ids }, api, _options, baseQuery) {
        const run = companyQuery(api, baseQuery as RunQuery);
        if (!run) return signedOut;
        for (const id of ids) {
          const result = await run({ url: `/messaging/messages/${encodeURIComponent(id)}/read`, method: 'PATCH' });
          if (result.error) return { error: result.error };
        }
        return { data: true };
      },
      invalidatesTags: (_result, _error, { tripId }) => [{ type: 'CompanyThread', id: tripId }, 'CompanyConversations', 'CompanyMessageUnread'],
    }),
    getMessageUnreadCount: builder.query<number, void>({
      async queryFn(_arg, api, _options, baseQuery) {
        const run = companyQuery(api, baseQuery as RunQuery);
        if (!run) return signedOut;
        const result = await run('/messaging/unread-count');
        if (result.error) return { error: result.error };
        const value = count(object(unwrapApiResponseData(result.data))?.unreadCount);
        return value === null ? unavailable('The API did not return an unread count.') : { data: value };
      },
      providesTags: ['CompanyMessageUnread'],
    }),
    getAnnouncements: builder.query<Announcement[], void>({
      async queryFn(_arg, api, _options, baseQuery) {
        const run = companyQuery(api, baseQuery as RunQuery);
        if (!run) return signedOut;
        const result = await run('/notifications/announcements');
        if (result.error) return { error: result.error };
        const rows = list(object(unwrapApiResponseData(result.data))?.announcements);
        const items = rows?.map(announcementView);
        if (!items || items.some((item) => !item)) return unavailable('The API did not return valid announcements.');
        // Kept in the API's order: pinned, then priority, then newest.
        return { data: items as Announcement[] };
      },
      providesTags: ['CompanyAnnouncements'],
    }),
    acknowledgeAnnouncement: builder.mutation<{ acknowledgedAt: string | null }, string>({
      async queryFn(id, api, _options, baseQuery) {
        const run = companyQuery(api, baseQuery as RunQuery);
        if (!run) return signedOut;
        const result = await run({ url: `/notifications/announcements/${encodeURIComponent(id)}/acknowledge`, method: 'POST' });
        if (result.error) return { error: result.error };
        const data = object(unwrapApiResponseData(result.data));
        return text(data?.broadcastId) === id || data?.alreadyAcknowledged === true
          ? { data: { acknowledgedAt: iso(data?.acknowledgedAt) } }
          : unavailable('The API did not confirm this announcement was acknowledged.');
      },
      invalidatesTags: ['CompanyAnnouncements', 'Notifications' as never],
    }),
  }),
});

export const {
  useGetConversationsQuery, useGetThreadQuery, useSendDriverMessageMutation, useMarkMessagesReadMutation,
  useGetMessageUnreadCountQuery, useGetAnnouncementsQuery, useAcknowledgeAnnouncementMutation,
} = messagesApi;
