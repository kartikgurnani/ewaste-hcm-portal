import { Router } from 'express';
import { loadDb, saveDb, createId } from '../data/store.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = loadDb();
  const enriched = db.sites.map((site) => {
    const staff = db.employees.filter((e) => e.siteId === site.id);
    return {
      ...site,
      staffCount: staff.length,
      activeCount: staff.filter((e) => e.status === 'Active').length,
    };
  });
  res.json(enriched);
});

router.post('/', (req, res) => {
  const db = loadDb();
  const { code, name, city, state, type = 'Collection Center', capacityTonsPerMonth = 150, manager = '' } = req.body;
  if (!code || !name || !city || !state) {
    return res.status(400).json({ error: 'code, name, city, and state are required.' });
  }
  const site = {
    id: createId('site'),
    code: code.trim().toUpperCase(),
    name: name.trim(),
    city: city.trim(),
    state: state.trim(),
    type,
    capacityTonsPerMonth: Number(capacityTonsPerMonth) || 150,
    currentUtilizationPct: 0,
    safetyStatus: 'Compliant',
    manager: manager.trim() || 'TBD',
  };
  db.sites.push(site);
  saveDb(db);
  res.status(201).json(site);
});

export default router;
