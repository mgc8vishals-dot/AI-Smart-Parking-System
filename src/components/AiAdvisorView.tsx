import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Send,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import type {
  OptimizationPlan,
  OptimizationRecommendation,
  ParkingFacilityState,
} from '../shared/types';

interface AiAdvisorViewProps {
  state: ParkingFacilityState;
  plan: OptimizationPlan | null;
  planLoading: boolean;
  planError: string | null;
  onGeneratePlan: () => Promise<void>;
  onApplyZoneRate: (zoneId: string, newRate: number) => Promise<void>;
}

const CATEGORY_LABELS: Record<OptimizationRecommendation['category'], string> = {
  pricing: 'Dynamic Pricing',
  routing: 'Gate Routing',
  ev_management: 'EV Turnover',
  enforcement: 'Overstay Enforcement',
};

export const AiAdvisorView: React.FC<AiAdvisorViewProps> = ({
  state,
  plan,
  planLoading,
  planError,
  onGeneratePlan,
  onApplyZoneRate,
}) => {
  const [appliedRecIds, setAppliedRecIds] = useState<Set<string>>(new Set());
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [hoveredHourIdx, setHoveredHourIdx] = useState<number | null>(null);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [qaHistory, setQaHistory] = useState<Array<{ q: string; a: string }>>([]);

  const handleApplyRecommendation = async (rec: OptimizationRecommendation) => {
    if (typeof rec.suggestedHourlyRate !== 'number') return;
    setApplyingId(rec.id);
    try {
      await onApplyZoneRate(rec.zoneId, rec.suggestedHourlyRate);
      setAppliedRecIds((prev) => new Set(prev).add(rec.id));
    } finally {
      setApplyingId(null);
    }
  };

  const handleAsk = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setAsking(true);
    setAskError(null);
    try {
      const response = await fetch('/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Advisor query failed');
      }
      setQaHistory((prev) => [{ q: trimmed, a: data.answer }, ...prev]);
      setQuestion('');
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Advisor query failed');
    } finally {
      setAsking(false);
    }
  };

  const hoveredPoint =
    hoveredHourIdx !== null ? state.hourlyTrend[hoveredHourIdx] : state.hourlyTrend[3];

  // SVG chart dimensions
  const chartW = 680;
  const chartH = 220;
  const padL = 38;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const stepX = innerW / Math.max(1, state.hourlyTrend.length);

  const predictedPolyline = state.hourlyTrend
    .map((pt, i) => {
      const x = padL + i * stepX + stepX / 2;
      const y = padT + innerH - (pt.predictedOccupancyPct / 100) * innerH;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      {/* AI Optimization Engine Header */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            AI Parking Optimization Engine
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Analyzes live bay occupancy, dwell overstays, and EV utilization to propose pricing and routing adjustments.
          </p>
        </div>

        <button
          type="button"
          disabled={planLoading}
          onClick={onGeneratePlan}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
        >
          {planLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{planLoading ? 'Analyzing Facility...' : 'Generate AI Optimization Plan'}</span>
        </button>
      </section>

      {planError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          <span className="font-semibold">Optimization Error: </span>
          <span>{planError}</span>
        </div>
      )}

      {/* Optimization Plan Output */}
      {planLoading ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 animate-pulse" aria-busy="true">
          <div className="h-5 w-1/3 bg-slate-100 rounded" />
          <div className="h-14 bg-slate-100 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-32 bg-slate-100 rounded" />
            <div className="h-32 bg-slate-100 rounded" />
          </div>
        </div>
      ) : plan ? (
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1 max-w-3xl">
              <div className="text-xs font-medium text-slate-500">Executive Strategy Summary</div>
              <p className="text-sm text-slate-900 leading-relaxed">{plan.executiveSummary}</p>
            </div>
            <div className="flex items-center gap-6 shrink-0">
              <div>
                <div className="text-[11px] text-slate-500">Projected Revenue Lift</div>
                <div className="text-xl font-semibold text-emerald-700 font-mono tabular-nums">
                  +{plan.projectedRevenueLiftPct.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Congestion Risk</div>
                <div className="text-sm font-semibold text-slate-900 capitalize flex items-center gap-1.5 mt-1">
                  {plan.congestionRiskLevel === 'high' ? (
                    <AlertTriangle className="w-4 h-4 text-red-600" aria-hidden="true" />
                  ) : plan.congestionRiskLevel === 'moderate' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  )}
                  <span>{plan.congestionRiskLevel}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {plan.recommendations.map((rec) => {
              const targetZone = state.zones.find((z) => z.id === rec.zoneId);
              const isApplied = appliedRecIds.has(rec.id);
              const canApplyRate =
                typeof rec.suggestedHourlyRate === 'number' &&
                rec.suggestedHourlyRate > 0 &&
                targetZone;

              return (
                <div
                  key={rec.id}
                  className="p-4 border border-slate-200 rounded-md bg-slate-50/40 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span className="font-medium text-slate-700">
                        {CATEGORY_LABELS[rec.category]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{targetZone ? targetZone.name : rec.zoneId}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{rec.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{rec.rationale}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-700">
                      Impact: {rec.expectedImpact}
                    </span>

                    {canApplyRate && (
                      <button
                        type="button"
                        disabled={isApplied || applyingId === rec.id}
                        onClick={() => handleApplyRecommendation(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {isApplied
                            ? `Rate Applied ($${rec.suggestedHourlyRate?.toFixed(2)}/hr)`
                            : `Apply $${rec.suggestedHourlyRate?.toFixed(2)}/hr`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
          <div className="text-sm font-medium text-slate-900">
            No optimization audit generated yet
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Run an AI audit against current garage occupancy and dwell telemetry to receive dynamic pricing and traffic routing recommendations.
          </p>
        </section>
      )}

      {/* Split: Hourly Demand Forecast Chart + Operator AI Q&A */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_1fr] gap-6 items-start">
        {/* Hourly Occupancy vs Forecast SVG Chart */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Hourly Occupancy vs. Predicted Demand
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Bars show measured occupancy; line shows forecasted demand curve.
              </p>
            </div>
            {hoveredPoint && (
              <div className="text-xs font-mono tabular-nums text-slate-700 bg-slate-50 border border-slate-200 rounded px-2.5 py-1">
                <span>{hoveredPoint.hour}</span>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>Actual {hoveredPoint.actualOccupancyPct}%</span>
                <span className="mx-1.5 text-slate-300">|</span>
                <span className="text-blue-700">Forecast {hoveredPoint.predictedOccupancyPct}%</span>
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full min-w-[500px] h-auto"
              role="img"
              aria-label="Hourly parking occupancy vs predicted demand chart"
            >
              {/* Horizontal Grid Lines */}
              {[0, 25, 50, 75, 100].map((pct) => {
                const y = padT + innerH - (pct / 100) * innerH;
                return (
                  <g key={pct}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={pct === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {pct}%
                    </text>
                  </g>
                );
              })}

              {/* Actual Occupancy Bars */}
              {state.hourlyTrend.map((pt, i) => {
                const barW = Math.min(34, stepX * 0.52);
                const x = padL + i * stepX + (stepX - barW) / 2;
                const barH = (pt.actualOccupancyPct / 100) * innerH;
                const y = padT + innerH - barH;
                const isHovered = hoveredHourIdx === i;
                return (
                  <g
                    key={pt.hour}
                    onMouseEnter={() => setHoveredHourIdx(i)}
                    onMouseLeave={() => setHoveredHourIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={3}
                      fill={isHovered ? '#1E293B' : '#CBD5E1'}
                    />
                    <text
                      x={padL + i * stepX + stepX / 2}
                      y={chartH - 10}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] font-mono"
                    >
                      {pt.hour}
                    </text>
                  </g>
                );
              })}

              {/* Predicted Demand Polyline */}
              <polyline
                fill="none"
                stroke="#2563EB"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={predictedPolyline}
              />

              {/* Predicted Points */}
              {state.hourlyTrend.map((pt, i) => {
                const cx = padL + i * stepX + stepX / 2;
                const cy = padT + innerH - (pt.predictedOccupancyPct / 100) * innerH;
                return (
                  <circle
                    key={`dot-${pt.hour}`}
                    cx={cx}
                    cy={cy}
                    r={hoveredHourIdx === i ? 5 : 3.5}
                    fill="#2563EB"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                );
              })}
            </svg>
          </div>
        </section>

        {/* Operations AI Q&A */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-semibold text-slate-900">Ask Operations Advisor</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Grounded in live bay availability, active tariffs, and unresolved alerts.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              'How should we relieve Level P1 congestion right now?',
              'What EV idle fee policy fits our current plaza usage?',
              'Can we handle 15 incoming event vehicles?',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                disabled={asking}
                onClick={() => handleAsk(sample)}
                className="text-left text-[11px] px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded text-slate-700 transition-colors inline-flex items-center gap-1"
              >
                <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                <span>{sample}</span>
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(question);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about pricing, routing, or capacity..."
              aria-label="Ask operations advisor"
              className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              {asking ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Ask</span>
            </button>
          </form>

          {askError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-700">
              {askError}
            </div>
          )}

          {qaHistory.length > 0 ? (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {qaHistory.map((item, idx) => (
                <div key={idx} className="py-3 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                    <span>{item.q}</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed pl-5">{item.a}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-400">
              Select a scenario prompt or ask a custom operational question above.
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
