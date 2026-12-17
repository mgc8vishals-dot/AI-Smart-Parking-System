import fs from 'node:fs';
import path from 'node:path';
import type {
  BayStatus,
  BayType,
  FacilityAlert,
  HourlyTrendPoint,
  ParkingBay,
  ParkingFacilityState,
  ParkingSession,
  ParkingZone,
  VehicleType,
} from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'parking-state.json');

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

function hoursAheadIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

function buildInitialState(): ParkingFacilityState {
  const zones: ParkingZone[] = [
    {
      id: 'zone-p1',
      name: 'Level P1 — Main Garage',
      shortCode: 'P1',
      description: 'Covered underground bays adjacent to North & South Tower elevators.',
      hourlyRate: 5.5,
      graceMinutes: 15,
      maxDwellHours: 8,
      floorLevel: 'Level B1',
    },
    {
      id: 'zone-ev',
      name: 'Zone EV — Fast Charge Plaza',
      shortCode: 'EV',
      description: 'Outdoor 150kW DC and 22kW AC smart-metered electric vehicle bays.',
      hourlyRate: 7.0,
      graceMinutes: 10,
      maxDwellHours: 4,
      floorLevel: 'Ground Plaza',
    },
    {
      id: 'zone-r1',
      name: 'Deck R1 — Rooftop Express',
      shortCode: 'R1',
      description: 'Open-air short-stay and overflow deck with direct skybridge access.',
      hourlyRate: 3.75,
      graceMinutes: 20,
      maxDwellHours: 12,
      floorLevel: 'Roof Deck',
    },
  ];

  const samplePlates = [
    '7TRK904', '8XLP219', '9EVQ442', '6MNB810', '5HJK302', '9ZWA771',
    '4CRD158', '8PLM620', '7VGT905', '9KLM334', '6QWE112', '8RTY540',
    '5UIO887', '7ASD293', '9FGH418', '6JKL756', '8ZXC601', '4VBN929',
    '7NMQ385', '8WEC512', '9EVX104', '6EVB773', '8EVC339', '9EVD612',
    '5TYU448', '7GHJ205', '6BNM831', '8QAZ194',
  ];

  const vehicleTypes: VehicleType[] = ['sedan', 'suv', 'compact', 'ev', 'van'];
  const bays: ParkingBay[] = [];
  const activeSessions: ParkingSession[] = [];
  let plateIdx = 0;

  const createZoneBays = (
    zone: ParkingZone,
    prefix: string,
    rows: Array<'A' | 'B'>,
    perRow: number,
    occupiedIndices: Set<number>,
    reservedIndices: Set<number>,
    maintenanceIndices: Set<number>,
    overstayIndices: Set<number>,
    evSet: Set<number>,
    accessibleSet: Set<number>
  ) => {
    let idx = 0;
    for (const row of rows) {
      for (let pos = 1; pos <= perRow; pos++) {
        idx++;
        const code = `${prefix}-${row}${String(pos).padStart(2, '0')}`;
        const id = code.toLowerCase();
        const bayType: BayType = evSet.has(idx)
          ? 'ev'
          : accessibleSet.has(idx)
            ? 'accessible'
            : idx % 5 === 0
              ? 'compact'
              : 'standard';

        let status: BayStatus = 'available';
        if (maintenanceIndices.has(idx)) status = 'maintenance';
        else if (reservedIndices.has(idx)) status = 'reserved';
        else if (occupiedIndices.has(idx)) status = 'occupied';

        const bay: ParkingBay = {
          id,
          code,
          zoneId: zone.id,
          row,
          position: pos,
          bayType,
          status,
          chargerKw: bayType === 'ev' ? (idx % 2 === 0 ? 150 : 22) : undefined,
          sensorHealth: idx === 19 && zone.id === 'zone-p1' ? 'calibrating' : 'nominal',
        };

        if (status === 'occupied') {
          const plate = samplePlates[plateIdx % samplePlates.length];
          plateIdx++;
          const isOverstay = overstayIndices.has(idx);
          const dwellHours = isOverstay ? zone.maxDwellHours + 1.6 : 0.75 + ((idx * 37) % 240) / 60;
          const entryTime = hoursAgoIso(dwellHours);
          const expectedExitTime = isOverstay ? hoursAgoIso(1.1) : hoursAheadIso(1.5);
          const vType: VehicleType = bayType === 'ev' ? 'ev' : vehicleTypes[idx % vehicleTypes.length];

          bay.licensePlate = plate;
          bay.vehicleType = vType;
          bay.entryTime = entryTime;
          bay.expectedExitTime = expectedExitTime;
          bay.overstayFlag = isOverstay;

          const mins = Math.round(dwellHours * 60);
          activeSessions.push({
            id: `sess-${id}`,
            bayId: id,
            bayCode: code,
            zoneId: zone.id,
            zoneName: zone.name,
            licensePlate: plate,
            vehicleType: vType,
            entryTime,
            durationMinutes: mins,
            feeAmount: Number(((mins / 60) * zone.hourlyRate).toFixed(2)),
            status: isOverstay ? 'overstay' : 'active',
          });
        } else if (status === 'reserved') {
          bay.licensePlate = samplePlates[plateIdx % samplePlates.length];
          plateIdx++;
          bay.expectedExitTime = hoursAheadIso(2.5);
        }

        bays.push(bay);
      }
    }
  };

  // Level P1: 24 bays (2 rows x 12) - high occupancy (19 occupied, 1 reserved, 1 maintenance, 3 available)
  createZoneBays(
    zones[0],
    'P1',
    ['A', 'B'],
    12,
    new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15, 16, 17, 18, 20, 21, 22]),
    new Set([11]),
    new Set([19]),
    new Set([6, 17]),
    new Set([]),
    new Set([1, 13])
  );

  // Zone EV: 16 bays (2 rows x 8) - 10 occupied, 2 reserved, 4 available
  createZoneBays(
    zones[1],
    'EV',
    ['A', 'B'],
    8,
    new Set([1, 2, 3, 4, 6, 9, 10, 11, 12, 14]),
    new Set([5, 13]),
    new Set([]),
    new Set([4]),
    new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
    new Set([])
  );

  // Deck R1: 20 bays (2 rows x 10) - low occupancy (7 occupied, 1 reserved, 12 available)
  createZoneBays(
    zones[2],
    'R1',
    ['A', 'B'],
    10,
    new Set([1, 2, 4, 6, 11, 12, 15]),
    new Set([3]),
    new Set([]),
    new Set([]),
    new Set([]),
    new Set([1, 11])
  );

  const completedSessions: ParkingSession[] = [
    {
      id: 'sess-comp-101',
      bayId: 'p1-a12',
      bayCode: 'P1-A12',
      zoneId: 'zone-p1',
      zoneName: 'Level P1 — Main Garage',
      licensePlate: '7JKL502',
      vehicleType: 'sedan',
      entryTime: hoursAgoIso(5.4),
      exitTime: hoursAgoIso(1.2),
      durationMinutes: 252,
      feeAmount: 23.1,
      status: 'completed',
    },
    {
      id: 'sess-comp-102',
      bayId: 'ev-a08',
      bayCode: 'EV-A08',
      zoneId: 'zone-ev',
      zoneName: 'Zone EV — Fast Charge Plaza',
      licensePlate: '9EVA881',
      vehicleType: 'ev',
      entryTime: hoursAgoIso(3.8),
      exitTime: hoursAgoIso(0.9),
      durationMinutes: 174,
      feeAmount: 20.3,
      status: 'completed',
    },
    {
      id: 'sess-comp-103',
      bayId: 'r1-b08',
      bayCode: 'R1-B08',
      zoneId: 'zone-r1',
      zoneName: 'Deck R1 — Rooftop Express',
      licensePlate: '4GHB219',
      vehicleType: 'suv',
      entryTime: hoursAgoIso(4.5),
      exitTime: hoursAgoIso(2.0),
      durationMinutes: 150,
      feeAmount: 9.38,
      status: 'completed',
    },
    {
      id: 'sess-comp-104',
      bayId: 'p1-b12',
      bayCode: 'P1-B12',
      zoneId: 'zone-p1',
      zoneName: 'Level P1 — Main Garage',
      licensePlate: '8QRS314',
      vehicleType: 'compact',
      entryTime: hoursAgoIso(6.2),
      exitTime: hoursAgoIso(3.4),
      durationMinutes: 168,
      feeAmount: 15.4,
      status: 'completed',
    },
    {
      id: 'sess-comp-105',
      bayId: 'r1-a09',
      bayCode: 'R1-A09',
      zoneId: 'zone-r1',
      zoneName: 'Deck R1 — Rooftop Express',
      licensePlate: '6WXY902',
      vehicleType: 'van',
      entryTime: hoursAgoIso(7.0),
      exitTime: hoursAgoIso(4.1),
      durationMinutes: 174,
      feeAmount: 10.88,
      status: 'completed',
    },
  ];

  const alerts: FacilityAlert[] = [
    {
      id: 'alert-p1-cap',
      severity: 'critical',
      title: 'Level P1 approaching capacity (79% occupied)',
      detail: 'Only 3 open bays remain on Level P1 while Deck R1 has 12 available bays. Dynamic gate signage routing recommended.',
      zoneId: 'zone-p1',
      createdAt: hoursAgoIso(0.35),
      resolved: false,
    },
    {
      id: 'alert-overstay-p1a06',
      severity: 'warning',
      title: 'Overstay threshold exceeded in P1-A06',
      detail: 'Vehicle has exceeded the 8.0h max dwell policy by 1h 36m.',
      zoneId: 'zone-p1',
      bayCode: 'P1-A06',
      createdAt: hoursAgoIso(0.9),
      resolved: false,
    },
    {
      id: 'alert-ev-idle',
      severity: 'warning',
      title: 'EV fast charger idle overstay in EV-A04',
      detail: '150kW DC bay EV-A04 exceeded 4.0h max dwell; charging session appears idle.',
      zoneId: 'zone-ev',
      bayCode: 'EV-A04',
      createdAt: hoursAgoIso(0.6),
      resolved: false,
    },
    {
      id: 'alert-sensor-p1b07',
      severity: 'info',
      title: 'Ultrasonic bay sensor recalibrating in P1-B07',
      detail: 'Scheduled maintenance flag active for ceiling sensor unit P1-B07.',
      zoneId: 'zone-p1',
      bayCode: 'P1-B07',
      createdAt: hoursAgoIso(1.4),
      resolved: false,
    },
  ];

  const hourlyTrend: HourlyTrendPoint[] = [
    { hour: '06:00', actualOccupancyPct: 18, predictedOccupancyPct: 20, arrivals: 11, departures: 2 },
    { hour: '08:00', actualOccupancyPct: 48, predictedOccupancyPct: 45, arrivals: 24, departures: 6 },
    { hour: '10:00', actualOccupancyPct: 72, predictedOccupancyPct: 70, arrivals: 22, departures: 8 },
    { hour: '12:00', actualOccupancyPct: 84, predictedOccupancyPct: 82, arrivals: 19, departures: 12 },
    { hour: '14:00', actualOccupancyPct: 78, predictedOccupancyPct: 80, arrivals: 14, departures: 18 },
    { hour: '16:00', actualOccupancyPct: 68, predictedOccupancyPct: 65, arrivals: 12, departures: 18 },
    { hour: '18:00', actualOccupancyPct: 60, predictedOccupancyPct: 58, arrivals: 10, departures: 15 },
    { hour: '20:00', actualOccupancyPct: 42, predictedOccupancyPct: 44, arrivals: 6, departures: 17 },
    { hour: '22:00', actualOccupancyPct: 24, predictedOccupancyPct: 26, arrivals: 3, departures: 14 },
  ];

  return {
    facilityName: 'Metro Center Smart Parking Hub',
    lastUpdated: new Date().toISOString(),
    zones,
    bays,
    sessions: [...activeSessions, ...completedSessions],
    alerts,
    hourlyTrend,
  };
}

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
  const initial = buildInitialState();
  return saveFacilityState(initial);
}

