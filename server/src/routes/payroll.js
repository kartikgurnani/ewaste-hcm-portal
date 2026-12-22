import { Router } from 'express';
import { loadDb } from '../data/store.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = loadDb();
  const siteMap = Object.fromEntries(db.sites.map((s) => [s.id, s]));

  const rows = db.employees.map((e) => {
    const att = db.attendance.find((a) => a.employeeId === e.id);
    const overtimeHours = att?.overtimeHours || 0;
    const overtimePay = Math.round((e.baseSalary / 160) * 1.5 * overtimeHours);
    const grossPay = e.baseSalary + e.hazardPayAllowance + overtimePay;
    const deductions = Math.round(grossPay * 0.12);
    const netPay = grossPay - deductions;

    return {
      employeeId: e.id,
      employeeCode: e.employeeCode,
      name: e.name,
      role: e.role,
      department: e.department,
      siteCode: siteMap[e.siteId]?.code || 'N/A',
      baseSalary: e.baseSalary,
      hazardPayAllowance: e.hazardPayAllowance,
      overtimeHours,
      overtimePay,
      grossPay,
      deductions,
      netPay,
      status: e.status === 'Active' ? 'Ready' : 'Hold',
    };
  });

  const totals = rows.reduce(
    (acc, r) => ({
      baseSalary: acc.baseSalary + r.baseSalary,
      hazardPayAllowance: acc.hazardPayAllowance + r.hazardPayAllowance,
      overtimePay: acc.overtimePay + r.overtimePay,
      grossPay: acc.grossPay + r.grossPay,
      deductions: acc.deductions + r.deductions,
      netPay: acc.netPay + r.netPay,
    }),
    { baseSalary: 0, hazardPayAllowance: 0, overtimePay: 0, grossPay: 0, deductions: 0, netPay: 0 }
  );

  res.json({
    period: 'December 2026',
    currency: 'INR',
    totals,
    rows,
  });
});

export default router;
