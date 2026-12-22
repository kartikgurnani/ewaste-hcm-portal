import { Router } from 'express';
import { db, createId, withTransaction } from '../data/db.js';

const router = Router();

router.get('/', (_req, res) => {
  const rows = db.prepare(`
    SELECT l.*, COALESCE(e.name, 'Unknown') AS employeeName, COALESCE(e.department, '') AS department
    FROM leaves l
    LEFT JOIN employees e ON e.id = l.employeeId
    ORDER BY l.appliedAt DESC, l.rowid DESC
  `).all();
  res.json(rows);
});

router.post('/', (req, res) => {
  const { employeeId, type, startDate, endDate, days, reason = '' } = req.body;
  if (!employeeId || !type || !startDate || !endDate) {
    return res.status(400).json({ error: 'employeeId, type, startDate, and endDate are required.' });
  }
  const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(employeeId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });

  const computedDays = Number(days) || Math.max(
    1,
    Math.round((new Date(endDate) - new Date(startDate)) / (1000 * 60 * 60 * 24)) + 1
  );

  const leave = {
    id: createId('lv'),
    employeeId,
    type,
    startDate,
    endDate,
    days: computedDays,
    reason: reason.trim(),
    status: 'Pending',
    appliedAt: new Date().toISOString().slice(0, 10),
  };

  db.prepare(`
    INSERT INTO leaves (id, employeeId, type, startDate, endDate, days, reason, status, appliedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    leave.id, leave.employeeId, leave.type, leave.startDate,
    leave.endDate, leave.days, leave.reason, leave.status, leave.appliedAt
  );
  res.status(201).json(leave);
});

router.patch('/:id', (req, res) => {
  const { status } = req.body;
  if (!['Approved', 'Rejected', 'Pending'].includes(status)) {
    return res.status(400).json({ error: 'Status must be Approved, Rejected, or Pending.' });
  }

  try {
    const updated = withTransaction(() => {
      const leave = db.prepare('SELECT * FROM leaves WHERE id = ?').get(req.params.id);
      if (!leave) {
        const err = new Error('Leave request not found.');
        err.statusCode = 404;
        throw err;
      }

      if (leave.status !== 'Approved' && status === 'Approved') {
        const emp = db.prepare('SELECT id, leaveBalanceDays FROM employees WHERE id = ?').get(leave.employeeId);
        if (!emp) {
          const err = new Error('Associated employee not found.');
          err.statusCode = 404;
          throw err;
        }
        const nextBalance = Math.max(0, emp.leaveBalanceDays - leave.days);
        db.prepare('UPDATE employees SET leaveBalanceDays = ? WHERE id = ?').run(nextBalance, emp.id);
      }

      db.prepare('UPDATE leaves SET status = ? WHERE id = ?').run(status, leave.id);
      return { ...leave, status };
    });

    res.json(updated);
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    throw err;
  }
});

export default router;
