import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, DB_PATH, withTransaction, computeCertStatus } from './db.js';

const SEED_SITES = [
  ['site-blr', 'BLR-01', 'Bengaluru Dismantling & Recovery Hub', 'Bengaluru', 'Karnataka', 'Processing Plant', 450, 84, 'Compliant', 'Ananya Rao'],
  ['site-pun', 'PUN-02', 'Pune ITAD & Refurbishment Center', 'Pune', 'Maharashtra', 'Refurbishment', 280, 76, 'Compliant', 'Vikram Deshmukh'],
  ['site-chn', 'CHN-03', 'Chennai Hazardous Battery Vault', 'Chennai', 'Tamil Nadu', 'HazMat Storage', 160, 91, 'Audit Due', 'Karthik Subramanian'],
  ['site-hyd', 'HYD-04', 'Hyderabad Reverse Logistics Depot', 'Hyderabad', 'Telangana', 'Collection Center', 220, 68, 'Compliant', 'Meera Nair'],
];

const SEED_EMPLOYEES = [
  ['emp-101', 'EW-1001', 'Ananya Rao', 'ananya.rao@ewastehcm.local', '+91 98450 11201', 'Plant Operations Manager', 'Operations', 'site-blr', 'Active', 'Morning', '2022-03-14', 118000, 8000, 14],
  ['emp-102', 'EW-1002', 'Rohan Kulkarni', 'rohan.kulkarni@ewastehcm.local', '+91 98201 22314', 'HazMat Handling Specialist', 'EHS & Safety', 'site-chn', 'Active', 'Morning', '2023-01-09', 68000, 12000, 11],
  ['emp-103', 'EW-1003', 'Priya Menon', 'priya.menon@ewastehcm.local', '+91 97412 33409', 'EHS Compliance Officer', 'EHS & Safety', 'site-blr', 'Active', 'General', '2021-11-22', 95000, 6500, 18],
  ['emp-104', 'EW-1004', 'Vikram Deshmukh', 'vikram.deshmukh@ewastehcm.local', '+91 98600 44512', 'ITAD & Refurbishment Lead', 'Refurbishment', 'site-pun', 'Active', 'Morning', '2022-07-04', 92000, 4000, 9],
  ['emp-105', 'EW-1005', 'Suresh Babu', 'suresh.babu@ewastehcm.local', '+91 94440 55678', 'PCB Dismantling Technician', 'Processing', 'site-blr', 'Active', 'Afternoon', '2023-06-19', 46000, 7500, 7],
  ['emp-106', 'EW-1006', 'Karthik Subramanian', 'karthik.s@ewastehcm.local', '+91 98401 66789', 'Battery Safety Supervisor', 'EHS & Safety', 'site-chn', 'Active', 'Night', '2022-09-12', 84000, 14000, 12],
  ['emp-107', 'EW-1007', 'Meera Nair', 'meera.nair@ewastehcm.local', '+91 90001 77890', 'Reverse Logistics Coordinator', 'Logistics', 'site-hyd', 'On Leave', 'General', '2023-04-03', 74000, 3000, 6],
  ['emp-108', 'EW-1008', 'Arjun Verma', 'arjun.verma@ewastehcm.local', '+91 98901 88901', 'Collection Fleet Driver', 'Logistics', 'site-hyd', 'Active', 'Morning', '2024-02-15', 38000, 5000, 15],
  ['emp-109', 'EW-1009', 'Neha Joshi', 'neha.joshi@ewastehcm.local', '+91 97654 99012', 'HR & People Partner', 'Human Resources', 'site-pun', 'Active', 'General', '2022-01-17', 88000, 0, 16],
  ['emp-110', 'EW-1010', 'Deepak Yadav', 'deepak.yadav@ewastehcm.local', '+91 99102 10293', 'E-Waste Sorting Technician', 'Processing', 'site-pun', 'Active', 'Afternoon', '2024-05-20', 42000, 6500, 10],
];

const SEED_ATTENDANCE = [
  ['att-1', 'emp-101', 'site-blr', '2026-12-22', 'Morning', '06:58', null, 'Present', 0],
  ['att-2', 'emp-102', 'site-chn', '2026-12-22', 'Morning', '07:05', null, 'Present', 1.5],
  ['att-3', 'emp-103', 'site-blr', '2026-12-22', 'General', '09:02', null, 'Present', 0],
  ['att-4', 'emp-104', 'site-pun', '2026-12-22', 'Morning', '07:19', null, 'Late', 0.5],
  ['att-5', 'emp-105', 'site-blr', '2026-12-22', 'Afternoon', null, null, 'Scheduled', 0],
  ['att-6', 'emp-107', 'site-hyd', '2026-12-22', 'General', null, null, 'On Leave', 0],
  ['att-7', 'emp-108', 'site-hyd', '2026-12-22', 'Morning', '06:51', null, 'Present', 1.0],
  ['att-8', 'emp-109', 'site-pun', '2026-12-22', 'General', '08:55', null, 'Present', 0],
];

