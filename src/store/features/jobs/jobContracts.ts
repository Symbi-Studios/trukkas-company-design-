// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
export const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;
export const object = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : null;
export const rows = (value) => Array.isArray(value) && value.every(object) ? value : null;
export const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
export const number = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const decimal = (value) => number(value) ?? (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)) ? Number(value) : null);
const bool = (value) => typeof value === 'boolean' ? value : null;
const types = { PORT_TO_DESTINATION: 'Port-to-Destination', PORT_TO_PORT: 'Port-to-Port', BULK_BREAK: 'Break-bulk', EXPORT: 'Export' };
const statuses = { DOCUMENTS_VALIDATED: 'Pending', COMPLETED: 'Completed', CANCELLED: 'Cancelled', DISPUTED: 'Disputed', AWAITING_ASSIGNMENT: 'In Progress', DRIVER_ASSIGNED: 'In Progress', DRIVER_EN_ROUTE: 'In Progress', DRIVER_ARRIVED: 'In Progress', PICKUP_COMPLETED: 'In Progress', IN_TRANSIT: 'In Progress', CARGO_ARRIVED: 'In Progress', DEMURRAGE_IN_PROGRESS: 'In Progress', OFFLOADING: 'In Progress', OFFLOAD_COMPLETED: 'In Progress', CONTAINER_RETURNED: 'In Progress' };
const label = (value, labels) => typeof value === 'string' && Object.hasOwn(labels, value) ? labels[value] : '—';
const instant = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
export function dateLabel(value) {
  let date = instant(value);
  if (!date && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const candidate = new Date(`${value}T00:00:00Z`);
    if (Number.isFinite(candidate.getTime()) && candidate.toISOString().slice(0, 10) === value) date = candidate;
  }
  return date ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Africa/Lagos' }).format(date) : '—';
}
const stamp = (value) => instant(value) ? `${dateLabel(value)} · ${new Intl.DateTimeFormat('en-NG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' }).format(instant(value))}` : '—';
export function safeUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
}
const coordinates = (place) => typeof place?.latitude === 'number' && Number.isFinite(place.latitude) && Math.abs(place.latitude) <= 90 && typeof place?.longitude === 'number' && Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180 ? [place.latitude, place.longitude] : null;
export const emptyPoster = { name: '—', verified: null, rating: null, jobsPosted: null };

export interface BiddingView {
  awardMode: string | null;
  totalTrucks: number | null;
  remainingTrucks: number | null;
  eligibleAvailableTrucks: number | null;
  minimumBidTrucks: number | null;
  maximumBidTrucks: number | null;
  listedPricePerTruck: number | null;
  listedTotal: number | null;
  currency: string | null;
  priceVersion: string | null;
  minPerTruck: number | null;
  maxPerTruck: number | null;
  /** The allowed range as a percentage of the forwarder's listed price, e.g. 70 and 150. */
  minPercent: number | null;
  maxPercent: number | null;
  canBid: boolean | null;
  blockedReasons: string[];
  offerExpiresAfterMinutes: number | null;
  bidSlots: { used: number | null; remaining: number | null; max: number | null };
}

/**
 * How many trucks a company may bid with, from the API's numbers: at least the minimum, and at most
 * the per-bid maximum, its free trucks that fit the job, and the trucks the job still needs.
 * Null when the API hasn't sent every number, so the form can't guess.
 */
export function bidTruckLimits(bidding: BiddingView | null) {
  if (!bidding || bidding.currency !== 'NGN') return null;
  const { minimumBidTrucks: min, maximumBidTrucks: max, eligibleAvailableTrucks: eligible, remainingTrucks: remaining } = bidding;
  if (![min, max, eligible, remaining].every((n) => Number.isSafeInteger(n) && n >= 0) || min < 1) return null;
  return { min, max, eligible, remaining, cap: Math.min(max, eligible, remaining) };
}

