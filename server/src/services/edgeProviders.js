import crypto from 'node:crypto';
import { getRawIntegration } from './configStore.js';
import { logSecurityEvent } from './securityLog.js';

function firstHeader(headers, keys) {
  for (const key of keys) {
    const val = headers[key];
    if (val && typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

function parseAkamaiEdgescape(headerVal) {
  if (!headerVal) return {};
  const result = {};
  for (const pair of headerVal.split(',')) {
    const [k, v] = pair.split('=');
    if (k && v) result[k.trim()] = v.trim();
  }
  return result;
}

function parseAkamaiBotScore(headerVal) {
  if (!headerVal) return null;
  // Format examples: "score=85;category=bot" or numeric "85"
  const match = headerVal.match(/score=(\d+)/i) || headerVal.match(/^(\d+)$/);
  return match ? Number(match[1]) : null;
}

export function extractEdgeContext(req) {
  const h = req.headers;
  const requestId = firstHeader(h, ['x-request-id', 'x-correlation-id']) || `req-${crypto.randomBytes(6).toString('hex')}`;

  // Cloudflare CDN headers
  const cfConnectingIp = firstHeader(h, ['cf-connecting-ip']);
  const cfRay = firstHeader(h, ['cf-ray']);
  const cfCountry = firstHeader(h, ['cf-ipcountry']);
  const cfCacheStatus = firstHeader(h, ['cf-cache-status']);
  const cfVisitor = firstHeader(h, ['cf-visitor']);

  // Akamai GTM / WAF headers
  const akamaiTrueClientIp = firstHeader(h, ['true-client-ip']);
  const akamaiGrn = firstHeader(h, ['akamai-grn']);
  const akamaiBot = firstHeader(h, ['akamai-bot']);
  const akamaiBotScore = parseAkamaiBotScore(akamaiBot);
  const akamaiEdgescape = parseAkamaiEdgescape(firstHeader(h, ['x-akamai-edgescape']));
  const akamaiGtmRegion = firstHeader(h, ['x-akamai-gtm-region', 'x-akamai-datacenter']);

  // Azure Front Door & Azure WAF headers
  const azureFrontDoorId = firstHeader(h, ['x-azure-fdid']);
  const azureRef = firstHeader(h, ['x-azure-ref']);
  const azureSocketIp = firstHeader(h, ['x-azure-socketip']);
  const azureClientIp = firstHeader(h, ['x-azure-clientip']);
  const azureHealthProbe = firstHeader(h, ['x-fd-healthprobe']) === '1';

  // GCP Cloud Armor / Load Balancer headers
  const gcpTraceContext = firstHeader(h, ['x-cloud-trace-context']);
  const gcpIapJwt = Boolean(firstHeader(h, ['x-goog-iap-jwt-assertion']));
  const gcpRegion = firstHeader(h, ['x-gcp-region', 'x-cloud-armor-policy']);

  // Determine real client IP & country
  const xff = firstHeader(h, ['x-forwarded-for']);
  const forwardedIp = xff ? xff.split(',')[0].trim() : null;
  const clientIp =
    cfConnectingIp ||
    akamaiTrueClientIp ||
    azureClientIp ||
    azureSocketIp ||
    forwardedIp ||
    req.socket?.remoteAddress ||
    '127.0.0.1';

  const country =
    cfCountry ||
    akamaiEdgescape.country_code ||
    firstHeader(h, ['x-client-geo-country', 'x-country-code']) ||
    null;

  const detectedProviders = [];
  if (cfRay || cfConnectingIp) detectedProviders.push('cloudflare_cdn');
  if (akamaiGrn || akamaiTrueClientIp || akamaiBot || akamaiEdgescape.country_code || akamaiGtmRegion) {
    detectedProviders.push(akamaiGtmRegion ? 'akamai_gtm' : 'akamai_waf');
  }
  if (azureFrontDoorId || azureRef || azureHealthProbe) detectedProviders.push('azure_front_door');
  if (gcpTraceContext || gcpIapJwt || gcpRegion) detectedProviders.push('gcp_waf');

  const rayId = cfRay || azureRef || akamaiGrn || (gcpTraceContext ? gcpTraceContext.split('/')[0] : null) || requestId;

  return {
    requestId,
    clientIp,
    country,
    rayId,
    detectedProviders,
    primaryProvider: detectedProviders[0] || 'direct',
    cloudflare: {
      present: Boolean(cfRay || cfConnectingIp),
      ray: cfRay,
      country: cfCountry,
      cacheStatus: cfCacheStatus,
      visitor: cfVisitor,
    },
    akamai: {
      present: Boolean(akamaiGrn || akamaiTrueClientIp || akamaiBot || akamaiEdgescape.country_code),
      grn: akamaiGrn,
      trueClientIp: akamaiTrueClientIp,
      botHeader: akamaiBot,
      botScore: akamaiBotScore,
      edgescape: akamaiEdgescape,
      gtmRegion: akamaiGtmRegion,
    },
    azure: {
      present: Boolean(azureFrontDoorId || azureRef || azureHealthProbe),
      frontDoorId: azureFrontDoorId,
      ref: azureRef,
      socketIp: azureSocketIp,
      isHealthProbe: azureHealthProbe,
    },
    gcp: {
      present: Boolean(gcpTraceContext || gcpIapJwt || gcpRegion),
      traceContext: gcpTraceContext,
      hasIapAssertion: gcpIapJwt,
      region: gcpRegion,
    },
  };
}

export function getGtmHealthPayload() {
  const gtmRow = getRawIntegration('akamai_gtm');
  const cfg = gtmRow?.config || {};
  const dcList = String(process.env.AKAMAI_GTM_DATACENTERS || cfg.datacenterMap || 'BLR-DC1:ap-south-1,PUN-DC2:ap-south-2')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [name, region] = entry.split(':');
      return { name: name || entry, region: region || 'global', status: 'healthy' };
    });

  return {
    status: 'ok',
    service: 'ewaste-hcm-server',
    gtm: {
      enabled: process.env.AKAMAI_GTM_ENABLED === 'true' || Boolean(gtmRow?.enabled),
      propertyDomain: process.env.AKAMAI_GTM_DOMAIN || cfg.propertyDomain || '',
      failoverPolicy: cfg.failoverPolicy || 'weighted-latency',
      activeRegion: process.env.CLOUD_REGION || dcList[0]?.region || 'ap-south-1',
      datacenters: dcList,
    },
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

export async function purgeCloudflareCache({ files = [], purgeEverything = false, requestId = null } = {}) {
  const row = getRawIntegration('cloudflare_cdn');
  const cfg = row?.config || {};
  const zoneId = process.env.CLOUDFLARE_ZONE_ID || cfg.zoneId || '';
  const apiToken = process.env.CLOUDFLARE_API_TOKEN || cfg.apiToken || '';

  const payload = purgeEverything
    ? { purge_everything: true }
    : { files: Array.isArray(files) && files.length ? files : ['/api/dashboard', '/api/sites'] };

  if (zoneId && apiToken) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/purge_cache`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    logSecurityEvent({
      requestId,
      provider: 'cloudflare_cdn',
      action: res.ok && data.success ? 'ALLOWED' : 'FLAGGED',
      severity: res.ok && data.success ? 'info' : 'warning',
      ruleId: 'CF-CACHE-PURGE',
      reason: res.ok && data.success
        ? `Cloudflare cache purged (${purgeEverything ? 'everything' : `${payload.files.length} URL(s)`})`
        : `Cloudflare purge failed: HTTP ${res.status}`,
      method: 'POST',
      path: '/api/security/cloudflare/purge',
      rayId: data.result?.id || null,
    });
    return {
      ok: Boolean(res.ok && data.success),
      source: 'cloudflare_api',
      zoneId,
      payload,
      response: data,
    };
  }

  // Dry-run mode when Cloudflare zone/token aren't configured
  logSecurityEvent({
    requestId,
    provider: 'cloudflare_cdn',
    action: 'ALLOWED',
    severity: 'info',
    ruleId: 'CF-CACHE-PURGE-DRYRUN',
    reason: `Simulated Cloudflare cache purge (${purgeEverything ? 'everything' : `${payload.files.length} URL(s)`})`,
    method: 'POST',
    path: '/api/security/cloudflare/purge',
  });
  return {
    ok: true,
    simulated: true,
    source: 'dry_run',
    zoneId: zoneId || '(not configured)',
    payload,
    message: 'Cloudflare credentials not set; purge request recorded in dry-run mode.',
  };
}

export function getEdgeProviderSummary() {
  const ids = [
    'akamai_gtm',
    'akamai_waf',
    'cloudflare_cdn',
    'azure_front_door',
    'azure_waf',
    'gcp_waf',
    'gcp_recaptcha',
  ];
  const envOverrides = {
    akamai_gtm: process.env.AKAMAI_GTM_ENABLED === 'true',
    akamai_waf: process.env.AKAMAI_WAF_ENABLED === 'true',
    cloudflare_cdn: Boolean(process.env.CLOUDFLARE_ZONE_ID && process.env.CLOUDFLARE_API_TOKEN),
    azure_front_door: Boolean(process.env.AZURE_FRONT_DOOR_ID),
    azure_waf: process.env.AZURE_WAF_ENABLED === 'true',
    gcp_waf: process.env.GCP_WAF_ENABLED === 'true' || Boolean(process.env.GCP_CLOUD_ARMOR_POLICY),
    gcp_recaptcha: process.env.RECAPTCHA_ENABLED === 'true' || Boolean(process.env.GCP_RECAPTCHA_SITE_KEY),
  };
  return { ids, envOverrides };
}
