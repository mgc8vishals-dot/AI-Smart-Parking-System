export type BayStatus = 'available' | 'occupied' | 'reserved' | 'maintenance';
export type BayType = 'standard' | 'ev' | 'accessible' | 'compact';
export type VehicleType = 'sedan' | 'suv' | 'ev' | 'compact' | 'van';

export interface ParkingZone {
  id: string;
  name: string;
  shortCode: string;
  description: string;
  hourlyRate: number;
  graceMinutes: number;
  maxDwellHours: number;
  floorLevel: string;
}

export interface ParkingBay {
  id: string;
  code: string;
  zoneId: string;
  row: 'A' | 'B' | 'C' | 'D';
  position: number;
  bayType: BayType;
  status: BayStatus;
  chargerKw?: number;
  licensePlate?: string;
  vehicleType?: VehicleType;
  entryTime?: string;
  expectedExitTime?: string;
  overstayFlag?: boolean;
  sensorHealth: 'nominal' | 'calibrating';
}

export interface ParkingSession {
  id: string;
  bayId: string;
  bayCode: string;
  zoneId: string;
  zoneName: string;
  licensePlate: string;
  vehicleType: VehicleType;
  entryTime: string;
  exitTime?: string;
  durationMinutes: number;
  feeAmount: number;
  status: 'active' | 'completed' | 'overstay';
}

export interface FacilityAlert {
  id: string;
  severity: 'warning' | 'critical' | 'info';
  title: string;
  detail: string;
  zoneId: string;
  bayCode?: string;
  createdAt: string;
  resolved: boolean;
}

export interface HourlyTrendPoint {
  hour: string;
  actualOccupancyPct: number;
  predictedOccupancyPct: number;
  arrivals: number;
  departures: number;
}

export interface ParkingFacilityState {
  facilityName: string;
  lastUpdated: string;
  zones: ParkingZone[];
  bays: ParkingBay[];
  sessions: ParkingSession[];
  alerts: FacilityAlert[];
  hourlyTrend: HourlyTrendPoint[];
}

export interface VisionInspectionResult {
  cameraName: string;
  totalSpacesDetected: number;
  occupiedCount: number;
  availableCount: number;
  occupancyRatePct: number;
  evBaysAvailable: number;
  accessibleBaysAvailable: number;
  anomalies: Array<{
    location: string;
    issue: string;
    severity: 'low' | 'medium' | 'high';
  }>;
  summary: string;
  recommendedAction: string;
}

export interface OptimizationRecommendation {
  id: string;
  title: string;
  category: 'pricing' | 'routing' | 'ev_management' | 'enforcement';
  zoneId: string;
  rationale: string;
  suggestedHourlyRate?: number;
  expectedImpact: string;
}

export interface OptimizationPlan {
  generatedAt: string;
  executiveSummary: string;
  projectedRevenueLiftPct: number;
  congestionRiskLevel: 'low' | 'moderate' | 'high';
  recommendations: OptimizationRecommendation[];
}
