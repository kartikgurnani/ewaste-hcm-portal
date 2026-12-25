import { Router } from 'express';
import { db } from '../data/db.js';
import { getAllIntegrations, updateIntegration } from '../services/configStore.js';
import {
  getGtmHealthPayload,
  purgeCloudflareCache,
  getEdgeProviderSummary,
} from '../services/edgeProviders.js';
import { getRecaptchaSettings, verifyRecaptchaToken } from '../services/recaptcha.js';
import { inspectPayloadWithWaf, WAF_RULES } from '../middleware/edgeSecurity.js';
import { logSecurityEvent } from '../services/securityLog.js';

const router = Router();

const ALLOWED_SECURITY_CATEGORIES = new Set(['edge', 'waf', 'cdn', 'bot']);

router.get('/providers', (req, res) => {
  const { envOverrides } = getEdgeProviderSummary();
  const providers = getAllIntegrations()
    .filter((item) => ALLOWED_SECURITY_CATEGORIES.has(item.category))
    .map((item) => ({
      ...item,
      envActive: Boolean(envOverrides[item.id]),
    }));

  const stats = db.prepare(`
    SELECT
      COUNT(*) AS totalEvents,
      SUM(CASE WHEN action = 'BLOCKED' THEN 1 ELSE 0 END) AS blockedCount,
      SUM(CASE WHEN action = 'FLAGGED' THEN 1 ELSE 0 END) AS flaggedCount,
      SUM(CASE WHEN action = 'CHALLENGED' THEN 1 ELSE 0 END) AS challengedCount
    FROM security_events
  `).get();

  res.json({
    providers,
    stats: {
      totalEvents: stats.totalEvents || 0,
      blockedCount: stats.blockedCount || 0,
      flaggedCount: stats.flaggedCount || 0,
      challengedCount: stats.challengedCount || 0,
    },
    currentRequest: req.edgeContext || null,
    wafRules: WAF_RULES.map(({ id, name, severity }) => ({ id, name, severity })),
    recaptcha: {
      enabled: getRecaptchaSettings().enabled,
      mode: getRecaptchaSettings().mode,
      siteKey: getRecaptchaSettings().siteKey,
      scoreThreshold: getRecaptchaSettings().scoreThreshold,
      enforceOnMutations: getRecaptchaSettings().enforceOnMutations,
      liveReady: getRecaptchaSettings().liveReady,
    },
    gtmHealth: getGtmHealthPayload().gtm,
  });
});

router.put('/providers/:id', (req, res) => {
  const { id } = req.params;
  const all = getAllIntegrations().find((p) => p.id === id);
  if (!all || !ALLOWED_SECURITY_CATEGORIES.has(all.category)) {
    return res.status(404).json({ error: 'Security/edge provider not found.' });
  }
  const updated = updateIntegration(id, req.body || {});
  res.json(updated);
});

router.get('/events', (req, res) => {
  const { provider = '', action = '', limit = '50' } = req.query;
  const conditions = [];
  const params = [];

  if (provider) {
    conditions.push('provider = ?');
    params.push(provider);
  }
  if (action) {
    conditions.push('action = ?');
    params.push(action.toUpperCase());
  }

  const maxRows = Math.min(200, Math.max(1, Number(limit) || 50));
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM security_events ${where} ORDER BY timestamp DESC LIMIT ?`)
    .all(...params, maxRows);

  res.json(rows);
});

router.post('/recaptcha/verify', async (req, res) => {
  const { token, action = 'submit' } = req.body || {};
  const result = await verifyRecaptchaToken({
    token,
    expectedAction: action,
    remoteIp: req.edgeContext?.clientIp || req.ip,
  });

  logSecurityEvent({
    requestId: req.edgeContext?.requestId,
    provider: 'gcp_recaptcha',
    action: result.ok ? 'ALLOWED' : 'CHALLENGED',
    severity: result.ok ? 'info' : 'warning',
    ruleId: 'RECAPTCHA-SCORE',
    reason: result.reason,
    method: 'POST',
    path: '/api/security/recaptcha/verify',
    clientIp: req.edgeContext?.clientIp || req.ip,
    country: req.edgeContext?.country,
    rayId: req.edgeContext?.rayId,
  });

  res.status(result.ok ? 200 : 403).json(result);
});

router.post('/cloudflare/purge', async (req, res) => {
  const { files = [], purgeEverything = false } = req.body || {};
  try {
    const result = await purgeCloudflareCache({
      files,
      purgeEverything: Boolean(purgeEverything),
      requestId: req.edgeContext?.requestId,
    });
    res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    res.status(502).json({ error: `Cloudflare purge error: ${err.message}` });
  }
});

router.post('/waf/inspect', (req, res) => {
  const { sample = '', provider = 'akamai_waf' } = req.body || {};
  if (!sample) return res.status(400).json({ error: 'sample text is required.' });
  const match = inspectPayloadWithWaf(sample);

  const event = logSecurityEvent({
    requestId: req.edgeContext?.requestId,
    provider,
    action: match ? 'FLAGGED' : 'ALLOWED',
    severity: match ? match.severity : 'info',
    ruleId: match ? match.id : 'WAF-CLEAN',
    reason: match ? `Simulator matched ${match.name}` : 'Simulator found no threat signatures',
    method: 'POST',
    path: '/api/security/waf/inspect',
    clientIp: req.edgeContext?.clientIp || req.ip,
    country: req.edgeContext?.country,
    rayId: req.edgeContext?.rayId,
  });

  res.json({
    matched: Boolean(match),
    rule: match ? { id: match.id, name: match.name, severity: match.severity } : null,
    event,
  });
});

export default router;