export function checkInBay(
  bayId: string,
  payload: { licensePlate: string; vehicleType: VehicleType; expectedHours: number }
): ParkingFacilityState {
  const state = loadFacilityState();
  const bay = state.bays.find((b) => b.id === bayId);
  if (!bay) throw new Error('Bay not found');
  if (bay.status === 'occupied') throw new Error('Bay is already occupied');
  if (bay.status === 'maintenance') throw new Error('Bay is under maintenance');

  const zone = state.zones.find((z) => z.id === bay.zoneId);
  if (!zone) throw new Error('Zone not found');

  const plate = payload.licensePlate.trim().toUpperCase().slice(0, 12);
  if (!plate) throw new Error('License plate is required');

  const nowIso = new Date().toISOString();
  const expectedExitTime = hoursAheadIso(Math.max(0.5, payload.expectedHours || 2));

  bay.status = 'occupied';
  bay.licensePlate = plate;
  bay.vehicleType = payload.vehicleType;
  bay.entryTime = nowIso;
  bay.expectedExitTime = expectedExitTime;
  bay.overstayFlag = false;

  const newSession: ParkingSession = {
    id: `sess-${Date.now()}-${bay.code}`,
    bayId: bay.id,
    bayCode: bay.code,
    zoneId: zone.id,
    zoneName: zone.name,
    licensePlate: plate,
    vehicleType: payload.vehicleType,
    entryTime: nowIso,
    durationMinutes: 15,
    feeAmount: Number((0.25 * zone.hourlyRate).toFixed(2)),
    status: 'active',
  };

  state.sessions.unshift(newSession);
  return saveFacilityState(state);
}

