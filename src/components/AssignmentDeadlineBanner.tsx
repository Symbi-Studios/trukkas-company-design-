'use client';

import { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useRouter } from 'next/navigation';
import { Banner, Button } from '../ds';
import { jobsApi, useGetJobsAwaitingDriversQuery } from '../store/features/jobs/jobsApi';
import { jobDetailHref } from '../domain/jobLinks';
import { deadlineState, useNow } from './AssignmentCountdown';

interface AwaitingJob { id: string; number: string; deadline: number | null }

/**
 * Page bar on every screen while a won job is waiting for drivers: the award is lost if the
 * deadline passes. Dismissing hides it until the last five minutes. Not shown on that job's
 * own page, which has its own countdown.
 */
export function AssignmentDeadlineBanner({ skip, currentJobId }: { skip: boolean; currentJobId: string | null }) {
  const router = useRouter();
  const dispatch = useDispatch();
  const { currentData } = useGetJobsAwaitingDriversQuery(undefined, { skip, pollingInterval: 60_000, skipPollingIfUnfocused: true });
  const jobs = currentData as AwaitingJob[] | undefined;
  const now = useNow(!!jobs?.length);
  const [dismissed, setDismissed] = useState<string[]>([]);

  const live = (jobs ?? []).filter((job) => job.deadline == null || job.deadline > now);
  // A deadline just passed: ask the API where those jobs went (reopened, or covered in time).
  const lapsed = (jobs ?? []).some((job) => job.deadline != null && job.deadline <= now);
  const refreshed = useRef(false);
  useEffect(() => {
    if (lapsed && !refreshed.current) { refreshed.current = true; dispatch(jobsApi.util.invalidateTags(['CompanyJobs'])); }
    if (!lapsed) refreshed.current = false;
  }, [lapsed, dispatch]);

  const shown = live.filter((job) => job.id !== currentJobId
    && (!dismissed.includes(job.id) || (job.deadline != null && deadlineState(job.deadline, now).urgent)));
  if (skip || !shown.length) return null;

  const first = shown[0];
  const state = first.deadline == null ? null : deadlineState(first.deadline, now);
  const clock = state && <> · <span style={{ fontVariantNumeric: 'tabular-nums' }}>{state.label}</span> left</>;
  const several = shown.length > 1;
  return (
    <Banner
      // The bar keeps its own "dismissed" flag; a new key brings it back for the last five minutes.
      key={`${first.id}:${several}:${!!state?.urgent}`}
      page tone={state?.urgent ? 'danger' : 'warning'} icon="timer"
      title={several ? <>{shown.length} won jobs need drivers{clock && <> · first{clock}</>}</> : <>{first.number} needs drivers{clock}</>}
      onClose={() => setDismissed((ids) => [...new Set([...ids, ...shown.map((job) => job.id)])])}
      action={<Button size="sm" variant="secondary" onClick={() => router.push(several ? '/my-jobs' : jobDetailHref(first.id))}>{several ? 'View jobs' : 'Assign drivers'}</Button>}
    >
      Give every truck a driver before the time runs out, or the award is cancelled and the job goes back to the marketplace.
    </Banner>
  );
}
