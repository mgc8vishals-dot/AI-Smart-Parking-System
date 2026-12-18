import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Loader2,
  Upload,
} from 'lucide-react';
import type { VisionInspectionResult } from '../shared/types';
import { inspectVisionFeedApi } from '../services/parkingApi';

interface CameraPreset {
  id: string;
  name: string;
  zoneId: string;
  zoneLabel: string;
  imagePath: string;
  resolution: string;
}

const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'cam-p1-08',
    name: 'Level P1 — Camera 08 (North Aisle)',
    zoneId: 'zone-p1',
    zoneLabel: 'Level P1 Main Garage',
    imagePath: '/src/assets/images/parking_garage_level_p1_1797486268215.jpg',
    resolution: '1920x1080 · Ceiling Overhead',
  },
  {
    id: 'cam-ev-02',
    name: 'EV Plaza — Camera 02 (Fast Chargers)',
    zoneId: 'zone-ev',
    zoneLabel: 'Zone EV Fast Charge Plaza',
    imagePath: '/src/assets/images/parking_ev_charging_plaza_1797486270155.jpg',
    resolution: '1920x1080 · Plaza Mast',
  },
  {
    id: 'cam-r1-01',
    name: 'Deck R1 — Camera 01 (Rooftop Express)',
    zoneId: 'zone-r1',
    zoneLabel: 'Deck R1 Rooftop Express',
    imagePath: '/src/assets/images/parking_rooftop_deck_r1_1797486270435.jpg',
    resolution: '1920x1080 · Elevator Tower',
  },
];

interface VisionMonitorViewProps {
  onCreateAlertFromAnomaly: (payload: {
    severity: 'warning' | 'critical' | 'info';
    title: string;
    detail: string;
    zoneId: string;
  }) => Promise<void>;
}

