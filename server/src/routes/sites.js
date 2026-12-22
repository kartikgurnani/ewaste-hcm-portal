import { Router } from 'express';
import { db, createId } from '../data/db.js';

const router = Router();

router.get('/', (_req, res) => {
  const rows = db.prepare(`
    SELECT
      s.*,
      COUNT(e.id) AS staffCount,
      SUM(CASE WHEN e.status = 'Active' THEN 1 ELSE 0 END) AS activeCount
    FROM sites s
    LEFT JOIN employees e ON e.siteId = s.id
    GROUP BY s.id
    ORDER BY s.code ASC
  `).all().map((row) => ({
    ...row,
    activeCount: row.activeCount || 0,
  }));
  res.json(rows);
});

router.post('/', (req, res) => {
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

  try {
    db.prepare(`
      INSERT INTO sites (id, code, name, city, state, type, capacityTonsPerMonth, currentUtilizationPct, safetyStatus, manager)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      site.id, site.code, site.name, site.city, site.state,
      site.type, site.capacityTonsPerMonth, site.currentUtilizationPct,
      site.safetyStatus, site.manager
    );
    res.status(201).json(site);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Site code already exists.' });
    }
    throw err;
  }
});

export default router;
