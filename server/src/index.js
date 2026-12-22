import 'dotenv/config';
import express from 'express';
import cors from 'cors';

import { runSeed } from './data/seed.js';
import dashboardRouter from './routes/dashboard.js';
import employeesRouter from './routes/employees.js';
import sitesRouter from './routes/sites.js';
import attendanceRouter from './routes/attendance.js';
import leavesRouter from './routes/leaves.js';
import certificationsRouter from './routes/certifications.js';
import payrollRouter from './routes/payroll.js';

runSeed();

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*',
  })
);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'ewaste-hcm-server',
    storage: 'sqlite',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/dashboard', dashboardRouter);
app.use('/api/employees', employeesRouter);
app.use('/api/sites', sitesRouter);
app.use('/api/attendance', attendanceRouter);
app.use('/api/leaves', leavesRouter);
app.use('/api/certifications', certificationsRouter);
app.use('/api/payroll', payrollRouter);

app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`E-Waste HCM API running on http://localhost:${PORT}`);
});
