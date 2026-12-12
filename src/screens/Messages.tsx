'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Link, useNavigate } from '../router';
import { Avatar, Badge, Button, CountBadge, EmptyState, Icon, IconButton, PageHeader, SearchField, Skeleton, Tabs, Tag, Textarea } from '../ds';
import { LoadError } from '../components/LoadError';
import { useToast } from '../components/Toast';
import { tripDetailHref } from '../domain/tripLinks';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import {
  ANNOUNCEMENT_TYPES, needsAttention, useAcknowledgeAnnouncementMutation, useGetAnnouncementsQuery, useGetConversationsQuery,
  useGetThreadQuery, useMarkMessagesReadMutation, useSendDriverMessageMutation,
  type Announcement, type ChatMessage, type Conversation,
} from '../store/features/messages/messagesApi';
import styles from './Messages.module.css';

/* ---------- Time labels (Lagos) ---------- */

const lagos = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', ...options });
const dayKey = (iso: string) => lagos({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const todayKey = () => dayKey(new Date().toISOString());
const yesterdayKey = () => dayKey(new Date(Date.now() - 86400000).toISOString());

/** "14:05" today, "Yesterday", "Mon", then "3 Dec". */
function listTime(iso: string | null) {
  if (!iso) return '';
  const key = dayKey(iso);
  if (key === todayKey()) return lagos({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  if (key === yesterdayKey()) return 'Yesterday';
  if (Date.now() - Date.parse(iso) < 6 * 86400000) return lagos({ weekday: 'short' }).format(new Date(iso));
  return lagos({ day: 'numeric', month: 'short' }).format(new Date(iso));
}
function dayLabel(iso: string) {
  const key = dayKey(iso);
  if (key === todayKey()) return 'Today';
  if (key === yesterdayKey()) return 'Yesterday';
  return lagos({ weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
}
const clock = (iso: string | null) => iso ? lagos({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';
const shortPlace = (value: string | null) => value?.split(',')[0].trim() || null;
const route = (c: Conversation) => [shortPlace(c.origin), shortPlace(c.destination)].filter(Boolean).join(' → ');

/* ---------- Page ---------- */

type Tab = 'drivers' | 'announcements';
type Loaded<T> = { currentData?: T; error?: unknown; refetch: () => unknown };

export function Messages() {
  const navigate = useNavigate();
  const params = useSearchParams();
  const tab: Tab = params.get('tab') === 'announcements' ? 'announcements' : 'drivers';
  const conversations = useGetConversationsQuery(undefined, { pollingInterval: 30_000, skipPollingIfUnfocused: true, refetchOnMountOrArgChange: true });
  const announcements = useGetAnnouncementsQuery(undefined, { refetchOnMountOrArgChange: true });
  const unread = conversations.currentData?.reduce((sum, c) => sum + c.unread, 0) ?? 0;
  const waiting = announcements.currentData?.filter(needsAttention).length ?? 0;


  return (
    <div className={styles.page}>
      <PageHeader title="Messages"
        description="Private chats with your drivers, one for each trip, and notices from Trukkas. Forwarders can’t see or join these chats." />
      <Tabs value={tab} onChange={(value: string) => navigate(value === 'drivers' ? '/messages' : '/messages?tab=announcements', { replace: true })}
        items={[{ value: 'drivers', label: 'Drivers', count: unread || undefined }, { value: 'announcements', label: 'Announcements', count: waiting || undefined }]} />
      {tab === 'drivers' ? <DriverInbox query={conversations} /> : <Announcements query={announcements} />}
    </div>
  );
}

/* ---------- Driver chats ---------- */

function DriverInbox({ query }: { query: Loaded<Conversation[]> }) {
  const navigate = useNavigate();
  const params = useSearchParams();
  const [search, setSearch] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const all = query.currentData;
  const requested = params.get('trip');
  const requestedDriver = params.get('driver');
  const selected = all?.find((c) => c.tripId === requested && (!requestedDriver || c.driver.id === requestedDriver)) ?? null;
  const [mobileThread, setMobileThread] = useState(Boolean(requested));

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (all ?? []).filter((c) => (!onlyUnread || c.unread > 0)
      && (!term || [c.driver.name, c.tripNumber, c.origin, c.destination, c.truckPlate].some((v) => v?.toLowerCase().includes(term))));
  }, [all, search, onlyUnread]);
  const current = shown.filter((c) => c.open), past = shown.filter((c) => !c.open);

  // Desktop opens the newest conversation; phones start on the list.
  useEffect(() => {
    if (!requested && all?.length) navigate(`/messages?trip=${encodeURIComponent(all[0].tripId)}&driver=${encodeURIComponent(all[0].driver.id)}`, { replace: true });
  }, [requested, all, navigate]);

  function open(c: Conversation) {
    setMobileThread(true);
    navigate(`/messages?trip=${encodeURIComponent(c.tripId)}&driver=${encodeURIComponent(c.driver.id)}`, { replace: true });
  }

  if (query.error && !all) return <div className={styles.inbox}><LoadError icon="messages-square" what="your driver chats" error={query.error} onRetry={query.refetch} /></div>;
  if (!all) {
    return (
      <div className={styles.inbox} aria-busy="true">
        <div className={styles.list}>{[0, 1, 2, 3].map((i) => <div key={i} className={styles.rowSkeleton}><Skeleton width={36} height={36} radius={18} /><div style={{ flex: 1, display: 'grid', gap: 6 }}><Skeleton width="60%" height={12} /><Skeleton width="85%" height={10} /></div></div>)}</div>
        <div className={styles.thread} />
      </div>
    );
  }
  if (all.length === 0) {
    return (
      <div className={styles.inboxEmpty}>
        <EmptyState icon="messages-square" title="No driver chats yet"
          description="Your driver conversations will appear here once a message is sent."
          action={<Button variant="secondary" onClick={() => navigate('/my-jobs')}>Go to My Jobs</Button>} />
      </div>
    );
  }

  const section = (title: string, items: Conversation[]) => items.length > 0 && (
    <div role="group" aria-label={title}>
      <p className={styles.listHeading}>{title}</p>
      {items.map((c) => (
        <button key={c.conversationId} type="button" className={styles.row} aria-current={selected?.conversationId === c.conversationId ? 'true' : undefined} onClick={() => open(c)}>
          <Avatar name={c.driver.name ?? ''} src={c.driver.avatarUrl ?? undefined} size={36} />
          <span className={styles.rowMain}>
            <span className={styles.rowTop}>
              <strong>{c.driver.name ?? 'Driver'}</strong>
              <span className={styles.rowTime}>{listTime(c.last?.createdAt ?? null)}</span>
            </span>
            <span className={styles.rowTrip}>{[c.tripNumber, route(c)].filter(Boolean).join(' · ')}</span>
            <span className={styles.rowBottom}>
              <span className={c.unread ? styles.previewUnread : styles.preview}>
                {c.last ? `${c.last.mine ? 'You: ' : ''}${c.last.body}` : 'No messages yet'}
              </span>
              {c.unread > 0 && <CountBadge count={c.unread} tone="blue" />}
            </span>
          </span>
        </button>
      ))}
    </div>
  );

  return (
    <div className={styles.inbox} data-view={mobileThread && selected ? 'thread' : 'list'}>
      <aside className={styles.list} aria-label="Driver chats">
        <div className={styles.listTools}>
          <SearchField placeholder="Search drivers or trips" value={search} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)} />
          <div className="tk-period-toggle" role="radiogroup" aria-label="Show">
            {[['All', false], ['Unread', true]].map(([text, value]) => (
              <button key={String(text)} type="button" role="radio" aria-checked={onlyUnread === value} className={onlyUnread === value ? 'active' : undefined}
                onClick={() => setOnlyUnread(value as boolean)}>{text as string}</button>
            ))}
          </div>
        </div>
        <div className={styles.listScroll}>
          {shown.length === 0 && <p className={styles.listEmpty}>{onlyUnread ? 'You’re all caught up.' : 'No chats match your search.'}</p>}
          {section('Current trips', current)}
          {section('Finished trips', past)}
        </div>
      </aside>
      <section className={styles.thread} aria-label="Conversation">
        {selected ? <Thread key={selected.conversationId} conversation={selected} onBack={() => setMobileThread(false)} />
          : <div className={styles.threadEmpty}><Icon name="messages-square" size={28} /><p>Choose a chat to read it.</p></div>}
      </section>
    </div>
  );
}

function Thread({ conversation: c, onBack }: { conversation: Conversation; onBack: () => void }) {
  const showToast = useToast();
  const thread = useGetThreadQuery({ tripId: c.tripId, driverId: c.driver.id }, { pollingInterval: 10_000, skipPollingIfUnfocused: true });
  const messages = thread.currentData ?? c.messages;
  const [send, { isLoading: sending }] = useSendDriverMessageMutation();
  const [markRead] = useMarkMessagesReadMutation();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const marking = useRef('');
  const name = c.driver.name ?? 'your driver';

  // Opening a chat marks the driver's messages as read.
  const unreadIds = messages.filter((m) => !m.mine && !m.read).map((m) => m.id);
  useEffect(() => {
    const key = unreadIds.join(',');
    if (!key || marking.current === key) return;
    marking.current = key;
    markRead({ tripId: c.tripId, driverId: c.driver.id }).unwrap().catch(() => { marking.current = ''; });
  }, [unreadIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the newest message in view.
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length]);

  async function submit() {
    const body = draft.trim();
    if (!body || sending) return;
    setError('');
    try {
      await send({ tripId: c.tripId, driverId: c.driver.id, content: body }).unwrap();
      setDraft('');
    } catch (failure) {
      setError(getApiErrorMessage(failure));
      showToast('Your message wasn’t sent.', 'error');
    }
  }

  const lastMine = [...messages].reverse().find((m) => m.mine);
  const days: { key: string; label: string; items: ChatMessage[] }[] = [];
  for (const m of messages) {
    const key = m.createdAt ? dayKey(m.createdAt) : 'unknown';
    if (days.at(-1)?.key !== key) days.push({ key, label: m.createdAt ? dayLabel(m.createdAt) : '', items: [] });
    days.at(-1)!.items.push(m);
  }

  return (
    <>
      <header className={styles.threadHead}>
        <span className={styles.back}><IconButton icon="arrow-left" label="Back to chats" onClick={onBack} /></span>
        <Avatar name={c.driver.name ?? ''} src={c.driver.avatarUrl ?? undefined} size={40} />
        <div className={styles.threadTitle}>
          <strong>{c.driver.name ?? 'Driver'}</strong>
          <span>{[c.tripNumber, route(c), c.truckPlate].filter(Boolean).join(' · ')}</span>
        </div>
        {!c.open && <Tag tone="neutral">Trip finished</Tag>}
        <Link to={tripDetailHref(c.tripId)} className={styles.threadLink}>Open trip<Icon name="arrow-up-right" size={14} /></Link>
      </header>

      <div ref={scroller} className={styles.messages} aria-live="polite">
        {thread.error && !thread.currentData && <LoadError compact what="the latest messages" error={thread.error} onRetry={thread.refetch} />}
        {thread.isLoading && !thread.currentData ? <Skeleton width="80%" height={36} /> : messages.length === 0 && !thread.error ? (
          <div className={styles.threadEmpty}>
            <Icon name="message-circle" size={28} />
            <p>No messages yet. Say hello to {name}, or share pickup details for {c.tripNumber ?? 'this trip'}.</p>
          </div>
        ) : days.map((day) => (
          <div key={day.key} className={styles.day}>
            {day.label && <p className={styles.dayLabel}><span>{day.label}</span></p>}
            {day.items.map((m) => (
              <div key={m.id} className={m.mine ? styles.mine : styles.theirs}>
                <div className={styles.bubble}>
                  {m.body}
                  {m.attachmentUrl && <a href={m.attachmentUrl} target="_blank" rel="noreferrer" className={styles.attachment}><Icon name="paperclip" size={14} />Attachment</a>}
                </div>
                <span className={styles.stamp}>{clock(m.createdAt)}{m === lastMine && m.read ? ' · Seen' : ''}</span>
              </div>
            ))}
          </div>
        ))}
      </div>

      {c.open ? (
        <form className={styles.composer} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Textarea aria-label={`Message ${name}`} rows={2} maxLength={500} value={draft} disabled={sending}
            placeholder={`Message ${name}…`}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDraft(e.target.value)}
            onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }} />
          <div className={styles.composerFoot}>
            <span className={styles.hint}>{error ? <span role="alert" className={styles.sendError}>Not sent: {error}</span> : 'Enter to send, Shift + Enter for a new line'}</span>
            <Button type="submit" size="sm" icon="send" disabled={sending || !draft.trim()}>{sending ? 'Sending…' : 'Send'}</Button>
          </div>
        </form>
      ) : (
        <p className={styles.readOnly}><Icon name="lock" size={14} />This trip is finished, so the chat is read-only.</p>
      )}
    </>
  );
}

/* ---------- Announcements ---------- */

const longDate = (iso: string | null) => iso ? lagos({ day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)) : null;

function Announcements({ query }: { query: Loaded<Announcement[]> }) {
  const items = query.currentData;
  if (query.error && !items) return <LoadError icon="megaphone" what="announcements" error={query.error} onRetry={query.refetch} />;
  if (!items) return <div className={styles.notices}>{[0, 1].map((i) => <div key={i} className={styles.notice}><Skeleton width="40%" height={14} /><Skeleton width="90%" height={12} /><Skeleton width="70%" height={12} /></div>)}</div>;
  if (items.length === 0) {
    return <EmptyState icon="megaphone" title="No announcements right now" description="Notices from Trukkas about the platform, payments and new features show up here." />;
  }
  return <div className={styles.notices}>{items.map((item) => <Notice key={item.id} item={item} />)}</div>;
}

function Notice({ item }: { item: Announcement }) {
  const showToast = useToast();
  const [acknowledge, { isLoading }] = useAcknowledgeAnnouncementMutation();
  const type = ANNOUNCEMENT_TYPES[item.type] ?? ANNOUNCEMENT_TYPES.NOTICE;
  const meta = [type.label, longDate(item.publishedAt), item.expiresAt ? `Until ${longDate(item.expiresAt)}` : null].filter(Boolean).join(' · ');

  async function confirm() {
    try {
      await acknowledge(item.id).unwrap();
      showToast('Thanks. We’ve noted that you read this.');
    } catch (failure) {
      showToast(`Couldn’t confirm. ${getApiErrorMessage(failure)}`, 'error');
    }
  }

  return (
    <article className={styles.notice} data-attention={needsAttention(item) ? 'true' : undefined}>
      <span className={styles.noticeIcon} aria-hidden="true"><Icon name={type.icon} size={18} /></span>
      <div className={styles.noticeBody}>
        <div className={styles.noticeTop}>
          <h3>{item.title}</h3>
          {item.pinned && <Tag tone="neutral">Pinned</Tag>}
          {item.priority === 'URGENT' && <Badge tone="danger" dot>Urgent</Badge>}
          {item.priority === 'HIGH' && <Badge tone="warning" dot>Important</Badge>}
        </div>
        <p className={styles.noticeMeta}>{meta}</p>
        <p className={styles.noticeText}>{item.message}</p>
        {item.requiresAcknowledgement && (
          item.acknowledgedAt
            ? <p className={styles.noticeDone}><Icon name="check" size={14} />You confirmed you read this on {longDate(item.acknowledgedAt)}</p>
            : <div><Button size="sm" disabled={isLoading} onClick={confirm}>{isLoading ? 'Confirming…' : 'I’ve read this'}</Button></div>
        )}
      </div>
    </article>
  );
}