const SEED_LEAVES = [
  ['lv-1', 'emp-107', 'Annual Leave', '2026-12-21', '2026-12-24', 4, 'Family travel', 'Approved', '2026-12-10'],
  ['lv-2', 'emp-105', 'Sick Leave', '2026-12-26', '2026-12-27', 2, 'Routine medical checkup', 'Pending', '2026-12-20'],
  ['lv-3', 'emp-102', 'Safety Rest', '2026-12-29', '2026-12-30', 2, 'Post-HazMat containment recovery', 'Pending', '2026-12-21'],
  ['lv-4', 'emp-110', 'Casual Leave', '2026-12-15', '2026-12-15', 1, 'Personal errand', 'Approved', '2026-12-12'],
];

const SEED_CERTIFICATIONS = [
  ['cert-1', 'emp-102', 'R2v3 Hazardous Materials Handling', 'SERI', 'R2V3-2025-8841', '2025-01-15', '2027-01-15'],
  ['cert-2', 'emp-103', 'e-Stewards EHS Lead Auditor', 'BAN / e-Stewards', 'EST-2025-3320', '2025-04-10', '2028-04-10'],
  ['cert-3', 'emp-106', 'Lithium-Ion Thermal Runaway Response', 'NFPA / Safety India', 'LI-2024-7712', '2024-11-30', '2026-11-30'],
  ['cert-4', 'emp-104', 'NIST 800-88 Data Sanitization Specialist', 'NAID / i-SIGMA', 'ITAD-2025-4410', '2025-06-01', '2027-06-01'],
  ['cert-5', 'emp-105', 'OSHA 40-Hour HAZWOPER', 'OSHA Training Institute', 'HAZ-2025-9902', '2025-01-25', '2027-01-25'],
  ['cert-6', 'emp-108', 'Hazardous Waste Transport (ADR/CMVR)', 'MoRTH Safety Council', 'TRN-2025-5521', '2025-08-18', '2027-08-18'],
  ['cert-7', 'emp-101', 'ISO 14001 Environmental Management', 'TUV Rheinland', 'ISO14-2024-1190', '2024-05-12', '2027-05-12'],
];

export function runSeed({ force = false } = {}) {
  return withTransaction(() => {
    const existingSites = db.prepare('SELECT COUNT(*) AS count FROM sites').get().count;
    if (existingSites > 0 && !force) {
      return { seeded: false, message: 'Database already populated.' };
    }

    const insertSite = db.prepare(`
      INSERT OR IGNORE INTO sites (id, code, name, city, state, type, capacityTonsPerMonth, currentUtilizationPct, safetyStatus, manager)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of SEED_SITES) insertSite.run(...row);

    const insertEmployee = db.prepare(`
      INSERT OR IGNORE INTO employees (id, employeeCode, name, email, phone, role, department, siteId, status, shift, joinDate, baseSalary, hazardPayAllowance, leaveBalanceDays)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of SEED_EMPLOYEES) insertEmployee.run(...row);

    const insertAttendance = db.prepare(`
      INSERT OR IGNORE INTO attendance (id, employeeId, siteId, date, shift, clockIn, clockOut, status, overtimeHours)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of SEED_ATTENDANCE) insertAttendance.run(...row);

    const insertLeave = db.prepare(`
      INSERT OR IGNORE INTO leaves (id, employeeId, type, startDate, endDate, days, reason, status, appliedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of SEED_LEAVES) insertLeave.run(...row);

    const insertCert = db.prepare(`
      INSERT OR IGNORE INTO certifications (id, employeeId, name, issuer, certificateNumber, issuedDate, expiryDate, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of SEED_CERTIFICATIONS) {
      insertCert.run(...row, computeCertStatus(row[6]));
    }

    return {
      seeded: true,
      dbPath: DB_PATH,
      counts: {
        sites: db.prepare('SELECT COUNT(*) AS count FROM sites').get().count,
        employees: db.prepare('SELECT COUNT(*) AS count FROM employees').get().count,
        attendance: db.prepare('SELECT COUNT(*) AS count FROM attendance').get().count,
        leaves: db.prepare('SELECT COUNT(*) AS count FROM leaves').get().count,
        certifications: db.prepare('SELECT COUNT(*) AS count FROM certifications').get().count,
      },
    };
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const result = runSeed({ force: true });
  console.log('SQLite seed complete:', result);
}
