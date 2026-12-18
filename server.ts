import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  addFacilityAlert,
  checkInBay,
  checkOutBay,
  loadFacilityState,
  resetFacilityState,
  resolveAlert,
  simulateGateEvent,
  updateBayStatus,
  updateZoneRate,
} from './server/parkingStore.ts';
import {
  askParkingAdvisor,
  generateOptimizationPlan,
  inspectCameraFeed,
} from './server/gemini.ts';

async function startServer() {
  const app = express();
  const port = 3000;

  app.use(express.json({ limit: '12mb' }));

  // Parking state endpoints
  app.get('/api/parking/state', (_req, res) => {
    try {
      res.json(loadFacilityState());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load facility state' });
    }
  });

  app.post('/api/parking/bays/:bayId/checkin', (req, res) => {
    try {
      const { licensePlate, vehicleType, expectedHours } = req.body ?? {};
      const state = checkInBay(req.params.bayId, {
        licensePlate: String(licensePlate ?? ''),
        vehicleType: vehicleType || 'sedan',
        expectedHours: Number(expectedHours ?? 2),
      });
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to check in vehicle' });
    }
  });

  app.post('/api/parking/bays/:bayId/checkout', (req, res) => {
    try {
      const result = checkOutBay(req.params.bayId);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to check out vehicle' });
    }
  });

  app.patch('/api/parking/bays/:bayId/status', (req, res) => {
    try {
      const { status, reservedPlate } = req.body ?? {};
      if (!['available', 'reserved', 'maintenance'].includes(status)) {
        res.status(400).json({ error: 'Invalid bay status' });
        return;
      }
      const state = updateBayStatus(req.params.bayId, status, reservedPlate);
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update bay status' });
    }
  });

  app.patch('/api/parking/zones/:zoneId/rate', (req, res) => {
    try {
      const { hourlyRate, graceMinutes, maxDwellHours } = req.body ?? {};
      const state = updateZoneRate(req.params.zoneId, {
        hourlyRate: hourlyRate !== undefined ? Number(hourlyRate) : undefined,
        graceMinutes: graceMinutes !== undefined ? Number(graceMinutes) : undefined,
        maxDwellHours: maxDwellHours !== undefined ? Number(maxDwellHours) : undefined,
      });
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update zone rate' });
    }
  });

  app.post('/api/parking/alerts/:alertId/resolve', (req, res) => {
    try {
      const state = resolveAlert(req.params.alertId);
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to resolve alert' });
    }
  });

  app.post('/api/parking/alerts', (req, res) => {
    try {
      const { severity, title, detail, zoneId, bayCode } = req.body ?? {};
      if (!title || !zoneId) {
        res.status(400).json({ error: 'Alert title and zoneId are required' });
        return;
      }
      const state = addFacilityAlert({
        severity: severity || 'warning',
        title: String(title),
        detail: String(detail || ''),
        zoneId: String(zoneId),
        bayCode: bayCode ? String(bayCode) : undefined,
      });
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create alert' });
    }
  });

  app.post('/api/parking/simulate', (req, res) => {
    try {
      const type = req.body?.type === 'departure' ? 'departure' : 'arrival';
      const result = simulateGateEvent(type);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Simulation failed' });
    }
  });

  app.post('/api/parking/reset', (_req, res) => {
    try {
      res.json(resetFacilityState());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Reset failed' });
    }
  });

  // Gemini AI endpoints
  app.post('/api/ai/vision-inspect', async (req, res) => {
    try {
      const { cameraName, imageBase64, mimeType, localImagePath } = req.body ?? {};
      const result = await inspectCameraFeed({
        cameraName: String(cameraName || 'Camera Feed'),
        imageBase64,
        mimeType,
        localImagePath,
      });
      res.json(result);
    } catch (err) {
      console.error('Vision AI error:', err);
      const message = err instanceof Error ? err.message : 'Vision AI analysis failed';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/optimize', async (req, res) => {
    try {
      const state = req.body?.state ?? loadFacilityState();
      const plan = await generateOptimizationPlan(state);
      res.json(plan);
    } catch (err) {
      console.error('Optimization AI error:', err);
      const message = err instanceof Error ? err.message : 'Optimization AI failed';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/ask', async (req, res) => {
    try {
      const question = String(req.body?.question ?? '').trim();
      if (!question) {
        res.status(400).json({ error: 'Question is required' });
        return;
      }
      const state = req.body?.state ?? loadFacilityState();
      const answer = await askParkingAdvisor(question, state);
      res.json({ answer });
    } catch (err) {
      console.error('Advisor AI error:', err);
      const message = err instanceof Error ? err.message : 'Advisor AI failed';
      res.status(500).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`ParkGrid server listening on http://localhost:${port}`);
  });
}

startServer();