export function bidView(bid) {
  if (!text(bid?.id)) return null;
  return { id: bid.id, amount: bid.currency === 'NGN' ? number(bid.totalAmount) ?? decimal(bid.amount) : bid.currency == null ? decimal(bid.amount) : null, truckCount: count(bid.truckCount), pricePerTruck: bid.currency === 'NGN' ? number(bid.pricePerTruck) : null, message: text(bid.message), submittedAt: stamp(bid.createdAt), expiresAt: text(bid.expiresAt), expiresLabel: instant(bid.expiresAt) ? new Intl.DateTimeFormat('en-NG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' }).format(instant(bid.expiresAt)) : null, canWithdraw: bool(bid.actions?.canWithdraw), status: text(bid.status), priceMode: text(bid.priceMode) };
}

/**
 * feeBreakdown.recommendedFare is for the whole job; pricing.trucks says how many trucks it covers
 * (confirmed on GET /jobs/:id). One truck's share, only when both are sent and agree with the job.
 */
function recommendedPerTruck(job) {
  const amount = decimal(job.feeBreakdown?.recommendedFare?.amount);
  const trucks = count(job.feeBreakdown?.pricing?.trucks);
  const required = count(job.bidding?.totalTrucks) ?? count(job.requiredTrucks) ?? count(job.trucksRequired);
  if (amount === null || !trucks || (required !== null && required !== trucks)) return null;
  return Math.round((amount * 100) / trucks) / 100;
}

// Keep the new bidding contract at the API boundary. Missing fields remain unknown.
function biddingView(value: unknown): BiddingView | null {
  const bid = object(value);
  if (!bid) return null;
  const range = object(bid.priceRange);
  return {
    awardMode: text(bid.awardMode), totalTrucks: count(bid.totalTrucks), remainingTrucks: count(bid.remainingTrucks),
    eligibleAvailableTrucks: count(bid.eligibleAvailableTrucks), minimumBidTrucks: count(bid.minimumBidTrucks), maximumBidTrucks: count(bid.maximumBidTrucks),
    listedPricePerTruck: bid.currency === 'NGN' ? number(bid.listedPricePerTruck) : null,
    listedTotal: bid.currency === 'NGN' ? number(bid.listedTotal) : null,
    currency: text(bid.currency), priceVersion: text(bid.priceVersion),
    minPerTruck: bid.currency === 'NGN' ? number(range?.minPerTruck) : null,
    maxPerTruck: bid.currency === 'NGN' ? number(range?.maxPerTruck) : null,
    minPercent: number(range?.minPercent), maxPercent: number(range?.maxPercent),
    canBid: bool(bid.canBid), blockedReasons: Array.isArray(bid.blockedReasons) ? bid.blockedReasons.filter((item) => typeof item === 'string') : [],
    offerExpiresAfterMinutes: count(bid.offerExpiresAfterMinutes),
    bidSlots: { used: count(bid.bidLimit?.used), remaining: count(bid.bidLimit?.remaining), max: count(bid.bidLimit?.maxBidsPerJob) },
  };
}

const DOC_STATUS = { APPROVED: 'Approved', PENDING: 'In review', REJECTED: 'Rejected', UPLOADED: 'Uploaded' };
const docState = (doc) => object(doc) ? DOC_STATUS[doc.status] ?? 'Uploaded' : doc === null ? 'Not uploaded' : null;
function assignmentView(item) {
  const a = object(item?.assignment);
  return a && text(a.driverId) ? { driverId: a.driverId, driverName: text(a.driverName) ?? '—', truckId: text(a.truckId), plate: text(a.plateNumber) ?? '—' } : null;
}
/** One row per container (or bulk rack): what it is, who carries it, and its release documents. */
function loadItems(job) {
  const containers = rows(job.containers);
  if (containers?.length) return containers.map((item, index) => ({
    kind: 'container', id: text(item.id), label: text(item.containerNumber) ?? `Container ${index + 1}`,
    spec: [text(item.containerSize?.name) ?? text(item.size), text(item.containerType?.name) ?? text(item.type)].filter(Boolean).join(' ') || '—',
    tonnes: decimal(item.goodsTonnage) ?? decimal(item.tonnage), assignment: assignmentView(item),
    docs: [['TDO', docState(item.tdoDocument)], ['Gate pass', docState(item.customGatePass)], ['Exit note', docState(item.exitNote)]].filter(([, state]) => state),
  }));
  const racks = rows(job.racks);
  if (racks?.length) return racks.map((item, index) => ({
    kind: 'rack', id: text(item.id), label: text(item.rackNumber) ?? `Rack ${count(item.position) ?? index + 1}`,
    spec: text(item.truckType?.name) ?? '—', tonnes: decimal(item.weight), assignment: assignmentView(item),
    docs: [['TDO', docState(item.tdoDocument)], ['Gate pass', docState(item.customGatePass)], ['Exit note', docState(item.exitNote)]].filter(([, state]) => state),
  }));
  return containers || racks ? [] : null;
}
const placeName = (port, terminal) => [text(port?.name), text(terminal?.name)].filter(Boolean).join(' · ') || null;
const durationLabel = (minutes) => {
  if (!(number(minutes) > 0)) return null;
  const hours = Math.round(minutes / 60);
  return hours < 1 ? `${Math.round(minutes)} min` : hours < 24 ? `~${hours} h` : `~${Math.round(hours / 24)} day${Math.round(hours / 24) === 1 ? '' : 's'}`;
};

