import { Router } from 'express';
import { loadDb, saveDb, createId } from '../data/store.js';

const router = Router();

router.get('/', (req, res) => {
  const db = loadDb();
  const { search = '', department = '', siteId = '', status = '' } = req.query;
  const q = search.trim().toLowerCase();

  const siteMap = Object.fromEntries(db.sites.map((s) => [s.id, s]));

  const filtered = db.employees
    .filter((e) => {
      if (department && e.department !== department) return false;
      if (siteId && e.siteId !== siteId) return false;
      if (status && e.status !== status) return false;
      if (q) {
        return (
          e.name.toLowerCase().includes(q) ||
          e.role.toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q) ||
          e.email.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .map((e) => ({
      ...e,
      siteName: siteMap[e.siteId]?.name || 'Unassigned',
      siteCode: siteMap[e.siteId]?.code || 'N/A',
    }));

  res.json(filtered);
});

router.post('/', (req, res) => {
  const db = loadDb();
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

  const nextNum = 1001 + db.employees.length;
  const employee = {
    id: createId('emp'),
    employeeCode: `EW-${nextNum}`,
    name: name.trim(),
    email: email.trim(),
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

  db.employees.push(employee);
  saveDb(db);
  res.status(201).json(employee);
});

router.put('/:id', (req, res) => {
  const db = loadDb();
  const idx = db.employees.findIndex((e) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Employee not found.' });

  const allowed = [
    'name',
    'email',
    'phone',
    'role',
    'department',
    'siteId',
    'status',
    'shift',
    'baseSalary',
    'hazardPayAllowance',
    'leaveBalanceDays',
  ];
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      db.employees[idx][key] = ['baseSalary', 'hazardPayAllowance', 'leaveBalanceDays'].includes(key)
        ? Number(req.body[key]) || 0
        : req.body[key];
    }
  }
  saveDb(db);
  res.json(db.employees[idx]);
});

router.delete('/:id', (req, res) => {
  const db = loadDb();
  const idx = db.employees.findIndex((e) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Employee not found.' });

  const [removed] = db.employees.splice(idx, 1);
  saveDb(db);
  res.json({ deleted: removed.id });
});

export default router;
