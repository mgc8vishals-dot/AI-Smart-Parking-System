import { useCallback, useEffect, useState } from 'react';
import {
  BrainCircuit,
  Camera,
  ClipboardList,
  LayoutGrid,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  OptimizationPlan,
  ParkingFacilityState,
  VehicleType,
} from './shared/types';
import { LiveFloorView } from './components/LiveFloorView';
import { VisionMonitorView } from './components/VisionMonitorView';
import { AiAdvisorView } from './components/AiAdvisorView';
import { OperationsLogView } from './components/OperationsLogView';

type ActiveTab = 'floor' | 'vision' | 'advisor' | 'operations';

const TAB_TITLES: Record<ActiveTab, string> = {
  floor: 'Live Floor Availability',
  vision: 'Vision AI Camera Monitor',
  advisor: 'AI Optimization Advisor',
  operations: 'Tariffs & Operations Log',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('floor');
  const [state, setState] = useState<ParkingFacilityState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedBayId, setSelectedBayId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [optimizationPlan, setOptimizationPlan] = useState<OptimizationPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const fetchFacilityState = useCallback(async () => {
    try {
      const res = await fetch('/api/parking/state');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load facility state');
      setState(data as ParkingFacilityState);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to facility server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFacilityState();
  }, [fetchFacilityState]);

  const handleCheckIn = async (
    bayId: string,
    payload: { licensePlate: string; vehicleType: VehicleType; expectedHours: number }
  ) => {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/parking/bays/${bayId}/checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Check-in failed');
      setState(data);
      showNotice(`Checked in ${payload.licensePlate} to ${bayId.toUpperCase()}`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCheckOut = async (bayId: string) => {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/parking/bays/${bayId}/checkout`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Check-out failed');
      setState(data.state);
      showNotice(`Bay ${bayId.toUpperCase()} cleared · Collected $${Number(data.receiptFee).toFixed(2)}`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateBayStatus = async (
    bayId: string,
    status: 'available' | 'reserved' | 'maintenance',
    reservedPlate?: string
  ) => {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/parking/bays/${bayId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reservedPlate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Status update failed');
      setState(data);
      showNotice(`Updated ${bayId.toUpperCase()} to ${status}`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleResolveAlert = async (alertId: string) => {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/parking/alerts/${alertId}/resolve`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to resolve alert');
      setState(data);
      showNotice('Alert marked resolved');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateAlertFromAnomaly = async (payload: {
    severity: 'warning' | 'critical' | 'info';
    title: string;
    detail: string;
    zoneId: string;
  }) => {
    const res = await fetch('/api/parking/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to log alert');
    setState(data);
    showNotice('Vision AI anomaly logged to facility alerts');
  };

  const handleSimulateGate = async (type: 'arrival' | 'departure') => {
    setBusyAction(true);
    try {
      const res = await fetch('/api/parking/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gate simulation failed');
      setState(data.state);
      showNotice(data.message);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateZonePolicy = async (
    zoneId: string,
    updates: { hourlyRate?: number; graceMinutes?: number; maxDwellHours?: number }
  ) => {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/parking/zones/${zoneId}/rate`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tariff update failed');
      setState(data);
      showNotice('Zone tariff policy updated');
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateOptimizationPlan = async () => {
    setPlanLoading(true);
    setPlanError(null);
    try {
      const res = await fetch('/api/ai/optimize', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Optimization AI failed');
      setOptimizationPlan(data as OptimizationPlan);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Optimization AI failed');
    } finally {
      setPlanLoading(false);
    }
  };

  const handleRunTopBarAudit = () => {
    setActiveTab('advisor');
    if (!planLoading) {
      void handleGenerateOptimizationPlan();
    }
  };

  const handleResetDemo = async () => {
    setBusyAction(true);
    try {
      const res = await fetch('/api/parking/reset', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reset failed');
      setState(data);
      setOptimizationPlan(null);
      showNotice('Facility state restored to baseline');
    } finally {
      setBusyAction(false);
    }
  };

  const openBaysCount = state ? state.bays.filter((b) => b.status === 'available').length : 0;
  const unresolvedAlertCount = state ? state.alerts.filter((a) => !a.resolved).length : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 flex-col justify-between sticky top-0 h-screen">
        <div className="p-5 space-y-6">
          <div className="px-2">
            <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
              ParkGrid
            </span>
          </div>

          <nav className="space-y-1" aria-label="Primary Navigation">
            <SidebarNavButton
              active={activeTab === 'floor'}
              onClick={() => setActiveTab('floor')}
              icon={<LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />}
              label="Live Floor"
              meta={`${openBaysCount} open`}
            />
            <SidebarNavButton
              active={activeTab === 'vision'}
              onClick={() => setActiveTab('vision')}
              icon={<Camera className="w-4 h-4 shrink-0" aria-hidden="true" />}
              label="Vision AI"
              meta="3 feeds"
            />
            <SidebarNavButton
              active={activeTab === 'advisor'}
              onClick={() => setActiveTab('advisor')}
              icon={<BrainCircuit className="w-4 h-4 shrink-0" aria-hidden="true" />}
              label="AI Advisor"
            />
            <SidebarNavButton
              active={activeTab === 'operations'}
              onClick={() => setActiveTab('operations')}
              icon={<ClipboardList className="w-4 h-4 shrink-0" aria-hidden="true" />}
              label="Operations Log"
              meta={unresolvedAlertCount > 0 ? `${unresolvedAlertCount} alerts` : undefined}
            />
          </nav>
        </div>

        <div className="p-5 border-t border-slate-100 space-y-3">
          {state && (
            <div className="text-xs text-slate-500 space-y-1">
              <div className="font-medium text-slate-800 truncate">{state.facilityName}</div>
              <div className="font-mono tabular-nums text-[11px]">
                Synced {new Date(state.lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          )}
          <button
            type="button"
            disabled={busyAction}
            onClick={handleResetDemo}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Baseline</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb left + 1 Primary Action right */}
        <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-semibold text-slate-900 lg:hidden font-display whitespace-nowrap shrink-0">
              ParkGrid
            </span>
            <span className="text-slate-300 lg:hidden" aria-hidden="true">/</span>
            <span className="hidden lg:inline text-slate-500 whitespace-nowrap shrink-0">
              Metro Center Hub
            </span>
            <span className="hidden lg:inline text-slate-300" aria-hidden="true">/</span>
            <h1 className="font-semibold text-slate-900 truncate">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={planLoading}
              onClick={handleRunTopBarAudit}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Run AI Audit</span>
            </button>
          </div>
        </header>

        {/* Mobile Compact Tab Bar */}
        <nav
          className="lg:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1 overflow-x-auto"
          aria-label="Mobile Navigation"
        >
          {(
            [
              ['floor', 'Live Floor'],
              ['vision', 'Vision AI'],
              ['advisor', 'AI Advisor'],
              ['operations', 'Operations'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                activeTab === id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Toast Notification */}
        {toastMessage && (
          <div className="px-4 sm:px-6 pt-4">
            <div className="px-4 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-md flex items-center justify-between">
              <span>{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-slate-300 hover:text-white ml-4"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4 animate-pulse" aria-busy="true">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="h-24 bg-white border border-slate-200 rounded-lg" />
                <div className="h-24 bg-white border border-slate-200 rounded-lg" />
                <div className="h-24 bg-white border border-slate-200 rounded-lg" />
                <div className="h-24 bg-white border border-slate-200 rounded-lg" />
              </div>
              <div className="h-96 bg-white border border-slate-200 rounded-lg" />
            </div>
          ) : loadError || !state ? (
            <div className="bg-white border border-red-200 rounded-lg p-8 text-center space-y-3">
              <div className="text-sm font-semibold text-red-700">
                Unable to load facility telemetry
              </div>
              <p className="text-xs text-slate-600">{loadError}</p>
              <button
                type="button"
                onClick={fetchFacilityState}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md"
              >
                Retry Connection
              </button>
            </div>
          ) : activeTab === 'floor' ? (
            <LiveFloorView
              state={state}
              selectedBayId={selectedBayId}
              onSelectBay={setSelectedBayId}
              onCheckIn={handleCheckIn}
              onCheckOut={handleCheckOut}
              onUpdateBayStatus={handleUpdateBayStatus}
              onResolveAlert={handleResolveAlert}
              onSimulateGate={handleSimulateGate}
              busyAction={busyAction}
            />
          ) : activeTab === 'vision' ? (
            <VisionMonitorView onCreateAlertFromAnomaly={handleCreateAlertFromAnomaly} />
          ) : activeTab === 'advisor' ? (
            <AiAdvisorView
              state={state}
              plan={optimizationPlan}
              planLoading={planLoading}
              planError={planError}
              onGeneratePlan={handleGenerateOptimizationPlan}
              onApplyZoneRate={(zoneId, newRate) =>
                handleUpdateZonePolicy(zoneId, { hourlyRate: newRate })
              }
            />
          ) : (
            <OperationsLogView
              state={state}
              onUpdateZonePolicy={handleUpdateZonePolicy}
              busyAction={busyAction}
            />
          )}
        </main>
      </div>
    </div>
  );
}

interface SidebarNavButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  meta?: string;
}

function SidebarNavButton({ active, onClick, icon, label, meta }: SidebarNavButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
        active
          ? 'bg-slate-900 text-white'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      <span className="flex items-center gap-2.5">
        {icon}
        <span>{label}</span>
      </span>
      {meta && (
        <span
          className={`text-xs font-mono tabular-nums ${
            active ? 'text-slate-300' : 'text-slate-400'
          }`}
        >
          {meta}
        </span>
      )}
    </button>
  );
}