export function jobView(value, context = 'detail', bid = null) {
  const job = object(value);
  if (!text(job?.id)) return null;
  const forwarder = object(job.forwarder);
  const terms = object(job.terms);
  const requirements = object(terms?.requirements);
  const forwarderTerms = object(terms?.forwarder);
  const rating = number(forwarderTerms?.rating);
  const bidRange = terms && Object.hasOwn(terms, 'bidRange') ? object(terms.bidRange) : null;
  const cargoDescription = text(job.cargoDescription) ?? text(requirements?.cargoDescription);
  const instructions = text(requirements?.specialInstructions) ?? text(job.specialInstructions);
  const listedFare = object(job.bidding) && Object.hasOwn(job.bidding, 'listedTotal')
    ? job.bidding.currency === 'NGN' ? number(job.bidding.listedTotal) : null
    : decimal(job.baseDelivery) ?? (terms?.payment?.currency === 'NGN' ? decimal(terms.payment.listedFare) : null) ?? (context === 'bid' ? decimal(job.listedPrice) : null);
  const containers = rows(job.containers);
  const tonnages = containers?.map((item) => decimal(item.goodsTonnage));
  const tons = decimal(job.totalWeight) ?? decimal(job.bulkWeight) ?? (tonnages?.length && tonnages.every((v) => v !== null) ? tonnages.reduce((a, b) => a + b, 0) : null);
  const equipment = containers?.map((item) => [text(item.containerSize?.name), text(item.containerType?.name)].filter(Boolean).join(' ')).filter(Boolean);
  const bidding = biddingView(job.bidding);
  const ownBids = rows(job.bids);
  const pending = bidding && Object.hasOwn(job.bidding, 'myBid')
    ? job.bidding.myBid?.status === 'PENDING' ? job.bidding.myBid : null
    : bid ?? ownBids?.find((item) => item.status === 'PENDING' && instant(item.expiresAt) && Date.parse(item.expiresAt) > Date.now());
  const myBid = pending ? bidView(pending) : null;
  const route = typeof job.route === 'string' ? job.route.split(' → ') : null;
  const origin = text(job.route?.origin?.address) ?? (route?.length === 2 ? text(route[0]) : null)
    ?? text(job.pickupAddress) ?? text(job.port?.name) ?? text(job.origin) ?? (context === 'assigned' ? text(job.port) : null);
  const destination = text(job.route?.destination?.address) ?? (route?.length === 2 ? text(route[1]) : null)
    ?? text(job.deliveryAddress) ?? text(job.dropoffPort?.name) ?? text(job.destination);
  const category = label(job.cargoType ?? requirements?.cargoType, { CONTAINER: 'Container', BULK_BREAK: 'Break-bulk' });
  // General Cargo is the documented alias for non-containerised cargo. Both
  // existing tabs address BULK_BREAK without creating duplicate job records.
  const categories = category === 'Break-bulk' ? ['Break-bulk', 'General Cargo'] : category === 'Container' ? ['Container'] : null;
  const requirementItems = requirements ? [
    category === '—' ? null : category,
    text(requirements.cargoDescription), text(requirements.specialInstructions),
    count(requirements.trucksRequired) === null ? null : `${requirements.trucksRequired} truck${requirements.trucksRequired === 1 ? '' : 's'} required`,
    ...(equipment ?? []),
  ].filter(Boolean) : null;
  const docs = rows(job.documents);
  const primaryPhoto = safeUrl(job.cargoPhotoUrl);
  const cargoPhotos = Array.isArray(job.cargoPhotoUrls)
    ? job.cargoPhotoUrls.map(safeUrl)
    : primaryPhoto ? [primaryPhoto] : null;
  const photoCount = cargoPhotos?.every((url) => url !== null) ? cargoPhotos.length : null;
  const duration = number(job.estimatedDurationMinutes);
  const mapped = {
    apiBacked: true, id: job.id, number: text(job.jobNumber) ?? '—', wireStatus: text(job.status),
    title: cargoDescription ?? '—', cargoDescription: cargoDescription ?? '—',
    jobType: label(job.movementType ?? (context === 'bid' ? job.jobType : null), types),
    status: job.status === 'DOCUMENTS_VALIDATED' && myBid ? 'Quoted' : label(job.status, statuses),
    origin: origin ?? '—', destination: destination ?? '—', routeCoordinates: { origin: coordinates(job.route?.origin), destination: coordinates(job.route?.destination) },
    category, categories, cargoType: cargoDescription ?? category, equipment: equipment?.length ? equipment.join(', ') : '—',
    quantity: containers ? containers.length : '—', weightKg: tons === null ? null : tons * 1000,
    pickupDate: dateLabel(terms?.pickupDate ?? job.tdoDate), deliveryDate: dateLabel(terms?.deliveryDate), tripType: label(terms?.tripType, types), insurance: text(job.insurance) ?? '—', paymentTerms: 'Escrow · 20% at trip start, 50% after pickup, 30% on container return',
    cargoValue: job.cargoCurrency === 'NGN' ? number(job.cargoValue) : null, budget: listedFare,
    contractValue: decimal(job.agreedPrice) ?? myBid?.amount ?? listedFare,
    trucksRequired: bidding?.totalTrucks ?? count(requirements?.trucksRequired) ?? count(job.requiredTrucks), bidding, negotiable: bool(terms?.negotiable), saved: bool(job.saved),
    postedOn: stamp(job.createdAt ?? (context === 'bid' ? job.requestedAt : null)),
    postedAt: instant(job.createdAt ?? (context === 'bid' ? job.requestedAt : null))?.getTime() ?? null,
    postedAgo: null, closesInDays: null,
    distanceKm: number(job.feeBreakdown?.recommendedFare?.distanceKm),
    requirements: requirementItems?.length ? [...new Set(requirementItems)] : null, specialNotes: instructions ? [instructions] : null,
    documents: docs?.map((doc) => ({ id: text(doc.id), name: text(doc.fileName) ?? text(doc.type) ?? '—', url: safeUrl(doc.url), size: number(doc.sizeBytes) === null ? '—' : `${(doc.sizeBytes / 1024).toLocaleString('en-NG', { maximumFractionDigits: 1 })} KB` })) ?? null,
    cargoPhotoUrl: cargoPhotos?.[0] ?? primaryPhoto, photos: photoCount, myBid,
    bidBounds: terms && Object.hasOwn(terms, 'bidRange') ? [decimal(bidRange?.min), decimal(bidRange?.max)] : [decimal(job.bounds?.minAmount), decimal(job.bounds?.maxAmount)],
    bidSlots: bidding?.bidSlots ?? { used: count(job.myBidSlots?.used), remaining: count(job.myBidSlots?.remaining), max: count(job.myBidSlots?.max) },
    contactId: text(forwarder?.id),
    poster: { ...emptyPoster, id: text(forwarder?.id), name: text(forwarder?.businessName) ?? text(forwarder?.name) ?? ([text(forwarder?.firstName), text(forwarder?.lastName)].filter(Boolean).join(' ') || '—'), verified: bool(forwarderTerms?.verified) ?? bool(forwarder?.verified), rating: rating !== null && rating <= 5 ? rating : null, ratingCount: count(forwarderTerms?.ratingCount), jobsPosted: count(forwarderTerms?.jobsPosted), jobsCompleted: count(forwarderTerms?.jobsCompleted), trustScore: number(forwarderTerms?.trustScore) ?? number(forwarder?.trustScore) },
    truckId: text(job.truck?.id), driverId: text(job.driver?.id), truckPlate: text(job.truck?.plateNumber) ?? '—',
    pickupPlace: placeName(job.port, job.terminal) ?? text(job.pickupAddress), dropoffPlace: placeName(job.dropoffPort, job.dropoffTerminal),
    deliveryAddress: text(job.deliveryAddress) ?? text(job.route?.destination?.address), returnAddress: text(job.containerReturnAddress),
    tdoDate: dateLabel(job.tdoDate ?? terms?.pickupDate), weightTonnes: tons,
    load: loadItems(job), loadAssigned: count(job.itemAssignments?.assigned), loadTotal: count(job.itemAssignments?.total),
    recommendedFare: decimal(job.feeBreakdown?.recommendedFare?.amount),
    recommendedFarePerTruck: recommendedPerTruck(job), offerCount: count(job._count?.bids),
    trustScore: number(forwarderTerms?.trustScore) ?? number(forwarder?.trustScore),
    estimatedDuration: durationLabel(job.estimatedDurationMinutes),
    cargoPhotos: Array.isArray(job.cargoPhotoUrls) ? job.cargoPhotoUrls.map(safeUrl).filter(Boolean) : safeUrl(job.cargoPhotoUrl) ? [safeUrl(job.cargoPhotoUrl)] : [],
  };
  // A multi-truck award is covered load by load: each container / rack gets its own
  // driver (PATCH /jobs/:id/containers|racks/:itemId/assignment), counted in itemAssignments.
  // One driver on the job is not "all trucks dispatched" when it needs four.
  const multiTruck = mapped.trucksRequired != null && mapped.trucksRequired > 1;
  if (multiTruck) {
    const total = mapped.loadTotal, assigned = mapped.loadAssigned;
    const known = total !== null && assigned !== null && assigned <= total;
    mapped.dispatch = {
      required: known ? total : mapped.trucksRequired, dispatched: known ? assigned : null,
      completed: job.status === 'COMPLETED' && known ? total : ['In Progress', 'Cancelled'].includes(mapped.status) ? 0 : null,
      remaining: known ? total - assigned : null,
    };
    // POST /jobs/:id/assignment/dispatch is for single-truck jobs only.
    mapped.canDispatch = false;
  } else {
    // A won single-truck job waits for its driver as AWAITING_ASSIGNMENT (accept-offer docs)
    // or as DRIVER_ASSIGNED with no driver (older dispatch docs); both mean "choose a driver".
    const unassigned = ['AWAITING_ASSIGNMENT', 'DRIVER_ASSIGNED'].includes(job.status) && job.driver === null;
    mapped.dispatch = { required: 1, dispatched: job.driver === null ? 0 : object(job.driver) ? 1 : null, completed: job.status === 'COMPLETED' ? 1 : ['In Progress', 'Cancelled'].includes(mapped.status) ? 0 : null, remaining: unassigned ? 1 : object(job.driver) ? 0 : null };
    mapped.canDispatch = unassigned;
  }
  mapped.multiTruck = multiTruck;
  // Won, and waiting for the company to give every truck a driver before assignmentDeadline
  // (30 minutes from the award). If it passes, the award is cancelled and the job reopens.
  mapped.awaitingAssignment = job.status === 'AWAITING_ASSIGNMENT';
  mapped.assignmentDeadline = mapped.awaitingAssignment ? instant(job.assignmentDeadline)?.getTime() ?? null : null;
  // A dispatched driver confirms in the driver app; until then the job stays DRIVER_ASSIGNED with a driver set.
  mapped.awaitingDriver = job.status === 'DRIVER_ASSIGNED' && !!object(job.driver);
  mapped.driverName = text(job.driver?.name) ?? ([text(job.driver?.firstName), text(job.driver?.lastName)].filter(Boolean).join(' ') || null);
  mapped.canBid = job.status === 'DOCUMENTS_VALIDATED' && !myBid && bidding?.canBid === true;
  return mapped;
}

