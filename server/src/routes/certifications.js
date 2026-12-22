import { Router } from 'express';
import { db, createId, computeCertStatus } from '../data/db.js';

const router = Router();

router.get('/', (_req, res) => {
  const rows = db.prepare(`
    SELECT c.*, COALESCE(e.name, 'Unknown') AS employeeName, COALESCE(e.role, '') AS employeeRole
    FROM certifications c
    LEFT JOIN employees e ON e.id = c.employeeId
    ORDER BY c.expiryDate ASC
  `).all().map((c) => ({
    ...c,
    status: computeCertStatus(c.expiryDate),
  }));
  res.json(rows);
});

router.post('/', (req, res) => {
  const { employeeId, name, issuer, certificateNumber, issuedDate, expiryDate } = req.body;
  if (!employeeId || !name || !issuer || !expiryDate) {
    return res.status(400).json({ error: 'employeeId, name, issuer, and expiryDate are required.' });
  }
  const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(employeeId);
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });

  const cert = {
    id: createId('cert'),
    employeeId,
    name: name.trim(),
    issuer: issuer.trim(),
    certificateNumber: (certificateNumber || `CERT-${Date.now().toString().slice(-4)}`).trim(),
    issuedDate: issuedDate || new Date().toISOString().slice(0, 10),
    expiryDate,
    status: computeCertStatus(expiryDate),
  };

  db.prepare(`
    INSERT INTO certifications (id, employeeId, name, issuer, certificateNumber, issuedDate, expiryDate, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cert.id, cert.employeeId, cert.name, cert.issuer,
    cert.certificateNumber, cert.issuedDate, cert.expiryDate, cert.status
  );
  res.status(201).json(cert);
});

router.patch('/:id/renew', (req, res) => {
  const cert = db.prepare('SELECT * FROM certifications WHERE id = ?').get(req.params.id);
  if (!cert) return res.status(404).json({ error: 'Certification not found.' });

  const newExpiry = req.body.expiryDate;
  if (!newExpiry) return res.status(400).json({ error: 'expiryDate is required.' });
  const issuedDate = new Date().toISOString().slice(0, 10);
  const status = computeCertStatus(newExpiry);

  db.prepare('UPDATE certifications SET expiryDate = ?, issuedDate = ?, status = ? WHERE id = ?')
    .run(newExpiry, issuedDate, status, cert.id);
  res.json({ ...cert, expiryDate: newExpiry, issuedDate, status });
});

export default router;
