import { GoogleGenAI } from '@google/genai';
import fs from 'node:fs';
import path from 'node:path';
import type {
  OptimizationPlan,
  ParkingFacilityState,
  VisionInspectionResult,
} from '../src/shared/types.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function inspectCameraFeed(params: {
  cameraName: string;
  imageBase64?: string;
  mimeType?: string;
  localImagePath?: string;
}): Promise<VisionInspectionResult> {
  const ai = getAiClient();

  let base64Data = params.imageBase64;
  let mimeType = params.mimeType || 'image/jpeg';

  if (!base64Data && params.localImagePath) {
    const cleanRel = params.localImagePath.replace(/^\/+/, '');
    const resolved = path.resolve(process.cwd(), cleanRel);
    const allowedPrefix = path.resolve(process.cwd(), 'src', 'assets', 'images');
    if (!resolved.startsWith(allowedPrefix) || !fs.existsSync(resolved)) {
      throw new Error('Camera feed image asset not found.');
    }
    const fileBuf = fs.readFileSync(resolved);
    base64Data = fileBuf.toString('base64');
    if (resolved.endsWith('.png')) mimeType = 'image/png';
    else if (resolved.endsWith('.webp')) mimeType = 'image/webp';
    else mimeType = 'image/jpeg';
  }

  if (!base64Data) {
    throw new Error('No camera image provided for Vision AI inspection.');
  }

  const strippedBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are an expert AI parking lot computer vision inspector. Carefully count every visible parking stall, occupied vehicle, empty space, EV bay, accessible bay, and any parking anomalies (double-parking, lane blocking, non-EV in EV bay, overhang) in the image. Be accurate and concise.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: strippedBase64,
      },
      {
        type: 'text',
        text: `Inspect this parking lot camera feed (${params.cameraName}). Count total visible stalls, occupied stalls, open stalls, available EV and accessible stalls, and flag any anomalies or operational actions needed.`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          cameraName: { type: 'string' },
          totalSpacesDetected: { type: 'integer' },
          occupiedCount: { type: 'integer' },
          availableCount: { type: 'integer' },
          occupancyRatePct: { type: 'number' },
          evBaysAvailable: { type: 'integer' },
          accessibleBaysAvailable: { type: 'integer' },
          anomalies: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                location: { type: 'string' },
                issue: { type: 'string' },
                severity: { type: 'string', enum: ['low', 'medium', 'high'] },
              },
              required: ['location', 'issue', 'severity'],
            },
          },
          summary: { type: 'string' },
          recommendedAction: { type: 'string' },
        },
        required: [
          'cameraName',
          'totalSpacesDetected',
          'occupiedCount',
          'availableCount',
          'occupancyRatePct',
          'evBaysAvailable',
          'accessibleBaysAvailable',
          'anomalies',
          'summary',
          'recommendedAction',
        ],
      },
    },
    store: false,
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty response returned from Gemini Vision AI.');
  }
  return JSON.parse(raw) as VisionInspectionResult;
}

export async function generateOptimizationPlan(state: ParkingFacilityState): Promise<OptimizationPlan> {
  const ai = getAiClient();

  const zoneSummaries = state.zones.map((z) => {
    const zoneBays = state.bays.filter((b) => b.zoneId === z.id);
    const occupied = zoneBays.filter((b) => b.status === 'occupied').length;
    const available = zoneBays.filter((b) => b.status === 'available').length;
    const reserved = zoneBays.filter((b) => b.status === 'reserved').length;
    const maintenance = zoneBays.filter((b) => b.status === 'maintenance').length;
    const overstays = zoneBays.filter((b) => b.overstayFlag).length;
    return {
      zoneId: z.id,
      name: z.name,
      hourlyRate: z.hourlyRate,
      graceMinutes: z.graceMinutes,
      maxDwellHours: z.maxDwellHours,
      totalBays: zoneBays.length,
      occupied,
      available,
      reserved,
      maintenance,
      overstays,
      occupancyPct: Number(((occupied / Math.max(1, zoneBays.length)) * 100).toFixed(1)),
    };
  });

  const unresolvedAlerts = state.alerts.filter((a) => !a.resolved).map((a) => ({
    severity: a.severity,
    title: a.title,
    zoneId: a.zoneId,
    bayCode: a.bayCode,
  }));

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are an AI smart parking operations strategist. Analyze live garage telemetry and produce 3 to 4 concrete, actionable recommendations covering dynamic pricing, gate traffic routing, EV charger turnover, and overstay enforcement. Always reference real zoneId values from the input.',
    input: `Analyze this live parking facility state and generate an optimization plan:\n${JSON.stringify(
      {
        facilityName: state.facilityName,
        zones: zoneSummaries,
        unresolvedAlerts,
        hourlyTrend: state.hourlyTrend,
      },
      null,
      2
    )}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          executiveSummary: { type: 'string' },
          projectedRevenueLiftPct: { type: 'number' },
          congestionRiskLevel: { type: 'string', enum: ['low', 'moderate', 'high'] },
          recommendations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                category: {
                  type: 'string',
                  enum: ['pricing', 'routing', 'ev_management', 'enforcement'],
                },
                zoneId: { type: 'string' },
                rationale: { type: 'string' },
                suggestedHourlyRate: { type: 'number' },
                expectedImpact: { type: 'string' },
              },
              required: ['id', 'title', 'category', 'zoneId', 'rationale', 'expectedImpact'],
            },
          },
        },
        required: [
          'executiveSummary',
          'projectedRevenueLiftPct',
          'congestionRiskLevel',
          'recommendations',
        ],
      },
    },
    store: false,
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty response returned from Gemini Optimization AI.');
  }
  const parsed = JSON.parse(raw) as Omit<OptimizationPlan, 'generatedAt'>;
  return {
    ...parsed,
    generatedAt: new Date().toISOString(),
  };
}

export async function askParkingAdvisor(question: string, state: ParkingFacilityState): Promise<string> {
  const ai = getAiClient();

  const zoneSummary = state.zones.map((z) => {
    const bays = state.bays.filter((b) => b.zoneId === z.id);
    const occ = bays.filter((b) => b.status === 'occupied').length;
    const avail = bays.filter((b) => b.status === 'available').length;
    return `${z.name} (${z.id}): ${occ}/${bays.length} occupied, ${avail} available, $${z.hourlyRate}/hr, max dwell ${z.maxDwellHours}h`;
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are the AI Operations Advisor for Metro Center Smart Parking Hub. Answer operator questions concisely (3-5 sentences) with specific numbers grounded in the live facility state provided.',
    input: `Live Facility Telemetry:\n${zoneSummary.join('\n')}\nActive alerts: ${
      state.alerts.filter((a) => !a.resolved).map((a) => a.title).join('; ') || 'None'
    }\n\nOperator Question: ${question}`,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Empty response returned from Gemini Advisor.');
  }
  return text;
}