export function lifetimeEarningsView(source) {
  const lifetime = object(source?.lifetime);
  return { netEarned: lifetime?.currency === 'NGN' ? number(lifetime.netEarned) : null, unpaidEarnings: lifetime?.currency === 'NGN' ? number(lifetime.unpaidEarnings) : null };
}

export function jobReviewView(source) {
  const rating = number(source?.score);
  if (!text(source?.id) || rating === null || rating < 1 || rating > 5) return null;
  return { id: source.id, rating, comment: text(source.comment), date: dateLabel(source.createdAt), poster: text(source.reviewer?.name) ?? '—' };
}

export function earningsView(source, job) {
  const earnings = object(source?.money?.earnings);
  if (!earnings || earnings.currency !== 'NGN') return null;
  const gross = number(earnings.gross), fee = number(earnings.serviceFee), net = number(earnings.net);
  const releasedAmount = (payment) => !object(payment) || number(payment.amount) === null ? null : payment.paidAt === null ? 0 : instant(payment.paidAt) ? payment.amount : null;
  const mobilization = releasedAmount(earnings.mobilization), final = releasedAmount(earnings.final);
  const released = fee === 0 && mobilization !== null && final !== null ? mobilization + final : null;
  const part = (payment) => object(payment) && number(payment.amount) !== null ? { amount: payment.amount, paid: payment.paidAt === null ? false : instant(payment.paidAt) ? true : null, paidOn: dateLabel(payment.paidAt) } : null;
  const split = { mobilization: part(earnings.mobilization), final: part(earnings.final) };
  return { totals: { gross, fee, net }, released, split, rows: [{ trip: { id: job.id, number: job.number, truckPlate: job.truckPlate, deliveryDate: '—' }, gross, payout: { status: text(earnings.payoutStatus) ?? '—' } }], status: text(earnings.payoutStatus), complete: gross !== null && fee !== null && net !== null };
}

