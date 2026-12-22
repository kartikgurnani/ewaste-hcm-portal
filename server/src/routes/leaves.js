import { Router } from 'express';
import { loadDb, saveDb, createId } from '../data/store.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = loadDb();
  const empMap = Object.fromEntries(db.employees.map((e) => [e.id, e]));
  res.json(
    db.leaves.map((l) => ({
      ...l,
      employeeName: empMap[l.employeeId]?.name || 'Unknown',
      department: empMap[l.employeeId]?.department || '',
    }))
  );
});

router.post('/', (req, res) => {
  const db = loadDb();
  const { employeeId, type, startDate, endDate, days, reason = '' } = req.body;
  if (!employeeId || !type || !startDate || !endDate) {
    return res.status(400).json({ error: 'employeeId, type, startDate, and endDate are required.' });
  }
  const emp = db.employees.find((e) => e.id === employeeId);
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
  db.leaves.unshift(leave);
  saveDb(db);
  res.status(201).json(leave);
});

router.patch('/:id', (req, res) => {
  const db = loadDb();
  const { status } = req.body;
  if (!['Approved', 'Rejected', 'Pending'].includes(status)) {
    return res.status(400).json({ error: 'Status must be Approved, Rejected, or Pending.' });
  }
  const leave = db.leaves.find((l) => l.id === req.params.id);
  if (!leave) return res.status(404).json({ error: 'Leave request not found.' });

  const previous = leave.status;
  leave.status = status;

  if (previous !== 'Approved' && status === 'Approved') {
    const emp = db.employees.find((e) => e.id === leave.employeeId);
    if (emp) emp.leaveBalanceDays = Math.max(0, emp.leaveBalanceDays - leave.days);
  }
  saveDb(db);
  res.json(leave);
});

export default router;
