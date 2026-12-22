import { Router } from 'express';
import { loadDb, saveDb, createId } from '../data/store.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = loadDb();
  const empMap = Object.fromEntries(db.employees.map((e) => [e.id, e]));
  const siteMap = Object.fromEntries(db.sites.map((s) => [s.id, s]));

  const records = db.attendance.map((rec) => ({
    ...rec,
    employeeName: empMap[rec.employeeId]?.name || 'Unknown',
    employeeRole: empMap[rec.employeeId]?.role || '',
    siteName: siteMap[rec.siteId]?.name || 'Unassigned',
    siteCode: siteMap[rec.siteId]?.code || 'N/A',
  }));
  res.json(records);
});

router.post('/clock-in', (req, res) => {
  const db = loadDb();
  const { employeeId, shift = 'Morning' } = req.body;
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });

  const now = new Date();
  const timeStr = now.toTimeString().slice(0, 5);
  const dateStr = '2026-12-22';

  const existing = db.attendance.find(
    (a) => a.employeeId === employeeId && a.date === dateStr
  );
  if (existing) {
    existing.clockIn = existing.clockIn || timeStr;
    existing.status = 'Present';
    saveDb(db);
    return res.json(existing);
  }

  const record = {
    id: createId('att'),
    employeeId,
    siteId: emp.siteId,
    date: dateStr,
    shift,
    clockIn: timeStr,
    clockOut: null,
    status: 'Present',
    overtimeHours: 0,
  };
  db.attendance.unshift(record);
  saveDb(db);
  res.status(201).json(record);
});

router.post('/:id/clock-out', (req, res) => {
  const db = loadDb();
  const record = db.attendance.find((a) => a.id === req.params.id);
  if (!record) return res.status(404).json({ error: 'Attendance record not found.' });

  record.clockOut = new Date().toTimeString().slice(0, 5);
  record.status = 'Completed';
  saveDb(db);
  res.json(record);
});

export default router;