export function paperworkView(source) {
  const documents = rows(source?.extraDocuments);
  if (!documents) return null;
  const extraDocuments = documents.map((doc) => ({
    id: text(doc.id), tripId: source.id,
    name: text(doc.name) ?? text(doc.fileName) ?? '—',
    url: safeUrl(doc.url), truckPlate: text(source.truck?.plateNumber) ?? text(source.truckPlate) ?? '—',
    uploadedOn: dateLabel(doc.uploadedAt), status: doc.status === 'UPLOADED' ? 'Uploaded' : '—',
  }));
  const pod = object(source.pod);
  const podDocument = pod && (text(pod.photoUrl) || text(pod.submittedAt) || text(pod.rejectedAt)) ? {
    id: 'job-proof-of-delivery', tripId: source.id, name: 'Proof of Delivery',
    url: safeUrl(pod.photoUrl), truckPlate: text(source.truck?.plateNumber) ?? text(source.truckPlate) ?? '—',
    uploadedOn: dateLabel(pod.submittedAt), status: text(pod.rejectedAt) ? 'Rejected' : safeUrl(pod.photoUrl) ? 'Uploaded' : '—',
  } : null;
  return [...(podDocument ? [podDocument] : []), ...extraDocuments];
}

export function receiptView(job, earnings, company) {
  if (!earnings?.complete) return null;
  return { kind: 'Job Earnings Statement', number: job.number, status: earnings.status ?? '—', issuedOn: dateLabel(new Date().toISOString()), company: { name: company?.companyName ?? '—' }, meta: [['Job ID', job.number], ['Job', job.title], ['Route', `${job.origin} → ${job.destination}`], ['Forwarder', job.poster.name], ['Status', earnings.status ?? '—']], lines: [{ description: job.title, detail: `${job.number} · ${job.truckPlate}`, amount: earnings.totals.gross }], totals: [{ label: 'Gross earnings', amount: earnings.totals.gross }, { label: 'Trukkas service fee', amount: -earnings.totals.fee }, { label: 'Net earnings', amount: earnings.totals.net, strong: true }] };
}
