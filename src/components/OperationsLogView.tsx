import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { ParkingFacilityState, ParkingSession, ParkingZone } from '../shared/types';

interface OperationsLogViewProps {
  state: ParkingFacilityState;
  onUpdateZonePolicy: (
    zoneId: string,
    updates: { hourlyRate: number; graceMinutes: number; maxDwellHours: number }
  ) => Promise<void>;
  busyAction: boolean;
}

export const OperationsLogView: React.FC<OperationsLogViewProps> = ({
  state,
  onUpdateZonePolicy,
  busyAction,
}) => {
  const [sessionFilter, setSessionFilter] = useState<'all' | ParkingSession['status']>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [draftRate, setDraftRate] = useState<number>(0);
  const [draftGrace, setDraftGrace] = useState<number>(15);
  const [draftMaxDwell, setDraftMaxDwell] = useState<number>(8);

  const startEditZone = (zone: ParkingZone) => {
    setEditingZoneId(zone.id);
    setDraftRate(zone.hourlyRate);
    setDraftGrace(zone.graceMinutes);
    setDraftMaxDwell(zone.maxDwellHours);
  };

  const saveZone = async (zoneId: string) => {
    await onUpdateZonePolicy(zoneId, {
      hourlyRate: draftRate,
      graceMinutes: draftGrace,
      maxDwellHours: draftMaxDwell,
    });
    setEditingZoneId(null);
  };

  const filteredSessions = useMemo(() => {
    return state.sessions.filter((s) => {
      if (sessionFilter !== 'all' && s.status !== sessionFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hitPlate = s.licensePlate.toLowerCase().includes(q);
        const hitBay = s.bayCode.toLowerCase().includes(q);
        const hitZone = s.zoneName.toLowerCase().includes(q);
        if (!hitPlate && !hitBay && !hitZone) return false;
      }
      return true;
    });
  }, [state.sessions, sessionFilter, searchQuery]);

  const handleExportCsv = () => {
    const header = ['Session ID', 'Bay', 'Zone', 'License Plate', 'Vehicle Type', 'Entry Time', 'Exit Time', 'Duration (min)', 'Fee ($)', 'Status'];
    const rows = filteredSessions.map((s) => [
      s.id,
      s.bayCode,
      `"${s.zoneName}"`,
      s.licensePlate,
      s.vehicleType,
      s.entryTime,
      s.exitTime || '',
      String(s.durationMinutes),
      s.feeAmount.toFixed(2),
      s.status,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `parkgrid-sessions-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Zone Tariff & Policy Configuration Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Zone Tariffs &amp; Dwell Policies</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Adjust hourly rates, grace periods, and maximum dwell thresholds per parking zone.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-5">Zone</th>
                <th className="py-2.5 px-4">Floor</th>
                <th className="py-2.5 px-4 text-right">Open / Total</th>
                <th className="py-2.5 px-4 text-right">Hourly Rate</th>
                <th className="py-2.5 px-4 text-right">Grace (min)</th>
                <th className="py-2.5 px-4 text-right">Max Dwell (hr)</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {state.zones.map((zone) => {
                const bays = state.bays.filter((b) => b.zoneId === zone.id);
                const openCount = bays.filter((b) => b.status === 'available').length;
                const isEditing = editingZoneId === zone.id;

                return (
                  <tr key={zone.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-5 font-medium text-slate-900">{zone.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{zone.floorLevel}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                      {openCount} / {bays.length}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          step={0.25}
                          min={0}
                          max={50}
                          value={draftRate}
                          onChange={(e) => setDraftRate(Number(e.target.value))}
                          aria-label={`Hourly rate for ${zone.name}`}
                          className="w-20 px-2 py-1 text-right text-xs border border-slate-300 rounded"
                        />
                      ) : (
                        <span>${zone.hourlyRate.toFixed(2)}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={draftGrace}
                          onChange={(e) => setDraftGrace(Number(e.target.value))}
                          aria-label={`Grace minutes for ${zone.name}`}
                          className="w-16 px-2 py-1 text-right text-xs border border-slate-300 rounded"
                        />
                      ) : (
                        <span>{zone.graceMinutes}m</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min={1}
                          max={72}
                          value={draftMaxDwell}
                          onChange={(e) => setDraftMaxDwell(Number(e.target.value))}
                          aria-label={`Max dwell hours for ${zone.name}`}
                          className="w-16 px-2 py-1 text-right text-xs border border-slate-300 rounded"
                        />
                      ) : (
                        <span>{zone.maxDwellHours}h</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => saveZone(zone.id)}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingZoneId(null)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditZone(zone)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                        >
                          Edit Tariff
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Parking Sessions Ledger */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Vehicle Sessions Ledger</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Showing {filteredSessions.length} of {state.sessions.length} recorded sessions
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
              {(['all', 'active', 'overstay', 'completed'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setSessionFilter(status)}
                  className={`px-2.5 py-1 text-xs font-medium rounded capitalize whitespace-nowrap shrink-0 transition-colors ${
                    sessionFilter === status
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            <div className="relative w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter plate or bay..."
                aria-label="Filter sessions by plate or bay"
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <div className="text-sm font-medium text-slate-800">No sessions match your filters</div>
            <p className="text-xs text-slate-500">Adjust the status tab or clear your search query.</p>
            <button
              type="button"
              onClick={() => {
                setSessionFilter('all');
                setSearchQuery('');
              }}
              className="mt-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Plate</th>
                  <th className="py-2.5 px-4">Bay</th>
                  <th className="py-2.5 px-4">Zone</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Entry</th>
                  <th className="py-2.5 px-4 text-right">Dwell</th>
                  <th className="py-2.5 px-4 text-right">Fee</th>
                  <th className="py-2.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSessions.map((session) => (
                  <tr key={session.id} className="hover:bg-slate-50/60 transition-colors h-10">
                    <td className="py-2 px-5 font-mono font-semibold text-slate-900">
                      {session.licensePlate}
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-700">{session.bayCode}</td>
                    <td className="py-2 px-4 text-slate-600 truncate max-w-[180px]">
                      {session.zoneName}
                    </td>
                    <td className="py-2 px-4 text-slate-600 capitalize">{session.vehicleType}</td>
                    <td className="py-2 px-4 font-mono tabular-nums text-slate-600">
                      {new Date(session.entryTime).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                      {Math.floor(session.durationMinutes / 60)}h {session.durationMinutes % 60}m
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      ${session.feeAmount.toFixed(2)}
                    </td>
                    <td className="py-2 px-5 text-right font-medium capitalize">
                      <span
                        className={
                          session.status === 'overstay'
                            ? 'text-amber-700'
                            : session.status === 'active'
                              ? 'text-blue-700'
                              : 'text-emerald-700'
                        }
                      >
                        {session.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
