import { Router } from 'express';
import { db, createId } from '../data/db.js';

const router = Router();

router.get('/', (req, res) => {
  const { search = '', department = '', siteId = '', status = '' } = req.query;
  const conditions = [];
  const params = [];

  if (department) {
    conditions.push('e.department = ?');
    params.push(department);
  }
  if (siteId) {
    conditions.push('e.siteId = ?');
    params.push(siteId);
  }
  if (status) {
    conditions.push('e.status = ?');
    params.push(status);
  }
  if (search.trim()) {
    const like = `%${search.trim().toLowerCase()}%`;
    conditions.push('(LOWER(e.name) LIKE ? OR LOWER(e.role) LIKE ? OR LOWER(e.employeeCode) LIKE ? OR LOWER(e.email) LIKE ?)');
    params.push(like, like, like, like);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT e.*, COALESCE(s.name, 'Unassigned') AS siteName, COALESCE(s.code, 'N/A') AS siteCode
    FROM employees e
    LEFT JOIN sites s ON s.id = e.siteId
    ${where}
    ORDER BY e.employeeCode ASC
  `).all(...params);

  res.json(rows);
});

router.post('/', (req, res) => {
  const {
    name,
    email,
    phone = '',
    role,
    department,
    siteId,
    shift = 'Morning',
    baseSalary = 45000,
    hazardPayAllowance = 0,
    leaveBalanceDays = 12,
  } = req.body;

  if (!name || !email || !role || !department || !siteId) {
    return res.status(400).json({
      error: 'Fields name, email, role, department, and siteId are required.',
    });
  }

  const siteExists = db.prepare('SELECT id FROM sites WHERE id = ?').get(siteId);
  if (!siteExists) {
    return res.status(400).json({ error: 'Selected recycling site does not exist.' });
  }

  const maxRow = db
    .prepare("SELECT MAX(CAST(SUBSTR(employeeCode, 4) AS INTEGER)) AS maxNum FROM employees WHERE employeeCode LIKE 'EW-%'")
    .get();
  const nextNum = Math.max(1000, Number(maxRow?.maxNum) || 1000) + 1;
  const employee = {
    id: createId('emp'),
    employeeCode: `EW-${nextNum}`,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    phone: phone.trim(),
    role: role.trim(),
    department: department.trim(),
    siteId,
    status: 'Active',
    shift,
    joinDate: new Date().toISOString().slice(0, 10),
    baseSalary: Number(baseSalary) || 0,
    hazardPayAllowance: Number(hazardPayAllowance) || 0,
    leaveBalanceDays: Number(leaveBalanceDays) || 12,
  };

  try {
    db.prepare(`
      INSERT INTO employees (
        id, employeeCode, name, email, phone, role, department,
        siteId, status, shift, joinDate, baseSalary, hazardPayAllowance, leaveBalanceDays
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      employee.id, employee.employeeCode, employee.name, employee.email,
      employee.phone, employee.role, employee.department, employee.siteId,
      employee.status, employee.shift, employee.joinDate,
      employee.baseSalary, employee.hazardPayAllowance, employee.leaveBalanceDays
    );
    res.status(201).json(employee);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Employee email or code already exists.' });
    }
    throw err;
  }
});

router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Employee not found.' });

  const allowed = [
    'name', 'email', 'phone', 'role', 'department', 'siteId',
    'status', 'shift', 'baseSalary', 'hazardPayAllowance', 'leaveBalanceDays',
  ];
  const updated = { ...existing };
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      updated[key] = ['baseSalary', 'hazardPayAllowance', 'leaveBalanceDays'].includes(key)
        ? Number(req.body[key]) || 0
        : req.body[key];
    }
  }

  db.prepare(`
    UPDATE employees
    SET name = ?, email = ?, phone = ?, role = ?, department = ?, siteId = ?,
        status = ?, shift = ?, baseSalary = ?, hazardPayAllowance = ?, leaveBalanceDays = ?
    WHERE id = ?
  `).run(
    updated.name, updated.email, updated.phone, updated.role, updated.department,
    updated.siteId, updated.status, updated.shift, updated.baseSalary,
    updated.hazardPayAllowance, updated.leaveBalanceDays, req.params.id
  );

  res.json(updated);
});

router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM employees WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Employee not found.' });
  res.json({ deleted: req.params.id });
});

export default router;
