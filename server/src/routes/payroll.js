import { Router } from 'express';
import { db } from '../data/db.js';

const router = Router();

router.get('/', (_req, res) => {
  const employees = db.prepare(`
    SELECT
      e.*,
      COALESCE(s.code, 'N/A') AS siteCode,
      COALESCE((
        SELECT SUM(a.overtimeHours)
        FROM attendance a
        WHERE a.employeeId = e.id
      ), 0) AS overtimeHours
    FROM employees e
    LEFT JOIN sites s ON s.id = e.siteId
    ORDER BY e.employeeCode ASC
  `).all();

  const rows = employees.map((e) => {
    const overtimeHours = Number(e.overtimeHours || 0);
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
      siteCode: e.siteCode,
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