export function checkOutBay(bayId: string): { state: ParkingFacilityState; receiptFee: number } {
  const state = loadFacilityState();
  const bay = state.bays.find((b) => b.id === bayId);
  if (!bay) throw new Error('Bay not found');
  if (bay.status !== 'occupied') throw new Error('Bay is not currently occupied');

  const zone = state.zones.find((z) => z.id === bay.zoneId);
  if (!zone) throw new Error('Zone not found');

  const entryMs = bay.entryTime ? new Date(bay.entryTime).getTime() : Date.now() - 3600_000;
  const elapsedMinutes = Math.max(15, Math.round((Date.now() - entryMs) / 60_000));
  const billableHours = Math.max(0.5, elapsedMinutes / 60);
  const feeAmount = Number((billableHours * zone.hourlyRate).toFixed(2));

  const activeSess = state.sessions.find((s) => s.bayId === bay.id && (s.status === 'active' || s.status === 'overstay'));
  if (activeSess) {
    activeSess.exitTime = new Date().toISOString();
    activeSess.durationMinutes = elapsedMinutes;
    activeSess.feeAmount = feeAmount;
    activeSess.status = 'completed';
  }

  bay.status = 'available';
  bay.licensePlate = undefined;
  bay.vehicleType = undefined;
  bay.entryTime = undefined;
  bay.expectedExitTime = undefined;
  bay.overstayFlag = false;

  const updated = saveFacilityState(state);
  return { state: updated, receiptFee: feeAmount };
}

