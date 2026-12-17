import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Car,
  CheckCircle2,
  Clock,
  Info,
  Search,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  BayStatus,
  ParkingBay,
  ParkingFacilityState,
  VehicleType,
} from '../shared/types';

interface LiveFloorViewProps {
  state: ParkingFacilityState;
  selectedBayId: string | null;
  onSelectBay: (bayId: string) => void;
  onCheckIn: (
    bayId: string,
    payload: { licensePlate: string; vehicleType: VehicleType; expectedHours: number }
  ) => Promise<void>;
  onCheckOut: (bayId: string) => Promise<void>;
  onUpdateBayStatus: (
    bayId: string,
    status: 'available' | 'reserved' | 'maintenance',
    reservedPlate?: string
  ) => Promise<void>;
  onResolveAlert: (alertId: string) => Promise<void>;
  onSimulateGate: (type: 'arrival' | 'departure') => Promise<void>;
  busyAction: boolean;
}

const STATUS_LABEL: Record<BayStatus, string> = {
  available: 'Open',
  occupied: 'Occupied',
  reserved: 'Reserved',
  maintenance: 'Maint.',
};

function formatElapsed(iso?: string): string {
  if (!iso) return '0m';
  const diffMin = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export const LiveFloorView: React.FC<LiveFloorViewProps> = ({
  state,
  selectedBayId,
  onSelectBay,
  onCheckIn,
  onCheckOut,
  onUpdateBayStatus,
  onResolveAlert,
  onSimulateGate,
  busyAction,
}) => {
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | BayStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Check-in form state
  const [plateInput, setPlateInput] = useState('');
  const [vehicleTypeInput, setVehicleTypeInput] = useState<VehicleType>('sedan');
  const [expectedHoursInput, setExpectedHoursInput] = useState<number>(2);
  const [reservePlateInput, setReservePlateInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const totalBays = state.bays.length;
    const availableBays = state.bays.filter((b) => b.status === 'available').length;
    const occupiedBays = state.bays.filter((b) => b.status === 'occupied').length;
    const evOpen = state.bays.filter((b) => b.bayType === 'ev' && b.status === 'available').length;
    const accessibleOpen = state.bays.filter(
      (b) => b.bayType === 'accessible' && b.status === 'available'
    ).length;
    const occupancyPct = totalBays > 0 ? ((occupiedBays / totalBays) * 100).toFixed(1) : '0.0';
    const totalRevenue = state.sessions.reduce((sum, s) => sum + s.feeAmount, 0);
    const activeAlerts = state.alerts.filter((a) => !a.resolved);
    const overstayCount = state.bays.filter((b) => b.overstayFlag).length;

    return {
      totalBays,
      availableBays,
      occupiedBays,
      evOpen,
      accessibleOpen,
      occupancyPct,
      totalRevenue,
      activeAlerts,
      overstayCount,
    };
  }, [state]);

  const filteredZones = useMemo(() => {
    return zoneFilter === 'all'
      ? state.zones
      : state.zones.filter((z) => z.id === zoneFilter);
  }, [state.zones, zoneFilter]);

  const selectedBay: ParkingBay | undefined = useMemo(() => {
    return state.bays.find((b) => b.id === selectedBayId) ?? state.bays[0];
  }, [state.bays, selectedBayId]);

  const selectedZone = useMemo(() => {
    return state.zones.find((z) => z.id === selectedBay?.zoneId);
  }, [state.zones, selectedBay]);

  const matchesFilter = (bay: ParkingBay) => {
    if (statusFilter !== 'all' && bay.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const inCode = bay.code.toLowerCase().includes(q);
      const inPlate = bay.licensePlate?.toLowerCase().includes(q) ?? false;
      if (!inCode && !inPlate) return false;
    }
    return true;
  };

  const handleCheckInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBay) return;
    setFormError(null);
    if (!plateInput.trim()) {
      setFormError('Enter a valid license plate number.');
      return;
    }
    try {
      await onCheckIn(selectedBay.id, {
        licensePlate: plateInput.trim().toUpperCase(),
        vehicleType: vehicleTypeInput,
        expectedHours: expectedHoursInput,
      });
      setPlateInput('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Check-in failed');
    }
  };

  const estimatedActiveFee = useMemo(() => {
    if (!selectedBay || selectedBay.status !== 'occupied' || !selectedZone) return 0;
    const entryMs = selectedBay.entryTime ? new Date(selectedBay.entryTime).getTime() : Date.now();
    const elapsedMins = Math.max(15, Math.round((Date.now() - entryMs) / 60_000));
    return Math.max(0.5, elapsedMins / 60) * selectedZone.hourlyRate;
  }, [selectedBay, selectedZone]);

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <section aria-label="Facility Availability Summary" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Available Bays</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {metrics.availableBays}
            </span>
            <span className="text-sm text-slate-500 font-mono tabular-nums">
              / {metrics.totalBays} total
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            <span>{metrics.evOpen} EV open</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span>{metrics.accessibleOpen} Accessible open</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Active Occupancy</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {metrics.occupancyPct}%
            </span>
            <span className="text-sm text-slate-500 font-mono tabular-nums">
              {metrics.occupiedBays} vehicles
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-600">
            <span>{Number(metrics.occupancyPct) >= 80 ? 'High load — route to R1' : 'Balanced distribution'}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Today&apos;s Session Revenue</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              ${metrics.totalRevenue.toFixed(2)}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-600 tabular-nums">
            <span>{state.sessions.length} tracked sessions</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span>Dynamic rate active</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Operational Alerts</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {metrics.activeAlerts.length}
            </span>
            <span className="text-sm text-slate-500">unresolved</span>
          </div>
          <div className="mt-2 text-xs text-amber-700 tabular-nums flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{metrics.overstayCount} overstay violations active</span>
          </div>
        </div>
      </section>

      {/* Toolbar: Zone Tabs, Status Filters, Search & Gate Simulation */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Zone Segmented Control */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md" role="tablist" aria-label="Filter by zone">
            <button
              type="button"
              onClick={() => setZoneFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                zoneFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Zones
            </button>
            {state.zones.map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => setZoneFilter(z.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  zoneFilter === z.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {z.shortCode}
              </button>
            ))}
          </div>

          {/* Status Segmented Control */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md" role="group" aria-label="Filter by bay status">
            {(['all', 'available', 'occupied', 'reserved', 'maintenance'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 capitalize ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? 'All Status' : STATUS_LABEL[st]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bay or plate..."
              aria-label="Search bay code or license plate"
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <button
            type="button"
            disabled={busyAction}
            onClick={() => onSimulateGate('arrival')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            <span>Gate Arrival</span>
          </button>

          <button
            type="button"
            disabled={busyAction}
            onClick={() => onSimulateGate('departure')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowUpRight className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>Gate Exit</span>
          </button>
        </div>
      </section>

      {/* Main Split: Spatial Parking Floorplan + Bay Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
        {/* Floorplan Zones */}
        <div className="space-y-6">
          {filteredZones.map((zone) => {
            const zoneBays = state.bays.filter((b) => b.zoneId === zone.id);
            const openCount = zoneBays.filter((b) => b.status === 'available').length;
            const occCount = zoneBays.filter((b) => b.status === 'occupied').length;
            const rowA = zoneBays.filter((b) => b.row === 'A');
            const rowB = zoneBays.filter((b) => b.row === 'B');
            const visibleCount = zoneBays.filter(matchesFilter).length;

            return (
              <section
                key={zone.id}
                className="bg-white border border-slate-200 rounded-lg p-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{zone.name}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span>{zone.floorLevel}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">${zone.hourlyRate.toFixed(2)}/hr</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Max {zone.maxDwellHours}h dwell</span>
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 font-mono tabular-nums">
                    <span className="text-emerald-700 font-medium">{openCount} Open</span>
                    <span className="mx-2 text-slate-300">/</span>
                    <span>{occCount} Occupied</span>
                    <span className="mx-2 text-slate-300">/</span>
                    <span>{zoneBays.length} Bays</span>
                  </div>
                </div>

                {visibleCount === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    No bays in {zone.shortCode} match the active filters.
                  </div>
                ) : (
                  <div className="mt-4 space-y-3 overflow-x-auto">
                    {/* Row A */}
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 min-w-[540px]">
                      {rowA.map((bay) => {
                        const dim = !matchesFilter(bay);
                        const isSelected = selectedBay?.id === bay.id;
                        return (
                          <BayCell
                            key={bay.id}
                            bay={bay}
                            isSelected={isSelected}
                            dimmed={dim}
                            onSelect={() => onSelectBay(bay.id)}
                          />
                        );
                      })}
                    </div>

                    {/* Driving Aisle */}
                    <div className="min-w-[540px] py-2 px-4 bg-slate-50 border-y border-dashed border-slate-200 flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>← Drive Aisle Eastbound</span>
                      <span>Sensor Array Active</span>
                      <span>Drive Aisle Westbound →</span>
                    </div>

                    {/* Row B */}
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 min-w-[540px]">
                      {rowB.map((bay) => {
                        const dim = !matchesFilter(bay);
                        const isSelected = selectedBay?.id === bay.id;
                        return (
                          <BayCell
                            key={bay.id}
                            bay={bay}
                            isSelected={isSelected}
                            dimmed={dim}
                            onSelect={() => onSelectBay(bay.id)}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {/* Right Sticky Bay Inspector */}
        <aside className="bg-white border border-slate-200 rounded-lg p-5 xl:sticky xl:top-20">
          {selectedBay && selectedZone ? (
            <div className="space-y-5">
              <div className="pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-500">Selected Parking Bay</div>
                  <h3 className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                    {selectedBay.code}
                  </h3>
                  <div className="mt-1 text-xs text-slate-600">
                    <span>{selectedZone.name}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="capitalize">{selectedBay.bayType}</span>
                    {selectedBay.chargerKw ? (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono">{selectedBay.chargerKw}kW</span>
                      </>
                    ) : null}
                  </div>
                </div>
                <span
                  className={`text-xs font-medium px-2 py-1 rounded border whitespace-nowrap shrink-0 ${
                    selectedBay.status === 'available'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : selectedBay.status === 'occupied'
                        ? 'bg-slate-100 text-slate-800 border-slate-200'
                        : selectedBay.status === 'reserved'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {STATUS_LABEL[selectedBay.status]}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-slate-500">Zone Tariff</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">
                    ${selectedZone.hourlyRate.toFixed(2)} / hr
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Ultrasonic Sensor</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 capitalize">
                    {selectedBay.sensorHealth}
                  </dd>
                </div>
              </dl>

              {selectedBay.status === 'occupied' ? (
                <div className="space-y-4 pt-4 border-t border-slate-100">
                  <dl className="space-y-2.5 text-sm">
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500 text-xs">License Plate</dt>
                      <dd className="font-mono font-semibold text-slate-900">{selectedBay.licensePlate}</dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500 text-xs">Vehicle Class</dt>
                      <dd className="text-slate-900 capitalize text-xs font-medium">{selectedBay.vehicleType}</dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500 text-xs">Dwell Duration</dt>
                      <dd className="font-mono text-slate-900 tabular-nums text-xs">
                        {formatElapsed(selectedBay.entryTime)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500 text-xs">Accrued Fee</dt>
                      <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                        ${estimatedActiveFee.toFixed(2)}
                      </dd>
                    </div>
                  </dl>

                  {selectedBay.overstayFlag && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        Exceeds {selectedZone.maxDwellHours}h zone limit. Dispatch enforcement or notify driver.
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => onCheckOut(selectedBay.id)}
                    className="w-full py-2 px-4 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors disabled:opacity-50"
                  >
                    Check Out &amp; Collect ${estimatedActiveFee.toFixed(2)}
                  </button>
                </div>
              ) : selectedBay.status === 'maintenance' ? (
                <div className="space-y-4 pt-4 border-t border-slate-100">
                  <p className="text-xs text-slate-600">
                    This bay is locked for sensor calibration or physical maintenance.
                  </p>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => onUpdateBayStatus(selectedBay.id, 'available')}
                    className="w-full py-2 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-50"
                  >
                    Restore Bay to Service
                  </button>
                </div>
              ) : (
                <div className="space-y-4 pt-4 border-t border-slate-100">
                  <form onSubmit={handleCheckInSubmit} className="space-y-3">
                    <div className="text-xs font-semibold text-slate-900">Assign Vehicle Entry</div>
                    {formError && (
                      <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                        {formError}
                      </div>
                    )}
                    <div>
                      <label htmlFor="plate-input" className="block text-xs text-slate-600 mb-1">
                        License Plate
                      </label>
                      <input
                        id="plate-input"
                        type="text"
                        value={plateInput}
                        onChange={(e) => setPlateInput(e.target.value)}
                        placeholder="e.g. 8KLM402"
                        className="w-full px-3 py-1.5 text-sm font-mono uppercase border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="vehicle-type" className="block text-xs text-slate-600 mb-1">
                          Vehicle Type
                        </label>
                        <select
                          id="vehicle-type"
                          value={vehicleTypeInput}
                          onChange={(e) => setVehicleTypeInput(e.target.value as VehicleType)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          <option value="sedan">Sedan</option>
                          <option value="suv">SUV</option>
                          <option value="ev">Electric (EV)</option>
                          <option value="compact">Compact</option>
                          <option value="van">Utility Van</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="stay-hours" className="block text-xs text-slate-600 mb-1">
                          Est. Hours
                        </label>
                        <input
                          id="stay-hours"
                          type="number"
                          min={0.5}
                          max={24}
                          step={0.5}
                          value={expectedHoursInput}
                          onChange={(e) => setExpectedHoursInput(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={busyAction}
                      className="w-full py-2 px-4 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors disabled:opacity-50"
                    >
                      Check In Vehicle
                    </button>
                  </form>

                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="text-xs font-medium text-slate-600">Bay Hold &amp; Maintenance</div>
                    {selectedBay.status === 'available' ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={reservePlateInput}
                          onChange={(e) => setReservePlateInput(e.target.value)}
                          placeholder="Hold plate (optional)"
                          aria-label="Reservation plate"
                          className="flex-1 px-2.5 py-1.5 text-xs font-mono uppercase border border-slate-200 rounded-md"
                        />
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => onUpdateBayStatus(selectedBay.id, 'reserved', reservePlateInput)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          Reserve
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => onUpdateBayStatus(selectedBay.id, 'available')}
                        className="w-full py-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                      >
                        Release Reservation ({selectedBay.licensePlate})
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => onUpdateBayStatus(selectedBay.id, 'maintenance')}
                      className="w-full py-1.5 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 border border-slate-200 rounded-md transition-colors"
                    >
                      Mark Under Maintenance
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-sm text-slate-500">Select a parking bay on the floorplan to inspect.</div>
          )}
        </aside>
      </div>

      {/* Active Facility Alerts */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">Active Facility Alerts</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {metrics.activeAlerts.length} open
          </span>
        </div>

        {metrics.activeAlerts.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <span>All facility alerts resolved. Operations nominal.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {metrics.activeAlerts.map((alert) => {
              const targetBay = alert.bayCode
                ? state.bays.find((b) => b.code === alert.bayCode)
                : undefined;
              return (
                <div
                  key={alert.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    {alert.severity === 'critical' ? (
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : alert.severity === 'warning' ? (
                      <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div>
                      <div className="text-sm font-medium text-slate-900">{alert.title}</div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        <span className="uppercase font-mono text-[11px] font-medium">
                          {alert.severity}
                        </span>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        <span>{alert.detail}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {targetBay && (
                      <button
                        type="button"
                        onClick={() => onSelectBay(targetBay.id)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                      >
                        Inspect {targetBay.code}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => onResolveAlert(alert.id)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap transition-colors"
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

interface BayCellProps {
  bay: ParkingBay;
  isSelected: boolean;
  dimmed: boolean;
  onSelect: () => void;
}

const BayCell: React.FC<BayCellProps> = ({ bay, isSelected, dimmed, onSelect }) => {
  const baseStyle =
    bay.status === 'available'
      ? 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400 text-emerald-950'
      : bay.status === 'occupied'
        ? bay.overstayFlag
          ? 'bg-amber-50 border-amber-300 hover:border-amber-500 text-amber-950'
          : 'bg-slate-100 border-slate-200 hover:border-slate-400 text-slate-900'
        : bay.status === 'reserved'
          ? 'bg-blue-50/70 border-blue-200 hover:border-blue-400 text-blue-950'
          : 'bg-red-50/60 border-red-200 hover:border-red-400 text-red-950';

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`text-left p-2.5 rounded-md border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${baseStyle} ${
        isSelected ? 'ring-2 ring-blue-600 border-blue-600' : ''
      } ${dimmed ? 'opacity-30' : 'opacity-100'}`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] font-mono font-semibold tabular-nums">{bay.code}</span>
        {bay.bayType === 'ev' && (
          <Zap className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-label="EV Charging Bay" />
        )}
        {bay.bayType === 'accessible' && (
          <Accessibility className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-label="Accessible Bay" />
        )}
        {bay.status === 'maintenance' && (
          <Wrench className="w-3 h-3 text-red-600 shrink-0" aria-label="Maintenance" />
        )}
      </div>

      <div className="mt-2 flex items-center gap-1.5 min-h-[18px]">
        {bay.status === 'occupied' ? (
          <>
            <Car className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-mono truncate">{bay.licensePlate}</span>
          </>
        ) : bay.status === 'available' ? (
          <span className="text-[11px] font-medium text-emerald-700">Open</span>
        ) : bay.status === 'reserved' ? (
          <span className="text-[11px] font-medium text-blue-700 truncate">
            Hold · {bay.licensePlate}
          </span>
        ) : (
          <span className="text-[11px] font-medium text-red-700">Offline</span>
        )}
      </div>

      {bay.overstayFlag && (
        <div className="mt-1 text-[10px] font-medium text-amber-800 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Overstay</span>
        </div>
      )}
    </button>
  );
};
