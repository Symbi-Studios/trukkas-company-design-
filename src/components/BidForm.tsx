// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, LabelValue, TextField } from '../ds';
import { useSubmitMultiTruckBidMutation } from '../store/features/jobs/jobsApi';
import { validMoneyAmount } from '../domain/money';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { formatNaira } from '../mock/format';
import type { BiddingView } from '../store/features/jobs/jobContracts';

interface MultiTruckBidFormProps {
  job: { id: string; number: string; trucksRequired: number | null; bidding: BiddingView | null; myBid: unknown };
  onDone: (message: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

const money = (value) => (typeof value === 'number' && Number.isFinite(value) ? formatNaira(value) : '—');

/** The pricing a trucker needs before bidding: the forwarder's offer, Trukkas's recommended fare and the allowed range. */
export function BidPricing({ job }) {
  const [low, high] = job.bidBounds ?? [null, null];
  const trucks = job.trucksRequired ?? 1;
  return (
    <div style={{ display: 'grid', gap: 2, padding: 12, borderRadius: 'var(--tk-r-lg)', background: 'var(--tk-surface-sunk)' }}>
      <LabelValue label="Forwarder’s offer" value={money(job.budget)} />
      {job.recommendedFare != null && <LabelValue label="Trukkas recommended fare" value={money(job.recommendedFare)} />}
      <LabelValue label="Allowed bid range" value={low == null && high == null ? '—' : `${money(low)} – ${money(high)}`} />
      <span className="tk-meta" style={{ marginTop: 6 }}>
        {trucks > 1 ? `One bid covers the whole job: all ${trucks} trucks. ` : 'Your bid is for the whole job. '}
        Payment is held in escrow: 30% at pickup, 70% on completion. No fee is taken from it.
      </span>
    </div>
  );
}

const BID_BLOCKS = {
  ACCOUNT_NOT_ACTIVE: 'Your company account is not active yet.',
  MISSING_PERMISSION: 'You do not have permission to place bids.',
  JOB_NOT_OPEN: 'This job is no longer open for bids.',
  COMPANIES_ONLY: 'Only trucking companies can bid on this job.',
  ASSIGNMENT_EXPIRED: 'Your company cannot bid again after its assignment expired.',
  PENDING_BID_EXISTS: 'You already have a pending bid on this job.',
  BID_LIMIT_REACHED: 'You have used all bids allowed on this job.',
  INSUFFICIENT_ELIGIBLE_TRUCKS: 'You do not have enough eligible available trucks for this job.',
};
const REJECTED_BID_CODES = new Set(['JOB_NOT_OPEN', 'BID_TRUCK_COUNT_INVALID', 'INSUFFICIENT_ELIGIBLE_TRUCKS', 'LISTED_PRICE_CHANGED', 'BID_OUT_OF_RANGE', 'PENDING_BID_EXISTS', 'BID_LIMIT_REACHED', 'NO_MATCHING_TRUCK', 'NO_LISTED_PRICE', 'BID_INPUT_INVALID', 'BID_INPUT_AMBIGUOUS', 'MISSING_PERMISSION', 'ACCOUNT_NOT_ACTIVE', 'COMPANIES_ONLY', 'ASSIGNMENT_EXPIRED']);

function MultiTruckBidForm({ job, onDone, onBusyChange }: MultiTruckBidFormProps) {
  const [submitBid] = useSubmitMultiTruckBidMutation();
  const [truckCount, setTruckCount] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const requestKey = useRef(null);
  const bidding = job.bidding;

  useEffect(() => { setTruckCount(''); setPrice(''); setError(''); requestKey.current = null; }, [job.id]);
  useEffect(() => {
    if (bidding?.minimumBidTrucks > 0 && bidding.minimumBidTrucks === bidding.maximumBidTrucks) {
      setTruckCount((current) => current || String(bidding.minimumBidTrucks));
    }
  }, [job.id, bidding?.minimumBidTrucks, bidding?.maximumBidTrucks]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  const count = /^\d+$/.test(truckCount) ? Number(truckCount) : NaN;
  const hasLimits = bidding?.awardMode === 'WHOLE_JOB' && bidding.currency === 'NGN'
    && Number.isSafeInteger(bidding.minimumBidTrucks) && Number.isSafeInteger(bidding.maximumBidTrucks)
    && Number.isSafeInteger(bidding.remainingTrucks) && Number.isSafeInteger(bidding.eligibleAvailableTrucks);
  const validCount = Number.isSafeInteger(count) && count > 0 && hasLimits && count >= bidding.minimumBidTrucks
    && count <= bidding.maximumBidTrucks && count === bidding.remainingTrucks && count <= bidding.eligibleAvailableTrucks;
  const priceKobo = validMoneyAmount(price) && Number(price) >= 1 ? Math.round(Number(price) * 100) : NaN;
  const totalKobo = validCount && Number.isSafeInteger(priceKobo) ? count * priceKobo : NaN;
  const countError = truckCount && !validCount
    ? !Number.isSafeInteger(count) || count <= 0 ? 'Enter a whole number greater than zero.'
      : hasLimits ? 'Check the permitted bid size and the number of available trucks.' : undefined
    : undefined;
  const priceError = price && (!Number.isSafeInteger(priceKobo) || priceKobo <= 0 || (bidding?.minPerTruck != null && Number(price) < bidding.minPerTruck) || (bidding?.maxPerTruck != null && Number(price) > bidding.maxPerTruck))
    ? 'Enter a valid price per truck within the allowed range.' : undefined;
  const blockedReason = bidding?.canBid === false ? bidding.blockedReasons.map((code) => BID_BLOCKS[code]).find(Boolean) ?? 'You can’t bid on this job right now.' : null;
  const canBid = hasLimits && bidding.canBid === true && !job.myBid;
  const canAccept = canBid && validCount && bidding.listedPricePerTruck != null && bidding.listedTotal != null && !!bidding.priceVersion;

  async function send(priceMode) {
    if (submitting.current || !canBid || !validCount || (priceMode === 'ACCEPT_LISTED' ? !canAccept : !price || priceError || !Number.isSafeInteger(totalKobo))) return;
    const fingerprint = JSON.stringify([job.id, count, priceMode, priceMode === 'COUNTER' ? Number(price) : bidding.priceVersion]);
    if (requestKey.current?.fingerprint !== fingerprint) requestKey.current = { fingerprint, key: globalThis.crypto?.randomUUID?.() };
    submitting.current = true; setBusy(true); setError('');
    try {
      await submitBid({ jobId: job.id, truckCount: count, priceMode, pricePerTruck: priceMode === 'COUNTER' ? Number(price) : undefined, bidding, idempotencyKey: requestKey.current.key }).unwrap();
      requestKey.current = null;
      onDone(priceMode === 'ACCEPT_LISTED' ? `You accepted the forwarder’s offer on ${job.number}.` : `Bid sent on ${job.number}.`);
    } catch (err) {
      const code = err?.data?.code ?? err?.data?.data?.code;
      if (REJECTED_BID_CODES.has(code)) requestKey.current = null;
      setError(code === 'LISTED_PRICE_CHANGED' ? 'The forwarder’s price changed. Review the updated offer before trying again.' : getApiErrorMessage(err));
    } finally { submitting.current = false; setBusy(false); onBusyChange?.(false); }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); send('COUNTER'); }} style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gap: 2, padding: 12, borderRadius: 'var(--tk-r-lg)', background: 'var(--tk-surface-sunk)' }}>
        <LabelValue label="Trucks required" value={job.trucksRequired ?? '—'} />
        <LabelValue label="Trucks still needed" value={bidding?.remainingTrucks ?? '—'} />
        <LabelValue label="Eligible available trucks" value={bidding?.eligibleAvailableTrucks ?? '—'} />
        <LabelValue label="Minimum bid" value={bidding?.minimumBidTrucks ?? '—'} />
        <LabelValue label="Forwarder’s offer per truck" value={money(bidding?.listedPricePerTruck)} />
      </div>
      <TextField label="Number of trucks" type="number" min={bidding?.minimumBidTrucks ?? 1} max={bidding?.maximumBidTrucks ?? undefined} step={1} disabled={busy}
        value={truckCount} onChange={(event) => setTruckCount(event.target.value)} error={countError} />
      <TextField label="Your price per truck (₦)" type="number" min={1} step="0.01"
        disabled={busy} value={price} onChange={(event) => setPrice(event.target.value)} error={priceError}
        hint={bidding?.minPerTruck != null || bidding?.maxPerTruck != null ? `Allowed range: ${money(bidding?.minPerTruck)} – ${money(bidding?.maxPerTruck)}` : undefined} />
      <LabelValue label="Total bid" value={Number.isSafeInteger(totalKobo) ? money(totalKobo / 100) : '—'} />
      {(error || blockedReason) && <span role="alert" className="tk-meta" style={{ color: 'var(--tk-danger)' }}>{error || blockedReason}</span>}
      <div style={{ display: 'grid', gap: 8 }}>
        <Button type="submit" size="lg" icon="send" fullWidth disabled={busy || !canBid || !validCount || !price || !!priceError || !Number.isSafeInteger(totalKobo)}>{busy ? 'Sending…' : 'Place Bid'}</Button>
        <Button type="button" variant="secondary" fullWidth disabled={busy || !canAccept} onClick={() => send('ACCEPT_LISTED')}>Accept Offer{bidding?.listedTotal != null ? ` · ${money(bidding.listedTotal)}` : ''}</Button>
      </div>
    </form>
  );
}