export function updateBayStatus(
  bayId: string,
  status: 'available' | 'reserved' | 'maintenance',
  reservedPlate?: string
): ParkingFacilityState {
  const state = loadFacilityState();
  const bay = state.bays.find((b) => b.id === bayId);
  if (!bay) throw new Error('Bay not found');
  if (bay.status === 'occupied') {
    throw new Error('Check out the active vehicle before changing bay status');
  }

  bay.status = status;
  bay.licensePlate = status === 'reserved' ? (reservedPlate?.trim().toUpperCase() || 'RES-HOLD') : undefined;
  bay.entryTime = undefined;
  bay.expectedExitTime = status === 'reserved' ? hoursAheadIso(2) : undefined;
  bay.overstayFlag = false;
  bay.sensorHealth = status === 'maintenance' ? 'calibrating' : 'nominal';

  return saveFacilityState(state);
}

export function updateZoneRate(
  zoneId: string,
  updates: { hourlyRate?: number; graceMinutes?: number; maxDwellHours?: number }
): ParkingFacilityState {
  const state = loadFacilityState();
  const zone = state.zones.find((z) => z.id === zoneId);
  if (!zone) throw new Error('Zone not found');

  if (typeof updates.hourlyRate === 'number' && updates.hourlyRate >= 0 && updates.hourlyRate <= 100) {
    zone.hourlyRate = Number(updates.hourlyRate.toFixed(2));
  }
  if (typeof updates.graceMinutes === 'number' && updates.graceMinutes >= 0 && updates.graceMinutes <= 120) {
    zone.graceMinutes = Math.round(updates.graceMinutes);
  }
  if (typeof updates.maxDwellHours === 'number' && updates.maxDwellHours >= 1 && updates.maxDwellHours <= 72) {
    zone.maxDwellHours = Math.round(updates.maxDwellHours);
  }

  return saveFacilityState(state);
}

