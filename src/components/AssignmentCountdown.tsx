'use client';

import { useEffect, useRef, useState } from 'react';
import { Badge, Banner, Button, Icon } from '../ds';

/** The API warns the company 5 minutes before the deadline; the clock turns red at the same point. */
export const URGENT_MS = 5 * 60_000;

/** The current time, ticking every second while `active`. */
export function useNow(active = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** "18:42", or "1:05:09" past an hour. */
export function clockLabel(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function deadlineState(deadline: number, now: number) {
  const left = deadline - now;
  return { left, label: clockLabel(left), expired: left <= 0, urgent: left > 0 && left <= URGENT_MS };
}

const clockStyle = { fontVariantNumeric: 'tabular-nums' } as const;

/**
 * Small countdown for lists and cards: "Needs drivers · 18:42". Amber, red in the last five
 * minutes, "Time's up" after. Without a deadline it still says the job needs drivers.
 */
export function AssignmentCountdown({ deadline }: { deadline: number | null }) {
  const now = useNow(deadline != null);
  if (deadline == null) return <Badge tone="warning" dot>Needs drivers</Badge>;
  const state = deadlineState(deadline, now);
  return (
    <Badge tone={state.expired || state.urgent ? 'danger' : 'warning'}>
      <Icon name="timer" size={13} color="currentColor" />
      <span style={clockStyle}>{state.expired ? 'Time’s up' : `${state.label} left`}</span>
    </Badge>
  );
}

interface PanelJob {
  multiTruck: boolean;
  category: string;
  assignmentDeadline: number | null;
  dispatch: { required: number | null; dispatched: number | null; remaining: number | null };
}

/**
 * Job page call to action while a won job waits for drivers. Says how long is left, how many
 * trucks still need a driver, and what happens if the time runs out. When it does, asks the
 * page to reload the job once so it shows where the job went.
 */
export function AssignmentDeadlinePanel({ job, onAssign, onExpired }: { job: PanelJob; onAssign: () => void; onExpired: () => void }) {
  const now = useNow(job.assignmentDeadline != null);
  const state = job.assignmentDeadline == null ? null : deadlineState(job.assignmentDeadline, now);
  const reported = useRef(false);
  useEffect(() => {
    if (state?.expired && !reported.current) { reported.current = true; onExpired(); }
  }, [state?.expired, onExpired]);

  const { required, dispatched, remaining } = job.dispatch;
  const noun = job.category === 'Break-bulk' ? 'rack' : job.multiTruck ? 'container' : 'truck';
  const progress = dispatched != null && required != null ? `${dispatched} of ${required} ${required === 1 ? noun : `${noun}s`} ${dispatched === 1 ? 'has' : 'have'} a driver. ` : '';

  if (state?.expired) {
    return (
      <Banner tone="danger" icon="timer-off" title="Time ran out to assign drivers">
        Unless the last {noun} got its driver in time, the award is cancelled, the forwarder is refunded and the job goes back to the marketplace. Checking the job’s latest status…
      </Banner>
    );
  }
  return (
    <Banner
      tone={state?.urgent ? 'danger' : 'warning'} icon="timer"
      title={<>
        {remaining ? `Give ${remaining === 1 ? `the last ${noun}` : `${remaining} ${noun}s`} a driver` : 'Give every truck a driver'}
        {state && <> · <span style={clockStyle}>{state.label}</span> left</>}
      </>}
      action={<Button size="sm" onClick={onAssign}>{job.multiTruck ? 'Assign drivers' : 'Dispatch truck'}</Button>}
    >
      {progress}Drivers only get the job once every {noun} is covered. If time runs out, the award is cancelled, the forwarder is refunded and you can’t bid on this job again.
    </Banner>
  );
}
