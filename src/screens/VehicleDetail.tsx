// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
'use client';

import { useRef, useState } from 'react';
import { useNavigate } from '../router';
import { ActivityFeed, Avatar, Badge, Button, Card, DropdownMenu, EmptyState, Icon, LabelValue, Modal, SectionCard, TextField, NotAvailable, orNA } from '../ds';
import { useFleetVehicle } from '../store/features/fleet/useFleetVehicle';
import { useGetFleetAssignedDriverQuery, useGetFleetTripsQuery, useUpdateFleetVehicleMutation } from '../store/features/fleet/fleetApi';
import { fleetDetailHref } from '../domain/fleetLinks';
import { driverDetailHref } from '../domain/driverLinks';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { formatNaira } from '../mock/format';
import { VehicleDetailFrame } from './VehicleDetailFrame';
import { FleetAssignDriverModal as AssignDriverModal, FleetRemoveDriverModal as RemoveDriverModal } from '../components/FleetAssignModals';
import { useToast } from '../components/Toast';
import { MaintenanceModal } from '../components/MaintenanceModal';

function specRows(specs) {
  return [
    ['Engine Type', specs.engineType], ['Engine Capacity', specs.engineCapacity],
    ['Transmission', specs.transmission], ['Fuel Type', specs.fuelType],
    ['Axle Configuration', specs.axleConfig], ['Gross Vehicle Weight', specs.gvw],
    ['Load Capacity', specs.loadCapacity], ['Number of Axles', specs.axles],
    ['Fuel Tank Capacity', specs.fuelTankCapacity], ['Emission Standard', specs.emissionStandard],
    ['Trailer Compatibility', specs.trailerCompatibility],
  ];
}

