import { generateOptimizationPlan } from '../../server/gemini.ts';
import { buildInitialState } from '../../src/shared/parkingEngine.ts';
import type { ParkingFacilityState } from '../../src/shared/types.ts';

interface ServerlessReq {
  method?: string;
  body?: {
    state?: ParkingFacilityState;
  };
}

interface ServerlessRes {
  status: (code: number) => ServerlessRes;
  json: (data: unknown) => void;
}

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const state = req.body?.state ?? buildInitialState();
    const plan = await generateOptimizationPlan(state);
    res.status(200).json(plan);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Optimization AI failed';
    res.status(500).json({ error: message });
  }
}