// Single- and multi-truck jobs both use the per-truck bidding contract.
export function BidForm(props) {
  return props.job.trucksRequired === 1 ? <SingleTruckBidForm {...props} /> : <MultiTruckBidForm {...props} />;
}

// No free-text message: forwarders and trucking companies don't contact each other on Trukkas.
function SingleTruckBidForm({ job, onDone, onBusyChange }) {
  const [submitCountedBid] = useSubmitMultiTruckBidMutation();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const requestKey = useRef(null);
  const bidding = job.bidding;
  const bounds = bidding ? [bidding.minPerTruck, bidding.maxPerTruck] : [null, null];
  const slots = job.bidSlots;
  const listedPrice = bidding?.listedPricePerTruck ?? null;

  useEffect(() => { setAmount(listedPrice == null ? '' : String(listedPrice)); setError(''); requestKey.current = null; }, [job.id]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  async function send(acceptOffer) {
    if (submitting.current || blockedReason || !biddingReady || (acceptOffer && !acceptReady)) return;
    const validationError = !acceptOffer && (!validMoneyAmount(amount) || Number(amount) < 1 || !Number.isSafeInteger(Math.round(Number(amount) * 100)) || (bounds[0] != null && Number(amount) < bounds[0]) || (bounds[1] != null && Number(amount) > bounds[1])) ? 'Enter a valid price within the allowed range.' : null;
    if (validationError) { setError(validationError); return; }
    submitting.current = true; setBusy(true); setError('');
    try {
      const priceMode = acceptOffer ? 'ACCEPT_LISTED' : 'COUNTER';
      const fingerprint = JSON.stringify([job.id, priceMode, acceptOffer ? bidding.priceVersion : Number(amount)]);
      if (requestKey.current?.fingerprint !== fingerprint) requestKey.current = { fingerprint, key: globalThis.crypto?.randomUUID?.() };
      await submitCountedBid({ jobId: job.id, truckCount: 1, priceMode, pricePerTruck: acceptOffer ? undefined : Number(amount), bidding, idempotencyKey: requestKey.current.key }).unwrap();
      requestKey.current = null;
      onDone(acceptOffer ? `You accepted the forwarder’s offer on ${job.number}.` : `Bid sent on ${job.number}.`);
    } catch (err) {
      const code = err?.data?.code ?? err?.data?.data?.code;
      if (REJECTED_BID_CODES.has(code)) requestKey.current = null;
      setError(code === 'LISTED_PRICE_CHANGED' ? 'The forwarder’s price changed. Review the updated offer before trying again.' : err instanceof Error ? err.message : getApiErrorMessage(err));
    }
    finally { submitting.current = false; setBusy(false); onBusyChange?.(false); }
  }

  const blockedReason = bidding?.canBid === false ? bidding.blockedReasons.map((code) => BID_BLOCKS[code]).find(Boolean) ?? 'You can’t bid on this job right now.' : null;
  const biddingReady = bidding?.canBid === true && bidding.awardMode === 'WHOLE_JOB' && bidding.currency === 'NGN' && bidding.minimumBidTrucks === 1 && Number.isSafeInteger(bidding.maximumBidTrucks) && bidding.maximumBidTrucks >= 1 && bidding.remainingTrucks === 1 && Number.isSafeInteger(bidding.eligibleAvailableTrucks) && bidding.eligibleAvailableTrucks >= 1;
  const acceptReady = listedPrice != null && bidding?.listedTotal != null && !!bidding.priceVersion;
  const invalidAmount = !validMoneyAmount(amount) || Number(amount) < 1 || !Number.isSafeInteger(Math.round(Number(amount) * 100)) || (bounds[0] != null && Number(amount) < bounds[0]) || (bounds[1] != null && Number(amount) > bounds[1]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(false); }} style={{ display: 'grid', gap: 12 }}>
      <BidPricing job={job} />
      <TextField
        label="Your bid for the whole job (₦)" type="number" min={bounds[0] ?? 1} max={bounds[1] ?? undefined} step="0.01" required disabled={busy || !!blockedReason}
        value={amount} onChange={(e) => setAmount(e.target.value)} error={error || undefined}
        hint={[slots?.remaining != null && slots?.max != null ? `${slots.remaining} of ${slots.max} bids left on this job.` : null, bidding?.offerExpiresAfterMinutes != null ? `Each bid expires ${bidding.offerExpiresAfterMinutes} minutes after you send it.` : null].filter(Boolean).join(' ') || undefined}
      />
      {blockedReason && (
        <span className="tk-meta" style={{ color: 'var(--tk-danger)' }}>
          {blockedReason}
        </span>
      )}
      <div style={{ display: 'grid', gap: 8 }}>
          <Button type="submit" size="lg" icon="send" fullWidth disabled={busy || !!blockedReason || !biddingReady || invalidAmount}>{busy ? 'Sending…' : 'Place Bid'}</Button>
          {listedPrice != null && <Button type="button" variant="secondary" fullWidth disabled={busy || !!blockedReason || !biddingReady || !acceptReady} onClick={() => send(true)}>Accept Offer · {money(listedPrice)}</Button>}
      </div>
    </form>
  );
}
