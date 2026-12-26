import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';

import { runSeed } from './data/seed.js';
import { edgeSecurityMiddleware } from './middleware/edgeSecurity.js';
import { getGtmHealthPayload } from './services/edgeProviders.js';
import { recaptchaMiddleware } from './services/recaptcha.js';
import dashboardRouter from './routes/dashboard.js';
import employeesRouter from './routes/employees.js';
import sitesRouter from './routes/sites.js';
import attendanceRouter from './routes/attendance.js';
import leavesRouter from './routes/leaves.js';
import certificationsRouter from './routes/certifications.js';
import payrollRouter from './routes/payroll.js';
import securityRouter from './routes/security.js';
import documentsRouter from './routes/documents.js';
import aiRouter from './routes/ai.js';

export function createApp() {
  runSeed();

  const app = express();

  // Trust edge proxies (Akamai, Cloudflare, Azure Front Door, GCP Load Balancer)
  app.set('trust proxy', true);
  app.disable('x-powered-by');

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*',
      exposedHeaders: ['X-Request-Id', 'X-Edge-Provider', 'X-RateLimit-Remaining', 'X-Storage-Source'],
    })
  );
  app.use(express.json({ limit: '8mb' }));
  app.use(edgeSecurityMiddleware);

  // Health checks (standard + Akamai GTM / Azure Front Door probe)
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'ewaste-hcm-server',
      storage: 'sqlite',
      edgeProvider: req.edgeContext?.primaryProvider || 'direct',
      requestId: req.edgeContext?.requestId || null,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/health/gtm', (_req, res) => {
    res.json(getGtmHealthPayload());
  });

  // Core HCM routes (optional GCP reCAPTCHA enforcement on mutations when enabled)
  const mutateGuard = recaptchaMiddleware('hcm_mutation');
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/employees', mutateGuard, employeesRouter);
  app.use('/api/sites', mutateGuard, sitesRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/leaves', mutateGuard, leavesRouter);
  app.use('/api/certifications', mutateGuard, certificationsRouter);
  app.use('/api/payroll', payrollRouter);

  // Platform Integrations: Edge/WAF/reCAPTCHA, Cloud Storage (S3/GCS/R2), AI Agents (Claude MCP & M365)
  app.use('/api/security', securityRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/storage', documentsRouter);
  app.use('/api/ai', aiRouter);

  app.use('/api/*', (req, res) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
  });

  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    console.error('Server error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const PORT = Number(process.env.PORT) || 4000;
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`E-Waste HCM API running on http://localhost:${PORT}`);
  });
}
