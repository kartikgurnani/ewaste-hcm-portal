import crypto from 'node:crypto';
import { db } from '../data/db.js';

const SECRET_KEYS = new Set([
  'apiKey',
  'apiToken',
  'secretKey',
  'secretAccessKey',
  'privateKey',
  'clientSecret',
  'serviceAccountJson',
  'frontDoorId',
  'accessKeyId',
]);

export function safeJsonParse(raw, fallback = {}) {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return fallback;
  }
}

export function maskSecretValue(value) {
  if (!value || typeof value !== 'string') return '';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 3)}••••${value.slice(-3)}`;
}

export function redactConfig(config = {}) {
  const out = {};
  for (const [k, v] of Object.entries(config)) {
    if (SECRET_KEYS.has(k) || /secret|token|password|privatekey|apikey/i.test(k)) {
      out[k] = v ? maskSecretValue(String(v)) : '';
      out[`${k}Configured`] = Boolean(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function getRawIntegration(id) {
  const row = db.prepare('SELECT * FROM integration_configs WHERE id = ?').get(id);
  if (!row) return null;
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    enabled: Boolean(row.enabled),
    mode: row.mode,
    config: safeJsonParse(row.configJson, {}),
    updatedAt: row.updatedAt,
  };
}

export function getAllIntegrations({ category } = {}) {
  const rows = category
    ? db.prepare('SELECT * FROM integration_configs WHERE category = ? ORDER BY id ASC').all(category)
    : db.prepare('SELECT * FROM integration_configs ORDER BY category ASC, id ASC').all();

  return rows.map((row) => {
    const rawCfg = safeJsonParse(row.configJson, {});
    return {
      id: row.id,
      category: row.category,
      name: row.name,
      enabled: Boolean(row.enabled),
      mode: row.mode,
      config: redactConfig(rawCfg),
      updatedAt: row.updatedAt,
    };
  });
}

export function updateIntegration(id, { enabled, mode, config } = {}) {
  const existing = getRawIntegration(id);
  if (!existing) return null;

  const mergedConfig = { ...existing.config };
  if (config && typeof config === 'object') {
    for (const [k, v] of Object.entries(config)) {
      // Skip masked placeholders so secrets aren't accidentally overwritten
      if (typeof v === 'string' && v.includes('••••')) continue;
      if (k.endsWith('Configured')) continue;
      mergedConfig[k] = v;
    }
  }

  const nextEnabled = enabled === undefined ? existing.enabled : Boolean(enabled);
  const nextMode = mode && ['disabled', 'monitor', 'enforce', 'enabled'].includes(mode)
    ? mode
    : existing.mode;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE integration_configs
    SET enabled = ?, mode = ?, configJson = ?, updatedAt = ?
    WHERE id = ?
  `).run(nextEnabled ? 1 : 0, nextMode, JSON.stringify(mergedConfig), now, id);

  return {
    id: existing.id,
    category: existing.category,
    name: existing.name,
    enabled: nextEnabled,
    mode: nextMode,
    config: redactConfig(mergedConfig),
    updatedAt: now,
  };
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