export const VisionMonitorView: React.FC<VisionMonitorViewProps> = ({
  onCreateAlertFromAnomaly,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<CameraPreset>(CAMERA_PRESETS[0]);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [uploadedMime, setUploadedMime] = useState<string>('image/jpeg');
  const [customCameraName, setCustomCameraName] = useState<string>('Uploaded Lot Frame');

  const [imgFailed, setImgFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VisionInspectionResult | null>(null);
  const [loggedAnomalies, setLoggedAnomalies] = useState<Set<number>>(new Set());

  const activeImageSrc = uploadedPreviewUrl || selectedPreset.imagePath;
  const activeCameraTitle = uploadedPreviewUrl ? customCameraName : selectedPreset.name;

  const handleSelectPreset = (preset: CameraPreset) => {
    setSelectedPreset(preset);
    setUploadedPreviewUrl(null);
    setUploadedBase64(null);
    setImgFailed(false);
    setError(null);
    setResult(null);
    setLoggedAnomalies(new Set());
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImgFailed(false);
    setError(null);
    setResult(null);
    setLoggedAnomalies(new Set());
    setCustomCameraName(`Uploaded Feed · ${file.name}`);
    setUploadedMime(file.type || 'image/jpeg');

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setUploadedPreviewUrl(dataUrl);
      setUploadedBase64(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleInspect = async () => {
    setLoading(true);
    setError(null);
    setLoggedAnomalies(new Set());
    try {
      let imageBase64 = uploadedBase64;
      let mimeType = uploadedMime;

      if (!imageBase64) {
        const imgRes = await fetch(selectedPreset.imagePath);
        if (!imgRes.ok) {
          throw new Error('Could not read camera feed image for analysis');
        }
        const blob = await imgRes.blob();
        mimeType = blob.type || 'image/jpeg';
        imageBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to encode camera image'));
          reader.readAsDataURL(blob);
        });
      }

      const data = await inspectVisionFeedApi({
        cameraName: activeCameraTitle,
        imageBase64,
        mimeType,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision AI inspection failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFlagAnomaly = async (
    idx: number,
    anomaly: VisionInspectionResult['anomalies'][number]
  ) => {
    await onCreateAlertFromAnomaly({
      severity: anomaly.severity === 'high' ? 'critical' : anomaly.severity === 'medium' ? 'warning' : 'info',
      title: `Vision AI: ${anomaly.issue}`,
      detail: `${activeCameraTitle} · Location: ${anomaly.location}`,
      zoneId: selectedPreset.zoneId,
    });
    setLoggedAnomalies((prev) => new Set(prev).add(idx));
  };

  return (
    <div className="space-y-6">
      {/* Camera Feed Selector Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {CAMERA_PRESETS.map((cam) => {
            const active = !uploadedPreviewUrl && selectedPreset.id === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => handleSelectPreset(cam)}
                className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{cam.zoneLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0 transition-colors">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Upload Lot Photo</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={handleInspect}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{loading ? 'Analyzing Frame...' : 'Analyze Camera Feed'}</span>
          </button>
        </div>
      </section>

      {/* Main Vision Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-6 items-start">
        {/* Camera Feed Preview */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="relative aspect-video bg-slate-900 overflow-hidden">
            {!imgFailed ? (
              <img
                src={activeImageSrc}
                alt={activeCameraTitle}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 bg-slate-900">
                <Camera className="w-8 h-8" aria-hidden="true" />
                <span className="text-sm font-medium text-slate-200">{activeCameraTitle}</span>
                <span className="text-xs text-slate-400">Preview image unavailable — upload a custom frame</span>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 text-white">
              <div className="text-sm font-medium">{activeCameraTitle}</div>
              <div className="text-xs text-slate-200 mt-0.5 font-mono">
                {uploadedPreviewUrl ? 'Custom Operator Frame' : selectedPreset.resolution}
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600">
            <span>
              Select a facility camera feed or upload any parking lot snapshot to count open bays and detect compliance anomalies with Gemini Vision AI.
            </span>
          </div>
        </section>

        {/* Inspection Output Panel */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Vision AI Occupancy Report</h2>
            {result && (
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {result.occupancyRatePct.toFixed(1)}% full
              </span>
            )}
          </div>

          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 space-y-1">
              <div className="font-semibold">Vision Analysis Error</div>
              <div>{error}</div>
            </div>
          )}

          {loading ? (
            <div className="space-y-4 animate-pulse py-2" aria-busy="true">
              <div className="grid grid-cols-3 gap-3">
                <div className="h-16 bg-slate-100 rounded-md" />
                <div className="h-16 bg-slate-100 rounded-md" />
                <div className="h-16 bg-slate-100 rounded-md" />
              </div>
              <div className="h-20 bg-slate-100 rounded-md" />
              <div className="h-24 bg-slate-100 rounded-md" />
            </div>
          ) : result ? (
            <div className="space-y-5">
              {/* Quantitative Detection Grid */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-[11px] text-slate-500">Visible Stalls</div>
                  <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                    {result.totalSpacesDetected}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-[11px] text-slate-500">Occupied</div>
                  <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                    {result.occupiedCount}
                  </div>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md">
                  <div className="text-[11px] text-emerald-800">Open Bays</div>
                  <div className="text-xl font-semibold text-emerald-900 font-mono tabular-nums mt-0.5">
                    {result.availableCount}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-600 font-mono tabular-nums">
                <span>EV Open: {result.evBaysAvailable}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>Accessible Open: {result.accessibleBaysAvailable}</span>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-900">Scene Assessment</div>
                <p className="text-sm text-slate-700 leading-relaxed">{result.summary}</p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <div className="text-xs font-semibold text-slate-900">Recommended Action</div>
                <p className="text-xs text-slate-700 leading-relaxed">{result.recommendedAction}</p>
              </div>

              {/* Detected Anomalies */}
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-900">
                  Detected Anomalies ({result.anomalies.length})
                </div>
                {result.anomalies.length === 0 ? (
                  <div className="text-xs text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>No parking violations or stall obstructions detected.</span>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                    {result.anomalies.map((anomaly, idx) => (
                      <div key={idx} className="p-3 flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="text-xs font-medium text-slate-900 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                            <span>{anomaly.issue}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {anomaly.location} · Severity: {anomaly.severity}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={loggedAnomalies.has(idx)}
                          onClick={() => handleFlagAnomaly(idx, anomaly)}
                          className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {loggedAnomalies.has(idx) ? 'Alert Logged' : 'Log Alert'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center space-y-3">
              <Eye className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
              <div className="text-sm font-medium text-slate-800">Ready for Camera Inspection</div>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Click &ldquo;Analyze Camera Feed&rdquo; to detect stall occupancy, open EV chargers, and compliance issues in this frame.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
