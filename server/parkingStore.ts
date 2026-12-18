import fs from 'node:fs';
import path from 'node:path';
import type { FacilityAlert, ParkingFacilityState, VehicleType } from '../src/shared/types.ts';
import {
  addFacilityAlertInState,
  buildInitialState,
  checkInBayInState,
  checkOutBayInState,
  resolveAlertInState,
  simulateGateEventInState,
  updateBayStatusInState,
  updateZoneRateInState,
} from '../src/shared/parkingEngine.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'parking-state.json');

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadFacilityState(): ParkingFacilityState {
  ensureDir();
  if (!fs.existsSync(DATA_FILE)) {
    const initial = buildInitialState();
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw) as ParkingFacilityState;
  } catch {
    const fallback = buildInitialState();
    fs.writeFileSync(DATA_FILE, JSON.stringify(fallback, null, 2), 'utf8');
    return fallback;
  }
}

export function saveFacilityState(state: ParkingFacilityState): ParkingFacilityState {
  ensureDir();
  const next: ParkingFacilityState = {
    ...state,
    lastUpdated: new Date().toISOString(),
  };
  fs.writeFileSync(DATA_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function resetFacilityState(): ParkingFacilityState {
  return saveFacilityState(buildInitialState());
}

export function checkInBay(
  bayId: string,
  payload: { licensePlate: string; vehicleType: VehicleType; expectedHours: number }
): ParkingFacilityState {
  return saveFacilityState(checkInBayInState(loadFacilityState(), bayId, payload));
}

export function checkOutBay(bayId: string): { state: ParkingFacilityState; receiptFee: number } {
  const { state, receiptFee } = checkOutBayInState(loadFacilityState(), bayId);
  return { state: saveFacilityState(state), receiptFee };
}

export function updateBayStatus(
  bayId: string,
  status: 'available' | 'reserved' | 'maintenance',
  reservedPlate?: string
): ParkingFacilityState {
  return saveFacilityState(updateBayStatusInState(loadFacilityState(), bayId, status, reservedPlate));
}

export function updateZoneRate(
  zoneId: string,
  updates: { hourlyRate?: number; graceMinutes?: number; maxDwellHours?: number }
): ParkingFacilityState {
  return saveFacilityState(updateZoneRateInState(loadFacilityState(), zoneId, updates));
}

export function resolveAlert(alertId: string): ParkingFacilityState {
  return saveFacilityState(resolveAlertInState(loadFacilityState(), alertId));
}

export function addFacilityAlert(
  alert: Omit<FacilityAlert, 'id' | 'createdAt' | 'resolved'>
): ParkingFacilityState {
  return saveFacilityState(addFacilityAlertInState(loadFacilityState(), alert));
}

export function simulateGateEvent(type: 'arrival' | 'departure'): {
  state: ParkingFacilityState;
  message: string;
} {
  const { state, message } = simulateGateEventInState(loadFacilityState(), type);
  return { state: saveFacilityState(state), message };
}
