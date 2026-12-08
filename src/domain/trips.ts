// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
// Pure trip helpers. A trip is one truck + driver carrying out (part of) a job;
// `trip.jobId` links back to the job, and a job may have many trips.
export const TRIP_STAGES = ['Assigned', 'Picked Up', 'In Transit', 'At Destination', 'Completed'];

export const TRIP_PROGRESS = { Assigned: 10, 'Picked Up': 35, 'In Transit': 60, 'At Destination': 90, Completed: 100 };

export const TRIP_TABS = [
  { value: 'all', label: 'All Trips' },
  { value: 'Upcoming', label: 'Assigned' },
  { value: 'Active', label: 'Active' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
  { value: 'Disputed', label: 'Disputed' },
];

export const TRIP_SECTIONS = [
  { value: 'overview', label: 'Overview' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'documents', label: 'Documents' },
  { value: 'costs', label: 'Costs' },
  { value: 'notes', label: 'Notes' },
  { value: 'communication', label: 'Communication' },
];

export const TRIP_ISSUE_TYPES = ['Delay', 'Breakdown', 'Accident', 'Cargo Damage', 'Checkpoint / Security', 'Documentation', 'Other'];

export const TRIP_COST_CATEGORIES = ['Fuel', 'Tolls & Levies', 'Driver Allowance', 'Port Charges', 'Repairs', 'Parking', 'Other'];

/** Tab bucket: Upcoming (labelled "Assigned": not picked up yet), Active (on the road), Completed, Cancelled. */
export function tripPhase(trip) {
  if (!trip) return null;
  if (trip.apiBacked) return trip.phase;
  if (trip.status === 'Cancelled') return 'Cancelled';
  if (trip.status === 'Completed') return 'Completed';
  if (trip.status === 'Assigned') return 'Upcoming';
  return 'Active';
}

export function isOpenTrip(trip) {
  if (trip.apiBacked) return trip.open === true;
  return trip.status !== 'Completed' && trip.status !== 'Cancelled';
}

/** Dispatchable: an active truck head / available driver not already on an open trip. */
export function isTruckFree(truck, trips) {
  return truck.status === 'Active' && truck.vehicleClass !== 'Trailer'
    && !trips.some((t) => t.truckPlate === truck.plate && isOpenTrip(t));
}

export function isDriverFree(driver, trips) {
  return driver.status === 'Available' && !trips.some((t) => t.driverId === driver.id && isOpenTrip(t));
}

const STATUS_TONE = {
  Assigned: 'info', 'Picked Up': 'info', 'In Transit': 'info', 'At Destination': 'warning', Completed: 'success', Cancelled: 'danger',
};

/** Headline status shown in badges: the trip's stage, or Delayed for an active trip running behind. */
const stageTones = new Map();

/** Headline status: the trip's real stage from the API (e.g. "Demurrage running"), or Delayed for an active trip running behind. */
export function tripHealth(trip) {
  if (!trip) return null;
  if (tripPhase(trip) === 'Active' && trip.delayed) return 'Delayed';
  if (trip.stage?.label) { stageTones.set(trip.stage.label, trip.stage.tone); return trip.stage.label; }
  return trip.status;
}

export function tripHealthTone(label) {
  return label === 'Delayed' ? 'danger' : stageTones.get(label) || STATUS_TONE[label] || 'neutral';
}

export function tripStatusTone(status) {
  return STATUS_TONE[status] || 'neutral';
}

/**
 * Status moves the company can make right now, in the order the trip goes.
 * Built from the wire status so the menu only offers what the API accepts
 * (tripsApi.updateCompanyTripStatus). Each entry: [label, icon, consequence].
 */
export function tripStatusMoves(trip) {
  if (!trip?.apiBacked) return [];
  const moves = [];
  if (trip.actions?.arrival) moves.push(['Arrived at Pickup', 'map-pin', 'The forwarder will see that the driver is at pickup.']);
  if (trip.wireStatus === 'DRIVER_ARRIVED') moves.push(['In Transit', 'truck', 'Marks the container as picked up and on the way. The forwarder is told. This can’t be undone from here.']);
  if (trip.wireStatus === 'IN_TRANSIT' && trip.liveCoordinates) moves.push(['At Destination', 'flag', 'Confirms arrival at the destination using the truck’s current GPS position. The forwarder is told to release the unlock code.']);
  if (trip.actions?.pod) moves.push(['Submit Proof of Delivery', 'upload', null]);
  if (trip.actions?.unlock) moves.push(['Start Offloading', 'key-round', null]);
  if (trip.actions?.offloadComplete) moves.push(['Offloading Complete', 'circle-check', 'Tells the forwarder offloading is finished. This can’t be undone from here.']);
  if (trip.actions?.containerReturned) moves.push(['Container Returned', 'truck', 'Confirms the empty container is back. This can release payment and can’t be undone from here.']);
  return moves;
}

export function nextTripStage(trip) {
  if (trip.apiBacked) {
    if (trip.actions?.arrival) return 'Arrived at Pickup';
    if (trip.actions?.pod) return 'Submit Proof of Delivery';
    if (trip.actions?.unlock) return 'Start Offloading';
    if (trip.actions?.offloadComplete) return 'Offloading Complete';
    if (trip.actions?.containerReturned) return 'Container Returned';
    return ({ DRIVER_ARRIVED: 'In Transit', IN_TRANSIT: 'At Destination' })[trip.wireStatus] ?? null;
  }
  const index = TRIP_STAGES.indexOf(trip.status);
  if (index < 0 || index >= TRIP_STAGES.length - 1) return null;
  return TRIP_STAGES[index + 1];
}

/** Joins each trip with its parent job so screens can show cargo and route. */
export function withJobs(trips, jobs) {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  return trips.map((trip) => ({ ...trip, job: byId.get(trip.jobId) || null }));
}

export function tripsForJob(trips, jobId) {
  return trips.filter((trip) => trip.jobId === jobId);
}

/** How far through dispatch a won job is. Cancelled trips free their slot. */
export function dispatchSummary(job, jobTrips) {
  const live = jobTrips.filter((t) => t.status !== 'Cancelled');
  const required = job.trucksRequired || 1;
  return {
    required,
    dispatched: live.length,
    completed: live.filter((t) => t.status === 'Completed').length,
    remaining: Math.max(0, required - live.length),
  };
}

export function tripCostTotal(trip) {
  return (trip.costs || []).reduce((sum, cost) => sum + (cost.amount || 0), 0);
}

export function estimateDuration(km) {
  if (!km) return '—';
  if (km < 200) return 'Same day';
  const low = Math.max(1, Math.round(km / 500));
  return `${low} – ${low + 1} days`;
}

export function shortPlace(location = '') {
  return location.split(',')[0].replace(/ Port$/, '').trim();
}
