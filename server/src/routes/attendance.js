import { Router } from 'express';
import { db, createId } from '../data/db.js';

const router = Router();

router.get('/', (_req, res) => {
  const rows = db.prepare(`
    SELECT
      a.*,
      COALESCE(e.name, 'Unknown') AS employeeName,
      COALESCE(e.role, '') AS employeeRole,
      COALESCE(s.name, 'Unassigned') AS siteName,
      COALESCE(s.code, 'N/A') AS siteCode
    FROM attendance a
    LEFT JOIN employees e ON e.id = a.employeeId
    LEFT JOIN sites s ON s.id = a.siteId
    ORDER BY a.date DESC, a.rowid DESC
  `).all();
  res.json(rows);
});

router.post('/clock-in', (req, res) => {
  const { employeeId, shift = 'Morning' } = req.body;
  const emp = db.prepare('SELECT id, siteId FROM employees WHERE id = ?').get(employeeId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });

  const timeStr = new Date().toTimeString().slice(0, 5);
  const dateStr = '2026-12-22';

  const existing = db.prepare('SELECT * FROM attendance WHERE employeeId = ? AND date = ?').get(employeeId, dateStr);
  if (existing) {
    const clockIn = existing.clockIn || timeStr;
    db.prepare("UPDATE attendance SET clockIn = ?, status = 'Present' WHERE id = ?").run(clockIn, existing.id);
    return res.json({ ...existing, clockIn, status: 'Present' });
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
  db.prepare(`
    INSERT INTO attendance (id, employeeId, siteId, date, shift, clockIn, clockOut, status, overtimeHours)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    record.id, record.employeeId, record.siteId, record.date,
    record.shift, record.clockIn, record.clockOut, record.status, record.overtimeHours
  );
  res.status(201).json(record);
});

router.post('/:id/clock-out', (req, res) => {
  const existing = db.prepare('SELECT * FROM attendance WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Attendance record not found.' });

  const clockOut = new Date().toTimeString().slice(0, 5);
  db.prepare("UPDATE attendance SET clockOut = ?, status = 'Completed' WHERE id = ?").run(clockOut, req.params.id);
  res.json({ ...existing, clockOut, status: 'Completed' });
});

export default router;