export function resolveAlert(alertId: string): ParkingFacilityState {
  const state = loadFacilityState();
  const alert = state.alerts.find((a) => a.id === alertId);
  if (!alert) throw new Error('Alert not found');
  alert.resolved = true;
  return saveFacilityState(state);
}

export function addFacilityAlert(alert: Omit<FacilityAlert, 'id' | 'createdAt' | 'resolved'>): ParkingFacilityState {
  const state = loadFacilityState();
  state.alerts.unshift({
    ...alert,
    id: `alert-${Date.now()}`,
    createdAt: new Date().toISOString(),
    resolved: false,
  });
  return saveFacilityState(state);
}

export function simulateGateEvent(type: 'arrival' | 'departure'): {
  state: ParkingFacilityState;
  message: string;
} {
  const state = loadFacilityState();
  if (type === 'arrival') {
    const openBays = state.bays.filter((b) => b.status === 'available');
    if (openBays.length === 0) {
      throw new Error('Facility is at 100% capacity — no available bays for incoming arrival');
    }
    const target = openBays[Math.floor(Math.random() * openBays.length)];
    const randomPlate = `${Math.floor(4 + Math.random() * 6)}${String.fromCharCode(
      65 + Math.floor(Math.random() * 26),
      65 + Math.floor(Math.random() * 26),
      65 + Math.floor(Math.random() * 26)
    )}${Math.floor(100 + Math.random() * 900)}`;
    const vType: VehicleType = target.bayType === 'ev' ? 'ev' : (['sedan', 'suv', 'compact'] as VehicleType[])[Math.floor(Math.random() * 3)];
    const updated = checkInBay(target.id, {
      licensePlate: randomPlate,
      vehicleType: vType,
      expectedHours: 2.5,
    });
    return {
      state: updated,
      message: `Gate entry recorded: ${randomPlate} assigned to bay ${target.code}`,
    };
  }

  const occupiedBays = state.bays.filter((b) => b.status === 'occupied');
  if (occupiedBays.length === 0) {
    throw new Error('No occupied bays available for departure');
  }
  const target = occupiedBays[Math.floor(Math.random() * occupiedBays.length)];
  const plate = target.licensePlate || 'Vehicle';
  const { state: updated, receiptFee } = checkOutBay(target.id);
  return {
    state: updated,
    message: `Gate exit processed: ${plate} departed bay ${target.code} ($${receiptFee.toFixed(2)})`,
  };
}
