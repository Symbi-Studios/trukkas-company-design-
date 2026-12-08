'use client';

import { createContext, useContext } from 'react';
import { useParams } from '../../../router';
import { useGetFleetQuery, useGetFleetVehicleQuery } from './fleetApi';

export const FleetVehicleContext = createContext<string | null>(null);
export function useFleetVehicle() {
  const requestedId = useContext(FleetVehicleContext);
  const params = useParams();
  const id = requestedId ?? params.vehicleId;
  const legacy = useGetFleetQuery(undefined, { skip: requestedId !== null, refetchOnMountOrArgChange: true });
  const legacyError = requestedId === null ? legacy.error : undefined;
  // A failed refresh keeps the last loaded list and truck (RTK keeps currentData
  // on error); the frame shows a "couldn't refresh" banner instead of "not found".
  const legacyTruck = requestedId === null ? legacy.currentData?.find((item: { id: string; plate: string }) => item.id === id || item.plate.replace(/\s+/g, '-') === id) : null;
  const vehicleId = requestedId !== null ? id : legacyTruck?.id;
  const result = useGetFleetVehicleQuery(vehicleId, { skip: !vehicleId, refetchOnMountOrArgChange: true });
  const refetch = () => { if (requestedId === null) legacy.refetch(); if (vehicleId) result.refetch(); };
  return { ...result, refetch, truck: result.currentData ?? null, vehicleId: vehicleId ?? id, isLoading: requestedId === null && legacy.isLoading || result.isLoading, error: result.error ?? legacyError };
}
