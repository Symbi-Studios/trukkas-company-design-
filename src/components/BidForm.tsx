// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
'use client';

import { useEffect, useRef, useState } from 'react';
import { Banner, Button, IconButton, LabelValue, TextField, useConfirm } from '../ds';
import { useSubmitMultiTruckBidMutation } from '../store/features/jobs/jobsApi';
import { validMoneyAmount } from '../domain/money';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { formatNaira } from '../mock/format';
import { Link } from '../router';
import { bidTruckLimits } from '../store/features/jobs/jobContracts';
import type { BiddingView } from '../store/features/jobs/jobContracts';

interface MultiTruckBidFormProps {
  job: { id: string; number: string; trucksRequired: number | null; bidding: BiddingView | null; myBid: unknown; bidSlots?: { remaining: number | null; max: number | null } };
  onDone: (message: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

const money = (value) => (typeof value === 'number' && Number.isFinite(value) ? formatNaira(value) : '—');
const trucksLabel = (n) => `${n} ${n === 1 ? 'truck' : 'trucks'}`;
const PAYMENT_NOTE = 'Paid per truck from escrow: 20% when the trip starts, 50% after pickup and 30% when the container is returned, each minus the Trukkas fee.';

/** "₦1 – ₦2", or one end when only one is known; null (shown as Not available) when neither is. */
function rangeLabel(low, high, suffix = '') {
  if (low == null && high == null) return null;
  const text = low != null && high != null ? `${money(low)} – ${money(high)}` : low != null ? `From ${money(low)}` : `Up to ${money(high)}`;
  return text + suffix;
}

/** The pricing a trucker needs before bidding on a one-truck job: the forwarder's offer, Trukkas's recommended fare and the allowed range. */
export function BidPricing({ job }) {
  const bidding = job.bidding;
  const low = bidding?.minPerTruck ?? job.bidBounds?.[0] ?? null;
  const high = bidding?.maxPerTruck ?? job.bidBounds?.[1] ?? null;
  const offer = bidding?.listedPricePerTruck ?? job.budget;
  const recommended = job.recommendedFarePerTruck ?? job.recommendedFare;
  return (
    <div style={summaryBox}>
      <LabelValue label="Forwarder’s offer" value={offer == null ? null : money(offer)} />
      {recommended != null && <LabelValue label="Trukkas recommended fare" value={money(recommended)} />}
      <LabelValue label="Allowed bid range" value={rangeLabel(low, high)} />
    </div>
  );
}

/**
 * How the forwarder's offer compares with Trukkas's recommended fare, said under the price field.
 * The allowed range follows the offer (70–150% of it), not the recommended fare, so when the
 * recommended fare is out of reach the note says how high a bid can go instead.
 */
function FareNote({ recommended, offer, bidding, value, onUse, disabled }) {
  if (recommended == null || !(recommended > 0) || offer == null) return null;
  const share = Math.round((offer / recommended) * 100);
  const comparison = share === 100 ? 'The forwarder’s offer matches Trukkas’s recommended fare.' : `The forwarder’s offer is ${share}% of Trukkas’s recommended fare.`;
  const max = bidding?.maxPerTruck ?? null;
  const min = bidding?.minPerTruck ?? null;
  const reachable = (min == null || recommended >= min) && (max == null || recommended <= max);
  const ceiling = !reachable && max != null && recommended > max
    ? ` You can bid up to ${money(max)} per truck${bidding?.maxPercent != null ? ` (${bidding.maxPercent}% of the offer)` : ''}.` : '';
  return (
    <span className="tk-meta" style={{ marginTop: -6 }}>
      {comparison}{ceiling}
      {reachable && share !== 100 && onUse && Number(value) !== recommended && (
        <> <button type="button" disabled={disabled} onClick={() => onUse(String(recommended))}
          style={{ padding: 0, border: 0, background: 'none', color: 'var(--tk-blue)', font: 'inherit', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}>
          Bid at the recommended fare
        </button></>
      )}
    </span>
  );
}

// The forwarder's per-truck price as this browser tab last showed it, by job, so a change made
// while the company is looking (refreshed by job.price_changed or a rejected bid) can be called out.
const seenListedPrice = new Map();

/** A change in the forwarder's price per truck since the company last saw this job, until dismissed. */
export function useListedPriceChange(jobId, price) {
  const [change, setChange] = useState(null);
  useEffect(() => { setChange(null); }, [jobId]);
  useEffect(() => {
    if (!jobId || price == null) return;
    const before = seenListedPrice.get(jobId);
    seenListedPrice.set(jobId, price);
    if (before != null && before !== price) setChange({ from: before, to: price });
  }, [jobId, price]);
  return [change, () => setChange(null)];
}

/** Said when the forwarder re-prices a job the company has open: what changed and what it means for the form. */
function PriceChangedNotice({ change, onClose, priceOutOfRange }) {
  const raised = change.to > change.from;
  return (
    <Banner
      tone={raised ? 'info' : 'warning'} icon={raised ? 'trending-up' : 'trending-down'}
      title={`The forwarder ${raised ? 'raised' : 'lowered'} their offer to ${money(change.to)} per truck`}
      action={<IconButton icon="x" size={28} label="Dismiss" onClick={onClose} style={{ margin: '-4px -6px 0 0' }} />}
    >
      It was {money(change.from)} when you last looked. The allowed range and totals below now use the new price.
      {priceOutOfRange ? ' The price you entered is outside the new range, so check it before you bid.' : ''}
    </Banner>
  );
}

const summaryBox = { display: 'grid', gap: 2, padding: 12, borderRadius: 'var(--tk-r-lg)', background: 'var(--tk-surface-sunk)' };

const BID_BLOCKS = {
  ACCOUNT_NOT_ACTIVE: 'Your company account is not active yet.',
  MISSING_PERMISSION: 'You do not have permission to place bids.',
  JOB_NOT_OPEN: 'This job is no longer open for bids.',
  COMPANIES_ONLY: 'Only trucking companies can bid on this job.',
  ASSIGNMENT_EXPIRED: 'Your company cannot bid again after its assignment expired.',
  PENDING_BID_EXISTS: 'You already have a pending bid on this job.',
  BID_LIMIT_REACHED: 'You have used all bids allowed on this job.',
  INSUFFICIENT_ELIGIBLE_TRUCKS: 'You don’t have enough free trucks that fit this job. Trucks on a trip, in maintenance or deactivated can’t be bid with.',
  NO_MATCHING_TRUCK: 'None of your trucks fit this job’s equipment (container size and type, or bulk truck type).',
};
/** Block reasons the company can fix from its fleet, so the message links there. */
const FLEET_BLOCKS = new Set(['INSUFFICIENT_ELIGIBLE_TRUCKS', 'NO_MATCHING_TRUCK']);
const REJECTED_BID_CODES = new Set(['JOB_NOT_OPEN', 'BID_TRUCK_COUNT_INVALID', 'INSUFFICIENT_ELIGIBLE_TRUCKS', 'LISTED_PRICE_CHANGED', 'BID_OUT_OF_RANGE', 'PENDING_BID_EXISTS', 'BID_LIMIT_REACHED', 'NO_MATCHING_TRUCK', 'NO_LISTED_PRICE', 'BID_INPUT_INVALID', 'BID_INPUT_AMBIGUOUS', 'MISSING_PERMISSION', 'ACCOUNT_NOT_ACTIVE', 'COMPANIES_ONLY', 'ASSIGNMENT_EXPIRED']);

function blockOf(bidding) {
  if (bidding?.canBid !== false) return null;
  const code = bidding.blockedReasons.find((item) => BID_BLOCKS[item]);
  return { text: code ? BID_BLOCKS[code] : 'You can’t bid on this job right now.', fleet: FLEET_BLOCKS.has(code) };
}

function BlockedNotice({ block }) {
  return (
    <span role="alert" className="tk-meta" style={{ color: 'var(--tk-danger)' }}>
      {block.text}{block.fleet && <> <Link to="/fleet" style={{ color: 'var(--tk-blue)', fontWeight: 600 }}>Check your fleet</Link></>}
    </span>
  );
}

/** What "Bid at offer price" does, said before it's sent: it's still a bid. */
function offerBidBody(job, count, perTruck, total) {
  const slots = job.bidSlots;
  return [
    `This sends a bid for ${trucksLabel(count)} at the forwarder’s price of ${money(perTruck)} per truck${count > 1 ? ` (${money(total)} in total)` : ''}.`,
    'The job is yours only when the forwarder accepts it.',
    slots?.remaining != null && slots?.max != null ? `It uses one of your ${slots.remaining} remaining bids on this job.` : 'It uses one of your bids on this job.',
  ].join(' ');
}

function BidFootnote({ job, bidding }) {
  const slots = job.bidSlots;
  const parts = [
    slots?.remaining != null && slots?.max != null ? `${slots.remaining} of ${slots.max} bids left on this job.` : null,
    bidding?.offerExpiresAfterMinutes != null ? `A bid expires ${bidding.offerExpiresAfterMinutes} minutes after you send it.` : null,
    PAYMENT_NOTE,
  ].filter(Boolean);
  return <span className="tk-meta">{parts.join(' ')}</span>;
}

function priceProblem(price, bidding) {
  if (!price) return null;
  const value = Number(price);
  if (!validMoneyAmount(price) || value < 1 || !Number.isSafeInteger(Math.round(value * 100))) return 'Enter a price in naira, e.g. 850000.';
  if (bidding?.minPerTruck != null && value < bidding.minPerTruck) return `The lowest you can bid is ${money(bidding.minPerTruck)} per truck.`;
  if (bidding?.maxPerTruck != null && value > bidding.maxPerTruck) return `The highest you can bid is ${money(bidding.maxPerTruck)} per truck.`;
  return null;
}

/** Why the bid can't be bigger, in the company's terms. */
function capReason(limits) {
  if (limits.cap === limits.remaining) return `this job only needs ${trucksLabel(limits.remaining)} more`;
  if (limits.cap === limits.eligible) return `you have ${trucksLabel(limits.eligible)} free that fit this job`;
  return `the most allowed in one bid is ${trucksLabel(limits.max)}`;
}

function TruckCountField({ value, onChange, limits, disabled }) {
  const count = /^\d+$/.test(value) ? Number(value) : NaN;
  const fixed = limits && limits.min === limits.cap;
  const error = !limits || !value || fixed ? undefined
    : !Number.isSafeInteger(count) || count < 1 ? 'Enter a whole number of trucks.'
      : count < limits.min ? `Bid for at least ${trucksLabel(limits.min)}.`
        : count > limits.cap ? `You can bid for up to ${trucksLabel(limits.cap)}: ${capReason(limits)}.` : undefined;
  const step = (delta) => {
    const base = Number.isSafeInteger(count) ? count : limits.min;
    onChange(String(Math.min(limits.cap, Math.max(limits.min, base + delta))));
  };
  const hint = !limits ? undefined
    : fixed ? (limits.cap === limits.remaining ? `This job needs exactly ${trucksLabel(limits.cap)} more.` : `You can bid for ${trucksLabel(limits.cap)}: ${capReason(limits)}.`)
      : `Between ${limits.min} and ${limits.cap}. ${capReason(limits).replace(/^./, (c) => c.toUpperCase())}.`;
  return (
    <TextField
      label="Trucks you’ll supply" type="text" inputMode="numeric" pattern="[0-9]*" required
      disabled={disabled || !limits || fixed} value={value} onChange={(event) => onChange(event.target.value)} error={error} hint={hint}
      suffix={limits && !fixed && (
        <span style={{ display: 'flex', gap: 4, marginRight: -6 }}>
          <IconButton icon="minus" size={28} tone="sunk" label="One truck fewer" disabled={disabled || !(count > limits.min)} onClick={() => step(-1)} />
          <IconButton icon="plus" size={28} tone="sunk" label="One truck more" disabled={disabled || !(count < limits.cap)} onClick={() => step(1)} />
        </span>
      )}
    />
  );
}

function MultiTruckBidForm({ job, onDone, onBusyChange }: MultiTruckBidFormProps) {
  const [submitBid] = useSubmitMultiTruckBidMutation();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [truckCount, setTruckCount] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const requestKey = useRef(null);
  const bidding = job.bidding;
  const limits = bidTruckLimits(bidding);
  const [priceChange, clearPriceChange] = useListedPriceChange(job.id, bidding?.listedPricePerTruck ?? null);
  const block = blockOf(bidding) ?? (limits && limits.cap < limits.min
    ? { text: `You need at least ${trucksLabel(limits.min)} free that fit this job to bid; you have ${limits.eligible}.`, fleet: true } : null);

  // Start at the most trucks the company can supply: that's what the forwarder needs most.
  useEffect(() => { setTruckCount(''); setPrice(''); setError(''); requestKey.current = null; }, [job.id]);
  useEffect(() => {
    if (limits && limits.cap >= limits.min) setTruckCount((current) => current || String(limits.cap));
  }, [job.id, limits?.min, limits?.cap]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  const count = /^\d+$/.test(truckCount) ? Number(truckCount) : NaN;
  const validCount = !!limits && Number.isSafeInteger(count) && count >= limits.min && count <= limits.cap;
  const priceError = priceProblem(price, bidding);
  const priceKobo = price && !priceError ? Math.round(Number(price) * 100) : NaN;
  const counterTotal = validCount && Number.isSafeInteger(priceKobo) ? (count * priceKobo) / 100 : null;
  const listed = bidding?.listedPricePerTruck ?? null;
  const acceptTotal = validCount && listed != null ? (count * Math.round(listed * 100)) / 100 : null;
  const canBid = !!limits && bidding.canBid === true && !block && !job.myBid;
  const canAccept = canBid && validCount && acceptTotal != null && !!bidding.priceVersion;
  const canCounter = canBid && validCount && counterTotal != null;

  async function send(priceMode) {
    if (submitting.current || (priceMode === 'ACCEPT_LISTED' ? !canAccept : !canCounter)) return;
    const fingerprint = JSON.stringify([job.id, count, priceMode, priceMode === 'COUNTER' ? Number(price) : bidding.priceVersion]);
    if (requestKey.current?.fingerprint !== fingerprint) requestKey.current = { fingerprint, key: globalThis.crypto?.randomUUID?.() };
    submitting.current = true; setBusy(true); setError('');
    try {
      await submitBid({ jobId: job.id, truckCount: count, priceMode, pricePerTruck: priceMode === 'COUNTER' ? Number(price) : undefined, bidding, idempotencyKey: requestKey.current.key }).unwrap();
      requestKey.current = null;
      onDone(priceMode === 'ACCEPT_LISTED'
        ? `Bid for ${trucksLabel(count)} at the forwarder’s price sent on ${job.number}. Waiting for the forwarder to accept.`
        : `Bid for ${trucksLabel(count)} sent on ${job.number}. Waiting for the forwarder to accept.`);
    } catch (err) {
      const code = err?.data?.code ?? err?.data?.data?.code;
      if (REJECTED_BID_CODES.has(code)) requestKey.current = null;
      setError(code === 'LISTED_PRICE_CHANGED' ? 'The forwarder changed their price. Check the new offer before trying again.' : err instanceof Error ? err.message : getApiErrorMessage(err));
    } finally { submitting.current = false; setBusy(false); onBusyChange?.(false); }
  }

  const covered = bidding?.totalTrucks != null && bidding?.remainingTrucks != null;
  return (
    <form onSubmit={(event) => { event.preventDefault(); send('COUNTER'); }} style={{ display: 'grid', gap: 14 }}>
      {priceChange && <PriceChangedNotice change={priceChange} onClose={clearPriceChange} priceOutOfRange={!!price && !!priceError} />}
      <div style={summaryBox}>
        <LabelValue label="Trucks still needed" value={covered ? `${bidding.remainingTrucks} of ${bidding.totalTrucks}` : bidding?.remainingTrucks} />
        <LabelValue label="Your free trucks for this job" value={bidding?.eligibleAvailableTrucks} />
        <LabelValue label="Forwarder’s offer" value={listed == null ? null : `${money(listed)} per truck`} />
        {job.recommendedFarePerTruck != null && <LabelValue label="Trukkas recommended fare" value={`${money(job.recommendedFarePerTruck)} per truck`} />}
        <LabelValue label="Allowed range" value={rangeLabel(bidding?.minPerTruck, bidding?.maxPerTruck, ' per truck')} />
      </div>

      <TruckCountField value={truckCount} onChange={setTruckCount} limits={block || !limits || limits.cap < limits.min ? null : limits} disabled={busy || !!block} />
      <TextField
        label="Your price per truck (₦)" type="number" inputMode="decimal" min={bidding?.minPerTruck ?? 1} max={bidding?.maxPerTruck ?? undefined} step="0.01"
        placeholder={listed != null ? String(listed) : undefined} disabled={busy || !!block} value={price} onChange={(event) => setPrice(event.target.value)}
        error={priceError ?? undefined} hint="Leave empty to accept the forwarder’s offer."
      />
      <FareNote recommended={job.recommendedFarePerTruck} offer={listed} bidding={bidding} value={price} onUse={setPrice} disabled={busy || !!block} />

      {validCount && (
        <LabelValue label="Total" value={counterTotal != null ? `${trucksLabel(count)} × ${money(Number(price))} = ${money(counterTotal)}` : acceptTotal != null ? `${trucksLabel(count)} × ${money(listed)} = ${money(acceptTotal)}` : null} />
      )}

      {block ? <BlockedNotice block={block} /> : error && <span role="alert" className="tk-meta" style={{ color: 'var(--tk-danger)' }}>{error}</span>}

      <div style={{ display: 'grid', gap: 8 }}>
        {price
          ? <Button type="submit" size="lg" icon="send" fullWidth disabled={busy || !canCounter}>{busy ? 'Sending…' : counterTotal != null ? `Place Bid · ${money(counterTotal)}` : 'Place Bid'}</Button>
          : <Button type="button" size="lg" icon="check" fullWidth disabled={busy || !canAccept}
              onClick={() => canAccept && confirm({
                title: 'Bid at the forwarder’s price?', body: offerBidBody(job, count, listed, acceptTotal),
                confirmLabel: 'Send Bid', tone: 'primary', onConfirm: () => send('ACCEPT_LISTED'),
              })}>
              {busy ? 'Sending…' : acceptTotal != null ? `Bid at Offer Price · ${money(acceptTotal)}` : 'Bid at Offer Price'}
            </Button>}
      </div>
      <BidFootnote job={job} bidding={bidding} />
      {confirmDialog}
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
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const requestKey = useRef(null);
  const bidding = job.bidding;
  const limits = bidTruckLimits(bidding);
  const listedPrice = bidding?.listedPricePerTruck ?? null;
  const [priceChange, clearPriceChange] = useListedPriceChange(job.id, listedPrice);
  // The field starts at the forwarder's price: if that moves and the company hasn't typed its own, follow it.
  useEffect(() => {
    if (priceChange) setAmount((current) => (current === String(priceChange.from) ? String(priceChange.to) : current));
  }, [priceChange]);

  useEffect(() => { setAmount(listedPrice == null ? '' : String(listedPrice)); setError(''); requestKey.current = null; }, [job.id]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  const block = blockOf(bidding) ?? (limits && limits.eligible < 1 ? { text: BID_BLOCKS.INSUFFICIENT_ELIGIBLE_TRUCKS, fleet: true } : null);
  const biddingReady = bidding?.canBid === true && !!limits && limits.min <= 1 && limits.cap >= 1;
  const acceptReady = listedPrice != null && !!bidding?.priceVersion;
  const amountError = priceProblem(amount, bidding);

  async function send(acceptOffer) {
    if (submitting.current || block || !biddingReady || (acceptOffer ? !acceptReady : !amount || amountError)) return;
    submitting.current = true; setBusy(true); setError('');
    try {
      const priceMode = acceptOffer ? 'ACCEPT_LISTED' : 'COUNTER';
      const fingerprint = JSON.stringify([job.id, priceMode, acceptOffer ? bidding.priceVersion : Number(amount)]);
      if (requestKey.current?.fingerprint !== fingerprint) requestKey.current = { fingerprint, key: globalThis.crypto?.randomUUID?.() };
      await submitCountedBid({ jobId: job.id, truckCount: 1, priceMode, pricePerTruck: acceptOffer ? undefined : Number(amount), bidding, idempotencyKey: requestKey.current.key }).unwrap();
      requestKey.current = null;
      onDone(acceptOffer
        ? `Bid at the forwarder’s price sent on ${job.number}. Waiting for the forwarder to accept.`
        : `Bid sent on ${job.number}. Waiting for the forwarder to accept.`);
    } catch (err) {
      const code = err?.data?.code ?? err?.data?.data?.code;
      if (REJECTED_BID_CODES.has(code)) requestKey.current = null;
      setError(code === 'LISTED_PRICE_CHANGED' ? 'The forwarder changed their price. Check the new offer before trying again.' : err instanceof Error ? err.message : getApiErrorMessage(err));
    }
    finally { submitting.current = false; setBusy(false); onBusyChange?.(false); }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); send(false); }} style={{ display: 'grid', gap: 14 }}>
      {priceChange && <PriceChangedNotice change={priceChange} onClose={clearPriceChange} priceOutOfRange={!!amount && !!amountError} />}
      <BidPricing job={job} />
      <TextField
        label="Your price (₦)" type="number" inputMode="decimal" min={bidding?.minPerTruck ?? 1} max={bidding?.maxPerTruck ?? undefined} step="0.01" required disabled={busy || !!block}
        value={amount} onChange={(e) => setAmount(e.target.value)} error={amountError ?? undefined}
      />
      <FareNote recommended={job.recommendedFarePerTruck ?? job.recommendedFare} offer={listedPrice} bidding={bidding} value={amount} onUse={setAmount} disabled={busy || !!block} />
      {block ? <BlockedNotice block={block} /> : error && <span role="alert" className="tk-meta" style={{ color: 'var(--tk-danger)' }}>{error}</span>}
      <div style={{ display: 'grid', gap: 8 }}>
        <Button type="submit" size="lg" icon="send" fullWidth disabled={busy || !!block || !biddingReady || !amount || !!amountError}>{busy ? 'Sending…' : 'Place Bid'}</Button>
        {listedPrice != null && (
          <Button type="button" variant="secondary" fullWidth disabled={busy || !!block || !biddingReady || !acceptReady}
            onClick={() => confirm({
              title: 'Bid at the forwarder’s price?', body: offerBidBody(job, 1, listedPrice, listedPrice),
              confirmLabel: 'Send Bid', tone: 'primary', onConfirm: () => send(true),
            })}>
            Bid at Offer Price · {money(listedPrice)}
          </Button>
        )}
      </div>
      <BidFootnote job={job} bidding={bidding} />
      {confirmDialog}
    </form>
  );
}
