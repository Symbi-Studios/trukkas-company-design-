'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Banner, Button } from '../ds';
import { needsAttention, useGetAnnouncementsQuery } from '../store/features/messages/messagesApi';

const KEY = 'trukkas-dismissed-announcements';
const readDismissed = (): string[] => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { return []; }
};

/**
 * One page bar for the most important announcement still waiting on the company:
 * one it must confirm, or an urgent one. Dismissing hides it for this browser session;
 * it stays on the Announcements tab either way.
 */
export function AnnouncementBanner({ skip }: { skip: boolean }) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const { currentData } = useGetAnnouncementsQuery(undefined, { skip, pollingInterval: 5 * 60_000, skipPollingIfUnfocused: true });
  const [dismissed, setDismissed] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readDismissed()));
  const item = currentData?.find((a) => needsAttention(a) && !dismissed.includes(a.id));
  if (!item || pathname.startsWith('/messages')) return null;

  function dismiss() {
    const next = [...dismissed, item!.id];
    setDismissed(next);
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: hide for this page only */ }
  }

  return (
    <Banner page tone="warning" icon="megaphone" title={item.title} onClose={dismiss}
      action={<Button size="sm" variant="secondary" onClick={() => router.push('/messages?tab=announcements')}>{item.requiresAcknowledgement ? 'Read and confirm' : 'Read'}</Button>}>
      {item.message.length > 140 ? `${item.message.slice(0, 140).trimEnd()}…` : item.message}
    </Banner>
  );
}
