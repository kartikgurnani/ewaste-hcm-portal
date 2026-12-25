import { getRawIntegration } from './configStore.js';
import { logSecurityEvent } from './securityLog.js';

export function getRecaptchaSettings() {
  const row = getRawIntegration('gcp_recaptcha');
  const cfg = row?.config || {};
  const projectId = process.env.GCP_RECAPTCHA_PROJECT_ID || process.env.GCP_PROJECT_ID || cfg.projectId || '';
  const siteKey = process.env.GCP_RECAPTCHA_SITE_KEY || cfg.siteKey || '';
  const apiKey = process.env.GCP_RECAPTCHA_API_KEY || cfg.apiKey || '';
  const secretKey = process.env.GCP_RECAPTCHA_SECRET_KEY || cfg.secretKey || '';
  const mode = process.env.GCP_RECAPTCHA_MODE || cfg.mode || 'enterprise';
  const scoreThreshold = Number(process.env.GCP_RECAPTCHA_SCORE_THRESHOLD ?? cfg.scoreThreshold ?? 0.5);
  const enabled = process.env.RECAPTCHA_ENABLED === 'true' || Boolean(row?.enabled);
  const enforceOnMutations =
    process.env.RECAPTCHA_ENFORCE_MUTATIONS === 'true' || Boolean(cfg.enforceOnMutations);

  return {
    enabled,
    mode,
    projectId,
    siteKey,
    apiKeyConfigured: Boolean(apiKey),
    secretKeyConfigured: Boolean(secretKey),
    apiKey,
    secretKey,
    scoreThreshold: Number.isFinite(scoreThreshold) ? scoreThreshold : 0.5,
    enforceOnMutations,
    liveReady: mode === 'enterprise'
      ? Boolean(projectId && siteKey && apiKey)
      : Boolean(secretKey),
  };
}

export async function verifyRecaptchaToken({ token, expectedAction = 'submit', remoteIp = '' } = {}) {
  const settings = getRecaptchaSettings();

  if (!token || typeof token !== 'string') {
    return {
      ok: false,
      verified: false,
      score: 0,
      threshold: settings.scoreThreshold,
      mode: settings.mode,
      source: 'validation',
      reason: 'Missing reCAPTCHA token.',
    };
  }

  // Live GCP reCAPTCHA Enterprise assessment
  if (settings.mode === 'enterprise' && settings.projectId && settings.siteKey && settings.apiKey) {
    const url = `https://recaptchaenterprise.googleapis.com/v1/projects/${encodeURIComponent(
      settings.projectId
    )}/assessments?key=${encodeURIComponent(settings.apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: {
          token,
          siteKey: settings.siteKey,
          expectedAction,
          ...(remoteIp ? { userIpAddress: remoteIp } : {}),
        },
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        verified: false,
        score: 0,
        threshold: settings.scoreThreshold,
        mode: 'enterprise',
        source: 'gcp_recaptcha_enterprise',
        reason: data.error?.message || `GCP reCAPTCHA API returned HTTP ${res.status}`,
      };
    }

    const tokenValid = Boolean(data.tokenProperties?.valid);
    const actionMatches =
      !expectedAction || !data.tokenProperties?.action || data.tokenProperties.action === expectedAction;
    const score = Number(data.riskAnalysis?.score ?? 0);
    const passed = tokenValid && actionMatches && score >= settings.scoreThreshold;

    return {
      ok: passed,
      verified: passed,
      tokenValid,
      actionMatches,
      score,
      threshold: settings.scoreThreshold,
      reasons: data.riskAnalysis?.reasons || [],
      mode: 'enterprise',
      source: 'gcp_recaptcha_enterprise',
      reason: !tokenValid
        ? `Invalid token (${data.tokenProperties?.invalidReason || 'unknown'})`
        : !actionMatches
        ? `Action mismatch: expected ${expectedAction}`
        : passed
        ? 'Assessment passed'
        : `Risk score ${score.toFixed(2)} below threshold ${settings.scoreThreshold.toFixed(2)}`,
    };
  }

  // Live Google reCAPTCHA v3/v2 siteverify fallback
  if (settings.secretKey) {
    const params = new URLSearchParams({
      secret: settings.secretKey,
      response: token,
      ...(remoteIp ? { remoteip: remoteIp } : {}),
    });

    const res = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = await res.json().catch(() => ({}));
    const score = data.score !== undefined ? Number(data.score) : data.success ? 1 : 0;
    const passed = Boolean(data.success) && score >= settings.scoreThreshold;
    return {
      ok: passed,
      verified: passed,
      score,
      threshold: settings.scoreThreshold,
      mode: 'siteverify',
      source: 'google_recaptcha_siteverify',
      reason: passed ? 'Siteverify passed' : (data['error-codes'] || ['Low score or invalid token']).join(', '),
    };
  }

  // Local dry-run / sandbox evaluation when cloud credentials are not configured
  const lower = token.toLowerCase();
  const isSimulatedFail = lower.includes('fail') || lower.includes('bot') || lower.includes('invalid');
  const score = isSimulatedFail ? 0.15 : 0.92;
  const passed = !isSimulatedFail && score >= settings.scoreThreshold;

  return {
    ok: passed,
    verified: passed,
    score,
    threshold: settings.scoreThreshold,
    mode: settings.mode,
    source: 'dry_run',
    simulated: true,
    reason: passed
      ? 'Verified in local dry-run mode (configure GCP_RECAPTCHA_* credentials for live assessments).'
      : 'Rejected in local dry-run mode (test token indicates bot/invalid signal).',
  };
}

export function recaptchaMiddleware(expectedAction = 'mutation') {
  return async (req, res, next) => {
    const settings = getRecaptchaSettings();
    if (!settings.enabled || !settings.enforceOnMutations) return next();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

    const token =
      req.headers['x-recaptcha-token'] ||
      req.headers['x-gcp-recaptcha-token'] ||
      req.body?.recaptchaToken;

    const result = await verifyRecaptchaToken({
      token,
      expectedAction,
      remoteIp: req.edgeContext?.clientIp || req.ip,
    });

    if (!result.ok) {
      logSecurityEvent({
        requestId: req.edgeContext?.requestId,
        provider: 'gcp_recaptcha',
        action: 'CHALLENGED',
        severity: 'warning',
        ruleId: 'RECAPTCHA-VERIFY',
        reason: result.reason,
        method: req.method,
        path: req.originalUrl,
        clientIp: req.edgeContext?.clientIp || req.ip,
        country: req.edgeContext?.country,
        rayId: req.edgeContext?.rayId,
      });
      return res.status(403).json({
        error: 'reCAPTCHA verification failed.',
        recaptcha: {
          score: result.score,
          threshold: result.threshold,
          reason: result.reason,
          source: result.source,
        },
      });
    }

    req.recaptcha = result;
    return next();
  };
}
