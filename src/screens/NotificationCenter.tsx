'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from '../router';
import { Button, Card, EmptyState, NotificationItem, PageHeader, SkeletonRow } from '../ds';
import {
  useGetNotificationsQuery, useGetNotificationUnreadCountQuery,
  useMarkAllNotificationsReadMutation, useMarkNotificationReadMutation,
} from '../store/features/notifications/notificationsApi';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { useTopBarSearch } from '../pageSearch';
import type { NotificationItemProps } from '../ds/components/patterns/NotificationItem';
import { LoadError, PageError } from '../components/LoadError';
import { fraction, when } from '../domain/text';

export const NOTIFICATION_TONE: Record<string, NotificationItemProps['tone']> = { document: 'red', job: 'blue', payout: 'green', maintenance: 'orange', review: 'purple', system: 'blue' };

export function NotificationCenter() {
  const navigate = useNavigate();
  const { data, error, isLoading } = useGetNotificationsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { data: count } = useGetNotificationUnreadCountQuery(undefined, { refetchOnMountOrArgChange: true });
  const notifications = data?.notifications as NotificationView[] | undefined;
  const [markNotificationRead, { isLoading: markingRead }] = useMarkNotificationReadMutation();
  const [markAllNotificationsRead, { isLoading: markingAll }] = useMarkAllNotificationsReadMutation();
  const [actionError, setActionError] = useState<unknown>(null);
  const [filter, setFilter] = useState('all');
  // ?open=<id> (from the dashboard) opens that notification in place.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  useEffect(() => { setExpandedId(new URLSearchParams(window.location.search).get('open')); }, []);
  const marking = useRef(new Set<string>());
  // Read during this visit: kept in the Unread view so an item doesn't vanish
  // while you're reading it.
  const [readHere, setReadHere] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState('');
  useTopBarSearch(setQuery);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (notifications || [])
      .filter((n) => filter === 'all' || (filter === 'unread' && (n.read === false || (n.id != null && readHere.has(n.id)))))
      .filter((n) => !q || [n.title, n.body].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [notifications, filter, query, readHere]);
  const unreadCount = count ?? data?.unreadCount ?? null;

  // Reading never waits on "mark read": it runs in the background and a failure
  // only shows in the header.
  function markRead(notification: NotificationView) {
    const id = notification.id;
    if (!id || notification.read === true || marking.current.has(id)) return;
    marking.current.add(id);
    setReadHere((current) => new Set(current).add(id));
    setActionError(null);
    markNotificationRead(id).unwrap()
      .catch((requestError) => setActionError(requestError))
      .finally(() => marking.current.delete(id));
  }

  function toggle(notification: NotificationView) {
    const id = notification.id;
    setExpandedId((current) => (current === id ? null : id));
    markRead(notification);
  }

  function follow(notification: NotificationView) {
    markRead(notification);
    if (notification.link) navigate(notification.link);
  }

  async function markAll() {
    if (markingRead || markingAll) return;
    setActionError(null);
    try { await markAllNotificationsRead().unwrap(); }
    catch (requestError) { setActionError(requestError); }
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--tk-grid-gap)' }}>
      <PageHeader
        title="Notifications"
        description={when(unreadCount, (n) => `${n} unread`) ?? 'Unread count not available'}
        actions={unreadCount > 0 && <Button variant="outline" disabled={markingRead || markingAll} onClick={markAll}>Mark all as read</Button>}
      />
      <PageError error={actionError} onClose={() => setActionError(null)} />
      <div style={{ display: 'flex', gap: 8 }}>
        {['all', 'unread'].map((value) => (
          <button key={value} type="button" onClick={() => { setFilter(value); setReadHere(new Set()); }} style={{
            height: 34, padding: '0 14px', borderRadius: 'var(--tk-r-pill)',
            border: '1px solid ' + (filter === value ? 'var(--tk-blue)' : 'var(--tk-line-strong)'),
            background: filter === value ? 'var(--tk-blue-soft)' : 'var(--tk-surface)',
            color: filter === value ? 'var(--tk-blue)' : 'var(--tk-ink-500)',
            font: '600 13px/1 var(--tk-font-sans)', cursor: 'pointer', textTransform: 'capitalize',
          }}>{value}</button>
        ))}
      </div>
      <Card pad="none">
        {isLoading ? (
          <SkeletonRow variant="list" rows={4} style={{ padding: '0 16px' }} />
        ) : error ? (
          <LoadError icon="bell" what="notifications" error={error} />
        ) : filtered.length === 0 ? (
          <EmptyState icon="bell" title={query ? 'No notifications match your search' : 'No notifications'} />
        ) : (
          <div style={{ padding: '0 16px' }}>
            {filtered.map((n, i) => (
              <NotificationItem key={n.id ?? i} icon={n.icon} tone={NOTIFICATION_TONE[n.type] || 'blue'} title={n.title} preview={n.body} meta={n.createdAt}
                unread={n.read === false} expanded={expandedId === n.id} onClick={() => toggle(n)}>
                {n.link && <Button size="sm" variant="outline" iconRight="arrow-right" onClick={() => follow(n)}>{n.linkLabel ?? 'Open'}</Button>}
              </NotificationItem>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

interface NotificationView {
  id: string | null; type: string; icon: string; title: string; body: string;
  read: boolean | null; createdAt: string; link: string | null; linkLabel: string | null;
}
