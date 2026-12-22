import { Router } from 'express';
import { loadDb, saveDb, createId, computeCertStatus } from '../data/store.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = loadDb();
  const empMap = Object.fromEntries(db.employees.map((e) => [e.id, e]));
  const items = db.certifications.map((c) => ({
    ...c,
    status: computeCertStatus(c.expiryDate),
    employeeName: empMap[c.employeeId]?.name || 'Unknown',
    employeeRole: empMap[c.employeeId]?.role || '',
  }));
  res.json(items);
});

router.post('/', (req, res) => {
  const db = loadDb();
  const { employeeId, name, issuer, certificateNumber, issuedDate, expiryDate } = req.body;
  if (!employeeId || !name || !issuer || !expiryDate) {
    return res.status(400).json({ error: 'employeeId, name, issuer, and expiryDate are required.' });
  }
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
  db.certifications.unshift(cert);
  saveDb(db);
  res.status(201).json(cert);
});

router.patch('/:id/renew', (req, res) => {
  const db = loadDb();
  const cert = db.certifications.find((c) => c.id === req.params.id);
  if (!cert) return res.status(404).json({ error: 'Certification not found.' });

  const newExpiry = req.body.expiryDate;
  if (!newExpiry) return res.status(400).json({ error: 'expiryDate is required.' });
  cert.expiryDate = newExpiry;
  cert.issuedDate = new Date().toISOString().slice(0, 10);
  cert.status = computeCertStatus(newExpiry);
  saveDb(db);
  res.json(cert);
});

export default router;
