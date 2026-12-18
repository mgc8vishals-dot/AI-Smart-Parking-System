import { askParkingAdvisor } from '../../server/gemini.ts';
import { buildInitialState } from '../../src/shared/parkingEngine.ts';
import type { ParkingFacilityState } from '../../src/shared/types.ts';

interface ServerlessReq {
  method?: string;
  body?: {
    question?: string;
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
    const question = String(req.body?.question ?? '').trim();
    if (!question) {
      res.status(400).json({ error: 'Question is required' });
      return;
    }
    const state = req.body?.state ?? buildInitialState();
    const answer = await askParkingAdvisor(question, state);
    res.status(200).json({ answer });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Advisor AI failed';
    res.status(500).json({ error: message });
  }
}
