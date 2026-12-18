import { inspectCameraFeed } from '../../server/gemini.ts';

interface ServerlessReq {
  method?: string;
  body?: {
    cameraName?: string;
    imageBase64?: string;
    mimeType?: string;
    localImagePath?: string;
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
    const { cameraName, imageBase64, mimeType, localImagePath } = req.body ?? {};
    const result = await inspectCameraFeed({
      cameraName: String(cameraName || 'Camera Feed'),
      imageBase64,
      mimeType,
      localImagePath,
    });
    res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Vision AI analysis failed';
    res.status(500).json({ error: message });
  }
}