export function VehicleDetail() {
  const navigate = useNavigate();
  const { truck, isLoading: truckLoading } = useFleetVehicle();
  const { currentData: tripData, error: tripsError, isLoading: tripsLoading } = useGetFleetTripsQuery(truck?.id, { skip: !truck });
  const { currentData: assignedDriverData, error: assignedDriverError } = useGetFleetAssignedDriverQuery(truck?.driverId, { skip: !truck?.driverId, refetchOnMountOrArgChange: true });
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const showToast = useToast();
  const [update, { isLoading: saving }] = useUpdateFleetVehicleMutation();
  const updating = useRef(false);
  const driver = truck?.assignedDriver ? { ...truck.assignedDriver, ...(assignedDriverError ? undefined : assignedDriverData) } : null;
  const trips = tripsError ? undefined : tripData;
  const onTrip = truck?.onTrip || trips?.some((trip) => !['Completed', 'Cancelled', 'Disputed', '—'].includes(trip.status));
  const changesLocked = !trips || onTrip || !truck?.driverKnown;
  const totalEarnings = truck?.totalEarnings ?? null;
  async function saveSetting(fields) {
    if (updating.current) return false;
    updating.current = true;
    try { await update({ id: truck.id, ...fields }).unwrap(); return true; }
    catch (err) { showToast(getApiErrorMessage(err), 'error'); return false; }
    finally { updating.current = false; }
  }

  if (!truck) {
    return (
      <VehicleDetailFrame tab="overview" title="Vehicle not found">
        <EmptyState icon="truck" title="This vehicle could not be found" />
      </VehicleDetailFrame>
    );
  }

  async function saveNotes() {
    if (await saveSetting({ notes: notesDraft })) setNotesOpen(false);
  }

  return (
    <VehicleDetailFrame
      tab="overview"
      title="Truck Details"
      description="View detailed information about this truck, its status, documents, and history."
      rail={
        <>
          {truck.vehicleClass !== 'Trailer' && (
            <SectionCard title="Assigned Driver" action={driver && <Badge tone={driver.status === 'On Trip' ? 'info' : driver.status === 'Available' ? 'success' : 'neutral'} dot>{driver.status}</Badge>}>
              {driver ? (
                <div style={{ display: 'grid', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Avatar name={driver.name} src={driver.photo || undefined} size={52} />
                    <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                      <strong style={{ font: '600 15px/20px var(--tk-font-sans)', color: 'var(--tk-ink-900)' }}>{driver.name}</strong>
                      <span className="tk-meta">{driver.phone}</span>
                      <span className="tk-meta" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {driver.rating != null && <><Icon name="star" filled size={12} color="var(--tk-warning)" />{driver.rating.toFixed(1)} · </>}{[driver.tripsCompleted != null && `${driver.tripsCompleted} trips`, driver.licenseClass !== '—' && driver.licenseClass].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </div>
                  <LabelValue label="Licence" value={driver.licenseNumber} style={{ padding: '4px 0' }} />
                  <LabelValue label="Licence Expiry" value={driver.licenseExpiry} style={{ padding: '4px 0' }} />
                  <Button variant="secondary" icon="user-round" fullWidth onClick={() => navigate(driverDetailHref(driver.id))}>View Driver Profile</Button>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <Button variant="outline" size="sm" icon="repeat" disabled={changesLocked} onClick={() => setAssignOpen(true)}>Replace</Button>
                    <Button variant="danger" size="sm" icon="user-minus" disabled={changesLocked} onClick={() => setRemoveOpen(true)}>Remove</Button>
                  </div>
                  {onTrip && <span className="tk-meta">Driver changes are locked while this truck is on an active trip.</span>}
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 10, justifyItems: 'start' }}>
                  <span className="tk-meta">{truck.driverKnown ? 'No driver is assigned. This truck can’t be dispatched until it has one.' : <NotAvailable />}</span>
                  <Button icon="user-plus" fullWidth disabled={changesLocked} onClick={() => setAssignOpen(true)}>Assign Driver</Button>
                </div>
              )}
            </SectionCard>
          )}
          <Card style={{ display: 'grid', gap: 10 }}>
            <h3 className="tk-title" style={{ margin: 0, fontSize: 14 }}>Status & Actions</h3>
            <div style={{ position: 'relative' }}>
              <Button fullWidth variant="outline" iconRight="chevron-down" aria-haspopup="menu" aria-expanded={statusMenuOpen} aria-label={`Status: ${truck.status}. Change status`} disabled={saving} onClick={() => setStatusMenuOpen((v) => !v)}>{truck.status}</Button>
              {statusMenuOpen && (
                <div style={{ position: 'absolute', left: 0, right: 0, top: 'calc(100% + 6px)' }}>
                  <DropdownMenu width={240} label="Change status" onClose={() => setStatusMenuOpen(false)} items={['Active', 'In Maintenance', 'Inactive'].map((s) => ({
                    label: s, trailing: s === truck.status ? <Icon name="check" size={16} color="var(--tk-blue)" /> : undefined,
                    disabled: s === truck.status,
                    onClick: () => { if (s === 'In Maintenance') setMaintenanceOpen(true); else saveSetting({ status: s }); },
                  }))} />
                </div>
              )}
            </div>
            <Button fullWidth variant="outline" icon="wrench" disabled={saving} onClick={() => setMaintenanceOpen(true)}>Request Maintenance</Button>
            <Button fullWidth variant="outline" icon="file-text" onClick={() => navigate(fleetDetailHref(truck.id, 'documents'))}>View Documents</Button>
            <Button fullWidth variant="danger" icon="power" disabled={saving} onClick={() => saveSetting({ status: truck.status === 'Inactive' ? 'Active' : 'Inactive' })}>{truck.status === 'Inactive' ? 'Activate Truck' : 'Deactivate Truck'}</Button>
          </Card>
          <Card style={{ display: 'grid', gap: 6 }}>
            <h3 className="tk-title" style={{ margin: 0, fontSize: 14 }}>Fleet Summary</h3>
            <LabelValue loading={truckLoading || tripsLoading} label="Total Trips" value={trips?.length} />
            <LabelValue label="Total Distance" value={truck.odometer === null ? '—' : `${truck.odometer.toLocaleString()} km`} />
            <LabelValue label="Total Earnings" value={totalEarnings === null ? '—' : formatNaira(totalEarnings)} />
            <LabelValue label="Average Fuel Consumption" value={truck.averageFuelConsumption} />
          </Card>
          <Card style={{ display: 'grid', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="tk-title" style={{ margin: 0, fontSize: 14 }}>Recent Activity</h3>
              <button type="button" onClick={() => navigate(fleetDetailHref(truck.id, 'activity'))} style={{ border: 0, background: 'transparent', color: 'var(--tk-blue)', font: '600 12px/1 var(--tk-font-sans)', cursor: 'pointer' }}>View All</button>
            </div>
            {truck.activityLog?.length ? (
              <ActivityFeed items={truck.activityLog.slice(0, 4).map((a) => ({ text: `${a.title} — ${a.detail}`, time: a.time }))} />
            ) : <NotAvailable />}
          </Card>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div>
          <h3 className="tk-title" style={{ fontSize: 15 }}>Vehicle Information</h3>
          <div>
            <LabelValue label="Vehicle Type" value={truck.type} />
            <LabelValue label="Make" value={truck.make} />
            <LabelValue label="Model" value={truck.model} />
            <LabelValue label="Year of Manufacture" value={truck.year} />
            <LabelValue label="Chassis / VIN" value={truck.vin} />
            {truck.engineNumber && <LabelValue label="Engine Number" value={truck.engineNumber} />}
            <LabelValue label="Color" value={truck.color} />
            <LabelValue label="Ownership" value={truck.ownership} />
            <LabelValue label="Insurance Expiry" value={truck.insuranceExpiry} />
            <LabelValue label="Road Worthiness Expiry" value={truck.roadWorthinessExpiry} />
          </div>
        </div>
        <div>
          <h3 className="tk-title" style={{ fontSize: 15 }}>Specifications</h3>
          <div>
            {specRows(truck.specs).map(([label, value]) => <LabelValue key={label} label={label} value={value} />)}
          </div>
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <Card tone="sunk" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
            <div>
              <h3 className="tk-title" style={{ fontSize: 14, margin: '0 0 4px' }}>Additional Notes</h3>
              <p style={{ margin: 0, font: '400 13px/20px var(--tk-font-sans)', color: 'var(--tk-ink-500)' }}>{orNA(truck.notes)}</p>
            </div>
            <Button variant="outline" size="sm" icon="pencil" onClick={() => { setNotesDraft(truck.notes || ''); setNotesOpen(true); }}>Edit Notes</Button>
          </Card>
        </div>
      </div>
      {truck.photos?.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h3 className="tk-title" style={{ fontSize: 15 }}>Photos</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
            {truck.photos.map((p) => (
              <figure key={p.url} style={{ margin: 0 }}>
                <img src={p.url} alt={p.label && p.label !== '—' ? `${truck.plate} ${p.label}` : `${truck.plate} photo`} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 'var(--tk-r-md)', border: '1px solid var(--tk-line)' }} />
                {p.label && p.label !== '—' && <figcaption className="tk-meta">{p.label}</figcaption>}
              </figure>
            ))}
          </div>
        </div>
      )}
      <AssignDriverModal truck={truck} open={assignOpen} onClose={() => setAssignOpen(false)} onDone={(d) => { setAssignOpen(false); showToast(`${d?.name || 'Driver'} assigned to ${truck.plate}.`); }} />
      <RemoveDriverModal truck={truck} open={removeOpen} onClose={() => setRemoveOpen(false)} onDone={() => { setRemoveOpen(false); showToast(`Driver removed from ${truck.plate}.`); }} />
      <MaintenanceModal key={truck.id + String(maintenanceOpen)} open={maintenanceOpen} onClose={() => setMaintenanceOpen(false)} truckId={truck.id} />
      <Modal open={notesOpen} onClose={() => setNotesOpen(false)} closable={!saving} title="Edit Notes" width={440}
        footer={<><Button variant="outline" disabled={saving} onClick={() => setNotesOpen(false)}>Cancel</Button><Button disabled={saving} onClick={saveNotes}>Save</Button></>}>
        <TextField label="Additional Notes" value={notesDraft} onChange={(e) => setNotesDraft(e.target.value)} />
      </Modal>
    </VehicleDetailFrame>
  );
}
