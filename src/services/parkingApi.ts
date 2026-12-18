import type {
  FacilityAlert,
  OptimizationPlan,
  ParkingFacilityState,
  VehicleType,
  VisionInspectionResult,
} from '../shared/types';
import {
  addFacilityAlertInState,
  buildInitialState,
  checkInBayInState,
  checkOutBayInState,
  resolveAlertInState,
  simulateGateEventInState,
  updateBayStatusInState,
  updateZoneRateInState,
} from '../shared/parkingEngine';

const STORAGE_KEY = 'parkgrid_facility_state_v1';

let backendAvailable: boolean | null = null;

function readLocalState(): ParkingFacilityState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as ParkingFacilityState;
    }
  } catch {
    // ignore corrupted local storage
  }
  const initial = buildInitialState();
  writeLocalState(initial);
  return initial;
}

function writeLocalState(state: ParkingFacilityState): ParkingFacilityState {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
  return state;
}

async function parseJsonSafe<T>(res: Response): Promise<{ ok: boolean; data?: T; error?: string; isNotJson?: boolean }> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      isNotJson: true,
      error: text.slice(0, 140) || `HTTP ${res.status}`,
    };
  }
  try {
    const parsed = JSON.parse(text) as T & { error?: string };
    if (!res.ok) {
      return { ok: false, error: parsed.error || `Request failed (${res.status})` };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, isNotJson: true, error: `Invalid server response (${res.status})` };
  }
}

export async function loadFacility(): Promise<ParkingFacilityState> {
  if (backendAvailable === false) {
    return readLocalState();
  }
  try {
    const res = await fetch('/api/parking/state');
    const parsed = await parseJsonSafe<ParkingFacilityState>(res);
    if (parsed.ok && parsed.data) {
      backendAvailable = true;
      return parsed.data;
    }
    if (res.status === 404 || parsed.isNotJson) {
      backendAvailable = false;
      return readLocalState();
    }
    throw new Error(parsed.error || 'Failed to load facility state');
  } catch (err) {
    if (backendAvailable === null) {
      backendAvailable = false;
      return readLocalState();
    }
    throw err;
  }
}

export async function checkInVehicle(
  currentState: ParkingFacilityState,
  bayId: string,
  payload: { licensePlate: string; vehicleType: VehicleType; expectedHours: number }
): Promise<ParkingFacilityState> {
  if (backendAvailable === false) {
    return writeLocalState(checkInBayInState(currentState, bayId, payload));
  }
  const res = await fetch(`/api/parking/bays/${bayId}/checkin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const parsed = await parseJsonSafe<ParkingFacilityState>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  if (res.status === 404 || parsed.isNotJson) {
    backendAvailable = false;
    return writeLocalState(checkInBayInState(currentState, bayId, payload));
  }
  throw new Error(parsed.error || 'Check-in failed');
}

export async function checkOutVehicle(
  currentState: ParkingFacilityState,
  bayId: string
): Promise<{ state: ParkingFacilityState; receiptFee: number }> {
  if (backendAvailable === false) {
    const result = checkOutBayInState(currentState, bayId);
    writeLocalState(result.state);
    return result;
  }
  const res = await fetch(`/api/parking/bays/${bayId}/checkout`, { method: 'POST' });
  const parsed = await parseJsonSafe<{ state: ParkingFacilityState; receiptFee: number }>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  if (res.status === 404 || parsed.isNotJson) {
    backendAvailable = false;
    const result = checkOutBayInState(currentState, bayId);
    writeLocalState(result.state);
    return result;
  }
  throw new Error(parsed.error || 'Check-out failed');
}

export async function updateBayStatusApi(
  currentState: ParkingFacilityState,
  bayId: string,
  status: 'available' | 'reserved' | 'maintenance',
  reservedPlate?: string
): Promise<ParkingFacilityState> {
  if (backendAvailable === false) {
    return writeLocalState(updateBayStatusInState(currentState, bayId, status, reservedPlate));
  }
  const res = await fetch(`/api/parking/bays/${bayId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, reservedPlate }),
  });
  const parsed = await parseJsonSafe<ParkingFacilityState>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  if (res.status === 404 || parsed.isNotJson) {
    backendAvailable = false;
    return writeLocalState(updateBayStatusInState(currentState, bayId, status, reservedPlate));
  }
  throw new Error(parsed.error || 'Status update failed');
}

