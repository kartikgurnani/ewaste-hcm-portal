import { Router } from 'express';
import { loadDb, computeCertStatus } from '../data/store.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = loadDb();
  const activeEmployees = db.employees.filter((e) => e.status === 'Active').length;
  const onLeaveEmployees = db.employees.filter((e) => e.status === 'On Leave').length;
  const pendingLeaves = db.leaves.filter((l) => l.status === 'Pending').length;

  const certStatuses = db.certifications.map((c) => ({
    ...c,
    status: computeCertStatus(c.expiryDate),
  }));
  const validCerts = certStatuses.filter((c) => c.status === 'Valid').length;
  const expiringSoonCerts = certStatuses.filter((c) => c.status === 'Expiring Soon').length;
  const expiredCerts = certStatuses.filter((c) => c.status === 'Expired').length;

  const presentToday = db.attendance.filter(
    (a) => a.status === 'Present' || a.status === 'Late'
  ).length;
  const totalOvertime = db.attendance.reduce((sum, a) => sum + (a.overtimeHours || 0), 0);

  const deptCounts = db.employees.reduce((acc, emp) => {
    acc[emp.department] = (acc[emp.department] || 0) + 1;
    return acc;
  }, {});

  const monthlyPayroll = db.employees.reduce(
    (sum, e) => sum + Number(e.baseSalary || 0) + Number(e.hazardPayAllowance || 0),
    0
  );

  res.json({
    summary: {
      totalEmployees: db.employees.length,
      activeEmployees,
      onLeaveEmployees,
      totalSites: db.sites.length,
      pendingLeaves,
      presentToday,
      totalOvertimeHours: Number(totalOvertime.toFixed(1)),
      complianceRatePct: certStatuses.length
        ? Math.round(((validCerts + expiringSoonCerts) / certStatuses.length) * 100)
        : 100,
      validCerts,
      expiringSoonCerts,
      expiredCerts,
      monthlyPayroll,
    },
    departmentBreakdown: Object.entries(deptCounts).map(([department, count]) => ({
      department,
      count,
    })),
    sites: db.sites.map((site) => ({
      ...site,
      staffCount: db.employees.filter((e) => e.siteId === site.id).length,
    })),
    recentAlerts: [
      ...certStatuses
        .filter((c) => c.status !== 'Valid')
        .map((c) => {
          const emp = db.employees.find((e) => e.id === c.employeeId);
          return {
            id: `alert-${c.id}`,
            severity: c.status === 'Expired' ? 'danger' : 'warning',
            title: `${c.name} (${c.status})`,
            detail: `${emp ? emp.name : 'Unknown'} · Expires ${c.expiryDate}`,
            category: 'Certification',
          };
        }),
      ...db.leaves
        .filter((l) => l.status === 'Pending')
        .map((l) => {
          const emp = db.employees.find((e) => e.id === l.employeeId);
          return {
            id: `alert-${l.id}`,
            severity: 'info',
            title: `Pending ${l.type}`,
            detail: `${emp ? emp.name : 'Unknown'} · ${l.startDate} to ${l.endDate} (${l.days}d)`,
            category: 'Leave',
          };
        }),
    ],
  });
});

export default router;
