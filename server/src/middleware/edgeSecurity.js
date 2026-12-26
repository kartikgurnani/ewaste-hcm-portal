import { getRawIntegration, timingSafeEqualStr } from '../services/configStore.js';
import { extractEdgeContext } from '../services/edgeProviders.js';
import { logSecurityEvent } from '../services/securityLog.js';

// Simple defense-in-depth WAF signatures (mirrors common OWASP CRS / Cloud Armor / Azure WAF rules)
export const WAF_RULES = [
  {
    id: 'CRS-942100',
    name: 'SQL Injection Pattern',
    severity: 'danger',
    pattern: /(\b(union\s+(all\s+)?select|drop\s+table|insert\s+into|delete\s+from|or\s+1\s*=\s*1|waitfor\s+delay)\b|;\s*--\s*)/i,
  },
  {
    id: 'CRS-941100',
    name: 'Cross-Site Scripting (XSS)',
    severity: 'danger',
    pattern: /(<script\b|javascript:|onerror\s*=|onload\s*=|<iframe\b)/i,
  },
  {
    id: 'CRS-930110',
    name: 'Path Traversal Attempt',
    severity: 'warning',
    pattern: /(\.\.[/\\]){2,}|%2e%2e%2f|%2e%2e%5c|\/etc\/passwd/i,
  },
  {
    id: 'CRS-932100',
    name: 'Command Injection Pattern',
    severity: 'danger',
    pattern: /(\|\s*(cat|ls|whoami|id|bash|sh|curl|wget)\b|;\s*(rm\s+-rf|cat\s+\/etc|curl\s+http))/i,
  },
];

// Lightweight in-memory sliding window rate limiter
const rateBuckets = new Map();

export function resetRateLimiter() {
  rateBuckets.clear();
}

export function inspectPayloadWithWaf(rawInput) {
  if (!rawInput) return null;
  const text = typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput);
  if (!text) return null;
  for (const rule of WAF_RULES) {
    if (rule.pattern.test(text)) {
      return rule;
    }
  }
  return null;
}

function getEffectiveWafMode() {
  const candidates = ['akamai_waf', 'azure_waf', 'gcp_waf'];
  let mode = process.env.WAF_MODE || 'monitor';
  let activeProvider = 'app_waf';
  for (const id of candidates) {
    const row = getRawIntegration(id);
    if (row?.enabled) {
      activeProvider = id;
      if (row.mode === 'enforce') {
        mode = 'enforce';
        break;
      }
      if (row.mode === 'monitor') mode = 'monitor';
    }
  }
  return { mode, activeProvider };
}