export async function updateZonePolicyApi(
  currentState: ParkingFacilityState,
  zoneId: string,
  updates: { hourlyRate?: number; graceMinutes?: number; maxDwellHours?: number }
): Promise<ParkingFacilityState> {
  if (backendAvailable === false) {
    return writeLocalState(updateZoneRateInState(currentState, zoneId, updates));
  }
  const res = await fetch(`/api/parking/zones/${zoneId}/rate`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  const parsed = await parseJsonSafe<ParkingFacilityState>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  if (res.status === 404 || parsed.isNotJson) {
    backendAvailable = false;
    return writeLocalState(updateZoneRateInState(currentState, zoneId, updates));
  }
  throw new Error(parsed.error || 'Tariff update failed');
}

export async function resolveAlertApi(
  currentState: ParkingFacilityState,
  alertId: string
): Promise<ParkingFacilityState> {
  if (backendAvailable === false) {
    return writeLocalState(resolveAlertInState(currentState, alertId));
  }
  const res = await fetch(`/api/parking/alerts/${alertId}/resolve`, { method: 'POST' });
  const parsed = await parseJsonSafe<ParkingFacilityState>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  if (res.status === 404 || parsed.isNotJson) {
    backendAvailable = false;
    return writeLocalState(resolveAlertInState(currentState, alertId));
  }
  throw new Error(parsed.error || 'Failed to resolve alert');
}

export async function createAlertApi(
  currentState: ParkingFacilityState,
  payload: Omit<FacilityAlert, 'id' | 'createdAt' | 'resolved'>
): Promise<ParkingFacilityState> {
  if (backendAvailable === false) {
    return writeLocalState(addFacilityAlertInState(currentState, payload));
  }
  const res = await fetch('/api/parking/alerts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const parsed = await parseJsonSafe<ParkingFacilityState>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  if (res.status === 404 || parsed.isNotJson) {
    backendAvailable = false;
    return writeLocalState(addFacilityAlertInState(currentState, payload));
  }
  throw new Error(parsed.error || 'Failed to create alert');
}

export async function simulateGateApi(
  currentState: ParkingFacilityState,
  type: 'arrival' | 'departure'
): Promise<{ state: ParkingFacilityState; message: string }> {
  if (backendAvailable === false) {
    const result = simulateGateEventInState(currentState, type);
    writeLocalState(result.state);
    return result;
  }
  const res = await fetch('/api/parking/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type }),
  });
  const parsed = await parseJsonSafe<{ state: ParkingFacilityState; message: string }>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  if (res.status === 404 || parsed.isNotJson) {
    backendAvailable = false;
    const result = simulateGateEventInState(currentState, type);
    writeLocalState(result.state);
    return result;
  }
  throw new Error(parsed.error || 'Gate simulation failed');
}

export async function resetFacilityApi(): Promise<ParkingFacilityState> {
  if (backendAvailable === false) {
    return writeLocalState(buildInitialState());
  }
  const res = await fetch('/api/parking/reset', { method: 'POST' });
  const parsed = await parseJsonSafe<ParkingFacilityState>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  if (res.status === 404 || parsed.isNotJson) {
    backendAvailable = false;
    return writeLocalState(buildInitialState());
  }
  throw new Error(parsed.error || 'Reset failed');
}

export async function requestOptimizationPlan(state: ParkingFacilityState): Promise<OptimizationPlan> {
  const res = await fetch('/api/ai/optimize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state }),
  });
  const parsed = await parseJsonSafe<OptimizationPlan>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  throw new Error(
    parsed.isNotJson
      ? 'AI endpoint unavailable on this host. Ensure server.ts or Vercel API routes are active.'
      : parsed.error || 'Optimization AI failed'
  );
}

export async function askAdvisorApi(
  question: string,
  state: ParkingFacilityState
): Promise<string> {
  const res = await fetch('/api/ai/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, state }),
  });
  const parsed = await parseJsonSafe<{ answer: string }>(res);
  if (parsed.ok && parsed.data) return parsed.data.answer;
  throw new Error(
    parsed.isNotJson
      ? 'AI endpoint unavailable on this host. Ensure server.ts or Vercel API routes are active.'
      : parsed.error || 'Advisor AI failed'
  );
}

export async function inspectVisionFeedApi(payload: {
  cameraName: string;
  imageBase64: string;
  mimeType: string;
}): Promise<VisionInspectionResult> {
  const res = await fetch('/api/ai/vision-inspect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const parsed = await parseJsonSafe<VisionInspectionResult>(res);
  if (parsed.ok && parsed.data) return parsed.data;
  throw new Error(
    parsed.isNotJson
      ? 'Vision AI endpoint unavailable on this host. Ensure server.ts or Vercel API routes are active.'
      : parsed.error || 'Vision AI inspection failed'
  );
}
