import { Router } from 'express';
import { db, computeCertStatus } from '../data/db.js';

const router = Router();

router.get('/', (_req, res) => {
  const employeeStats = db.prepare(`
    SELECT
      COUNT(*) AS totalEmployees,
      SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS activeEmployees,
      SUM(CASE WHEN status = 'On Leave' THEN 1 ELSE 0 END) AS onLeaveEmployees,
      COALESCE(SUM(baseSalary + hazardPayAllowance), 0) AS monthlyPayroll
    FROM employees
  `).get();

  const totalSites = db.prepare('SELECT COUNT(*) AS count FROM sites').get().count;
  const pendingLeaves = db.prepare("SELECT COUNT(*) AS count FROM leaves WHERE status = 'Pending'").get().count;

  const attendanceStats = db.prepare(`
    SELECT
      SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END) AS presentToday,
      COALESCE(SUM(overtimeHours), 0) AS totalOvertimeHours
    FROM attendance
  `).get();

  const certs = db.prepare(`
    SELECT c.*, e.name AS employeeName
    FROM certifications c
    LEFT JOIN employees e ON e.id = c.employeeId
  `).all().map((c) => ({ ...c, status: computeCertStatus(c.expiryDate) }));

  const validCerts = certs.filter((c) => c.status === 'Valid').length;
  const expiringSoonCerts = certs.filter((c) => c.status === 'Expiring Soon').length;
  const expiredCerts = certs.filter((c) => c.status === 'Expired').length;

  const departmentBreakdown = db.prepare(`
    SELECT department, COUNT(*) AS count
    FROM employees
    GROUP BY department
    ORDER BY count DESC
  `).all();

  const sites = db.prepare(`
    SELECT s.*, COUNT(e.id) AS staffCount
    FROM sites s
    LEFT JOIN employees e ON e.siteId = s.id
    GROUP BY s.id
    ORDER BY s.code ASC
  `).all();

  const pendingLeaveRows = db.prepare(`
    SELECT l.*, e.name AS employeeName
    FROM leaves l
    LEFT JOIN employees e ON e.id = l.employeeId
    WHERE l.status = 'Pending'
    ORDER BY l.appliedAt DESC
  `).all();

  res.json({
    summary: {
      totalEmployees: employeeStats.totalEmployees,
      activeEmployees: employeeStats.activeEmployees || 0,
      onLeaveEmployees: employeeStats.onLeaveEmployees || 0,
      totalSites,
      pendingLeaves,
      presentToday: attendanceStats.presentToday || 0,
      totalOvertimeHours: Number((attendanceStats.totalOvertimeHours || 0).toFixed(1)),
      complianceRatePct: certs.length
        ? Math.round(((validCerts + expiringSoonCerts) / certs.length) * 100)
        : 100,
      validCerts,
      expiringSoonCerts,
      expiredCerts,
      monthlyPayroll: employeeStats.monthlyPayroll || 0,
    },
    departmentBreakdown,
    sites,
    recentAlerts: [
      ...certs
        .filter((c) => c.status !== 'Valid')
        .map((c) => ({
          id: `alert-${c.id}`,
          severity: c.status === 'Expired' ? 'danger' : 'warning',
          title: `${c.name} (${c.status})`,
          detail: `${c.employeeName || 'Unknown'} · Expires ${c.expiryDate}`,
          category: 'Certification',
        })),
      ...pendingLeaveRows.map((l) => ({
        id: `alert-${l.id}`,
        severity: 'info',
        title: `Pending ${l.type}`,
        detail: `${l.employeeName || 'Unknown'} · ${l.startDate} to ${l.endDate} (${l.days}d)`,
        category: 'Leave',
      })),
    ],
  });
});

export default router;