export function edgeSecurityMiddleware(req, res, next) {
  const edge = extractEdgeContext(req);
  req.edgeContext = edge;

  // Baseline security & traceability headers
  res.setHeader('X-Request-Id', edge.requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
  res.setHeader('X-Edge-Provider', edge.primaryProvider);

  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // CDN cache headers tailored for Cloudflare / Akamai / Azure Front Door
  const cfRow = getRawIntegration('cloudflare_cdn');
  const ttlSec = Number(process.env.CDN_CACHE_TTL_SEC ?? cfRow?.config?.edgeCacheTtlSec ?? 0);
  if (req.method === 'GET' && (req.path.startsWith('/api/ai/m365/openapi.json') || req.path.startsWith('/api/ai/m365/manifest.json'))) {
    const maxAge = ttlSec > 0 ? ttlSec : 300;
    res.setHeader('Cache-Control', `public, max-age=${maxAge}`);
    res.setHeader('CDN-Cache-Control', `public, max-age=${maxAge}`);
    res.setHeader('Cloudflare-CDN-Cache-Control', `public, max-age=${maxAge}`);
  } else if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('CDN-Cache-Control', 'no-store');
    res.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
  }

  // Allow health probes without blocking
  if (req.path === '/api/health' || req.path === '/api/health/gtm' || edge.azure.isHealthProbe) {
    return next();
  }

  // 1. Azure Front Door ID origin lockdown (prevents direct origin bypass)
  const afdRow = getRawIntegration('azure_front_door');
  const expectedFdId = process.env.AZURE_FRONT_DOOR_ID || afdRow?.config?.frontDoorId || '';
  const enforceFdId =
    process.env.AZURE_FRONT_DOOR_ENFORCE === 'true' ||
    Boolean(afdRow?.enabled && afdRow?.config?.enforceFrontDoorId && expectedFdId);

  if (enforceFdId && expectedFdId) {
    const suppliedFdId = edge.azure.frontDoorId || '';
    if (!timingSafeEqualStr(suppliedFdId, expectedFdId)) {
      logSecurityEvent({
        requestId: edge.requestId,
        provider: 'azure_front_door',
        action: 'BLOCKED',
        severity: 'danger',
        ruleId: 'AZFD-ID-LOCK',
        reason: 'Missing or invalid X-Azure-FDID header (origin lockdown)',
        method: req.method,
        path: req.originalUrl,
        clientIp: edge.clientIp,
        country: edge.country,
        rayId: edge.rayId,
      });
      return res.status(403).json({ error: 'Forbidden: request must traverse Azure Front Door.' });
    }
  }

  // 2. Geo-blocking check (Akamai Edgescape / Cloudflare CF-IPCountry)
  const akamaiWafRow = getRawIntegration('akamai_waf');
  const blockedCountriesRaw =
    process.env.BLOCKED_COUNTRIES || akamaiWafRow?.config?.blockedCountries || '';
  const blockedCountries = blockedCountriesRaw
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);

  if (edge.country && blockedCountries.includes(edge.country.toUpperCase())) {
    const provider = edge.cloudflare.country ? 'cloudflare_cdn' : 'akamai_waf';
    logSecurityEvent({
      requestId: edge.requestId,
      provider,
      action: 'BLOCKED',
      severity: 'warning',
      ruleId: 'GEO-BLOCK',
      reason: `Request blocked by country policy (${edge.country.toUpperCase()})`,
      method: req.method,
      path: req.originalUrl,
      clientIp: edge.clientIp,
      country: edge.country,
      rayId: edge.rayId,
    });
    return res.status(403).json({ error: 'Access denied from your region.' });
  }

  // 3. Akamai Bot Score inspection
  if (akamaiWafRow?.enabled && edge.akamai.botScore !== null) {
    const threshold = Number(akamaiWafRow.config?.botScoreThreshold ?? 70);
    if (edge.akamai.botScore >= threshold) {
      const shouldBlock = akamaiWafRow.mode === 'enforce' && akamaiWafRow.config?.blockHighRiskBots !== false;
      logSecurityEvent({
        requestId: edge.requestId,
        provider: 'akamai_waf',
        action: shouldBlock ? 'BLOCKED' : 'FLAGGED',
        severity: shouldBlock ? 'danger' : 'warning',
        ruleId: 'AKAMAI-BOT-SCORE',
        reason: `Akamai bot score ${edge.akamai.botScore} >= threshold ${threshold}`,
        method: req.method,
        path: req.originalUrl,
        clientIp: edge.clientIp,
        country: edge.country,
        rayId: edge.rayId,
      });
      if (shouldBlock) {
        return res.status(403).json({ error: 'Request blocked by Akamai bot protection policy.' });
      }
    }
  }

  // 4. Sliding-window rate limiter
  const maxRequests = Number(process.env.RATE_LIMIT_MAX) || 240;
  const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000;
  const now = Date.now();
  const bucketKey = edge.clientIp || 'unknown';
  const entry = rateBuckets.get(bucketKey) || [];
  const fresh = entry.filter((ts) => now - ts < windowMs);
  fresh.push(now);
  rateBuckets.set(bucketKey, fresh);

  res.setHeader('X-RateLimit-Limit', String(maxRequests));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - fresh.length)));

  if (fresh.length > maxRequests) {
    logSecurityEvent({
      requestId: edge.requestId,
      provider: edge.primaryProvider === 'direct' ? 'gcp_waf' : edge.primaryProvider,
      action: 'BLOCKED',
      severity: 'warning',
      ruleId: 'RATE-LIMIT-429',
      reason: `Exceeded ${maxRequests} requests per ${Math.round(windowMs / 1000)}s`,
      method: req.method,
      path: req.originalUrl,
      clientIp: edge.clientIp,
      country: edge.country,
      rayId: edge.rayId,
    });
    return res.status(429).json({ error: 'Too many requests. Please slow down.' });
  }

  // 5. Defense-in-depth WAF inspection (skip security simulator & document uploads with raw binary/base64 text)
  const skipWafBody =
    req.path === '/api/security/waf/inspect' ||
    req.path === '/api/documents' ||
    req.path === '/api/ai/claude/chat';

  const decodedUrl = (() => {
    try {
      return decodeURIComponent(req.originalUrl || '');
    } catch {
      return req.originalUrl || '';
    }
  })();

  const matchedRule =
    inspectPayloadWithWaf(decodedUrl) ||
    (!skipWafBody && req.body && Object.keys(req.body).length > 0
      ? inspectPayloadWithWaf(req.body)
      : null);

  if (matchedRule) {
    const { mode, activeProvider } = getEffectiveWafMode();
    const shouldBlock = mode === 'enforce';
    logSecurityEvent({
      requestId: edge.requestId,
      provider: activeProvider,
      action: shouldBlock ? 'BLOCKED' : 'FLAGGED',
      severity: matchedRule.severity,
      ruleId: matchedRule.id,
      reason: `${matchedRule.name} (${mode} mode)`,
      method: req.method,
      path: req.originalUrl,
      clientIp: edge.clientIp,
      country: edge.country,
      rayId: edge.rayId,
    });

    if (shouldBlock) {
      return res.status(403).json({
        error: `Request blocked by WAF rule ${matchedRule.id} (${matchedRule.name}).`,
        ruleId: matchedRule.id,
        requestId: edge.requestId,
      });
    }
  }

  return next();
}
