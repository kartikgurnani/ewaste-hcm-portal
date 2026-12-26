import { db, createId } from '../data/db.js';

export function logSecurityEvent({
  requestId = null,
  provider = 'app_waf',
  action = 'ALLOWED',
  severity = 'info',
  ruleId = null,
  reason = '',
  method = 'GET',
  path = '/',
  clientIp = null,
  country = null,
  rayId = null,
}) {
  const row = {
    id: createId('sec'),
    requestId,
    provider,
    action,
    severity,
    ruleId,
    reason,
    method,
    path,
    clientIp,
    country,
    rayId,
    timestamp: new Date().toISOString(),
  };

  try {
    db.prepare(`
      INSERT INTO security_events (
        id, requestId, provider, action, severity, ruleId, reason,
        method, path, clientIp, country, rayId, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      row.id, row.requestId, row.provider, row.action, row.severity,
      row.ruleId, row.reason, row.method, row.path, row.clientIp,
      row.country, row.rayId, row.timestamp
    );
  } catch (err) {
    console.error('Failed to persist security event:', err.message);
  }

  return row;
}

export function logAgentActivity({
  agentType,
  action,
  toolName = null,
  summary,
  status = 'Success',
  latencyMs = 0,
  requestId = null,
}) {
  const row = {
    id: createId('agt'),
    agentType,
    action,
    toolName,
    summary,
    status,
    latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0)),
    requestId,
    timestamp: new Date().toISOString(),
  };

  try {
    db.prepare(`
      INSERT INTO agent_activity (
        id, agentType, action, toolName, summary, status, latencyMs, requestId, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      row.id, row.agentType, row.action, row.toolName, row.summary,
      row.status, row.latencyMs, row.requestId, row.timestamp
    );
  } catch (err) {
    console.error('Failed to persist agent activity:', err.message);
  }

  return row;
}
