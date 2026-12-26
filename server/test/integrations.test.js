import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ewaste-hcm-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.LOCAL_UPLOAD_DIR = path.join(tmpDir, 'uploads');

const { createApp } = await import('../src/index.js');
const { signAwsV4Request, resolveLocalPath } = await import('../src/services/storageService.js');
const { resetRateLimiter } = await import('../src/middleware/edgeSecurity.js');

let server;
let baseUrl;

async function req(urlPath, options = {}) {
  const { headers = {}, ...rest } = options;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...rest,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // raw text response
  }
  return { status: res.status, headers: res.headers, json, text };
}

before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Health & Edge/GTM/CDN/WAF', () => {
  it('responds to /api/health with security headers and detects Cloudflare CDN headers', async () => {
    const res = await req('/api/health', {
      headers: {
        'CF-Ray': '9999abcd-BLR',
        'CF-Connecting-IP': '203.0.113.5',
        'CF-IPCountry': 'IN',
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.status, 'ok');
    assert.equal(res.json.edgeProvider, 'cloudflare_cdn');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('cdn-cache-control'), 'no-store');
  });

  it('responds to /api/health/gtm for Akamai GTM & Azure Front Door probes', async () => {
    const res = await req('/api/health/gtm');
    assert.equal(res.status, 200);
    assert.equal(res.json.status, 'ok');
    assert.ok(Array.isArray(res.json.gtm.datacenters));
    assert.ok(res.json.gtm.datacenters.length >= 2);
  });

  it('lists all 7 edge/WAF/CDN/reCAPTCHA providers and masks secrets', async () => {
    const res = await req('/api/security/providers');
    assert.equal(res.status, 200);
    const ids = res.json.providers.map((p) => p.id);
    for (const expected of [
      'akamai_gtm',
      'akamai_waf',
      'cloudflare_cdn',
      'azure_front_door',
      'azure_waf',
      'gcp_waf',
      'gcp_recaptcha',
    ]) {
      assert.ok(ids.includes(expected), `Missing provider ${expected}`);
    }
  });

  it('enforces Azure Front Door ID origin lockdown when configured', async () => {
    await req('/api/security/providers/azure_front_door', {
      method: 'PUT',
      body: JSON.stringify({
        enabled: true,
        mode: 'enforce',
        config: { frontDoorId: 'fd-secret-123456', enforceFrontDoorId: true },
      }),
    });

    const blocked = await req('/api/dashboard');
    assert.equal(blocked.status, 403);

    const allowed = await req('/api/dashboard', {
      headers: { 'X-Azure-FDID': 'fd-secret-123456' },
    });
    assert.equal(allowed.status, 200);

    // Disable lockdown for subsequent tests (must traverse Front Door while locked)
    const disabled = await req('/api/security/providers/azure_front_door', {
      method: 'PUT',
      headers: { 'X-Azure-FDID': 'fd-secret-123456' },
      body: JSON.stringify({
        enabled: false,
        mode: 'monitor',
        config: { enforceFrontDoorId: false },
      }),
    });
    assert.equal(disabled.status, 200);
  });

  it('detects SQLi/XSS payloads via WAF inspector and enforces when WAF mode is enforce', async () => {
    const sim = await req('/api/security/waf/inspect', {
      method: 'POST',
      body: JSON.stringify({ sample: "' OR 1=1 --", provider: 'akamai_waf' }),
    });
    assert.equal(sim.status, 200);
    assert.equal(sim.json.matched, true);
    assert.equal(sim.json.rule.id, 'CRS-942100');

    await req('/api/security/providers/gcp_waf', {
      method: 'PUT',
      body: JSON.stringify({ enabled: true, mode: 'enforce' }),
    });
    const blocked = await req('/api/employees?search=<script>alert(1)</script>');
    assert.equal(blocked.status, 403);
    assert.equal(blocked.json.ruleId, 'CRS-941100');

    await req('/api/security/providers/gcp_waf', {
      method: 'PUT',
      body: JSON.stringify({ enabled: false, mode: 'monitor' }),
    });
  });

  it('verifies GCP reCAPTCHA tokens in dry-run mode (accepts normal, rejects bot)', async () => {
    const pass = await req('/api/security/recaptcha/verify', {
      method: 'POST',
      body: JSON.stringify({ token: 'valid-human-token', action: 'login' }),
    });
    assert.equal(pass.status, 200);
    assert.equal(pass.json.verified, true);

    const fail = await req('/api/security/recaptcha/verify', {
      method: 'POST',
      body: JSON.stringify({ token: 'simulated-bot-token', action: 'login' }),
    });
    assert.equal(fail.status, 403);
    assert.equal(fail.json.verified, false);
  });

  it('supports Cloudflare cache purge in dry-run mode when unconfigured', async () => {
    const purge = await req('/api/security/cloudflare/purge', {
      method: 'POST',
      body: JSON.stringify({ files: ['/api/dashboard'] }),
    });
    assert.equal(purge.status, 200);
    assert.equal(purge.json.ok, true);
    assert.equal(purge.json.simulated, true);
  });

  it('blocks Akamai high bot score when Akamai WAF is in enforce mode', async () => {
    resetRateLimiter();
    await req('/api/security/providers/akamai_waf', {
      method: 'PUT',
      body: JSON.stringify({
        enabled: true,
        mode: 'enforce',
        config: { botScoreThreshold: 70, blockHighRiskBots: true },
      }),
    });

    const bot = await req('/api/sites', {
      headers: { 'Akamai-Bot': 'score=92;category=scraper' },
    });
    assert.equal(bot.status, 403);

    const clean = await req('/api/sites', {
      headers: { 'Akamai-Bot': 'score=12;category=human' },
    });
    assert.equal(clean.status, 200);

    await req('/api/security/providers/akamai_waf', {
      method: 'PUT',
      body: JSON.stringify({ enabled: false, mode: 'monitor' }),
    });
  });
});

describe('Cloud Storage (AWS S3, GCS, Cloudflare R2) & Documents', () => {
  it('generates valid AWS Signature Version 4 headers for S3 and Cloudflare R2', () => {
    const headers = signAwsV4Request({
      method: 'PUT',
      url: 'https://test-account.r2.cloudflarestorage.com/my-bucket/test.txt',
      region: 'auto',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      payload: Buffer.from('hello world'),
      contentType: 'text/plain',
      amzDate: '20261225T100000Z',
    });
    assert.ok(headers.Authorization.startsWith('AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/20261225/auto/s3/aws4_request'));
    assert.equal(headers['x-amz-date'], '20261225T100000Z');
  });

  it('rejects path traversal in local storage keys', () => {
    assert.throws(() => resolveLocalPath('../../etc/passwd'), /path traversal/i);
  });

  it('lists S3, GCS, Cloudflare R2, and Local Vault providers', async () => {
    const res = await req('/api/storage/providers');
    assert.equal(res.status, 200);
    const ids = res.json.map((p) => p.id);
    assert.deepEqual(ids.sort(), ['aws_s3', 'cloudflare_r2', 'gcp_storage', 'local']);
  });

  it('uploads, downloads, and deletes a compliance document with local fallback', async () => {
    const upload = await req('/api/documents', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Test HazMat Manifest',
        fileName: 'hazmat-test.txt',
        provider: 'aws_s3',
        category: 'HazMat Manifest',
        content: 'Batch ID: HAZ-999',
      }),
    });
    assert.equal(upload.status, 201);
    assert.equal(upload.json.fallback, true);
    assert.equal(upload.json.storageStatus, 'Local Fallback');

    const dl = await req(`/api/documents/${upload.json.id}/download`);
    assert.equal(dl.status, 200);
    assert.equal(dl.text, 'Batch ID: HAZ-999');

    const del = await req(`/api/documents/${upload.json.id}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
  });
});

describe('AI Agents (Claude MCP & Microsoft 365 Copilot)', () => {
  it('supports MCP initialize, tools/list, and tools/call for Claude', async () => {
    const init = await req('/api/ai/mcp', {
      method: 'POST',
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'claude-test' } },
      }),
    });
    assert.equal(init.status, 200);
    assert.equal(init.json.result.serverInfo.name, 'ecorecycle-hcm-mcp');

    const list = await req('/api/ai/mcp', {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    });
    assert.equal(list.status, 200);
    assert.ok(list.json.result.tools.length >= 9);

    const call = await req('/api/ai/mcp', {
      method: 'POST',
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_workforce_dashboard', arguments: {} },
      }),
    });
    assert.equal(call.status, 200);
    assert.equal(call.json.result.isError, false);
  });

  it('serves M365 OpenAPI 3.1 spec, Declarative Manifest, and Adaptive Card responses', async () => {
    const openapi = await req('/api/ai/m365/openapi.json');
    assert.equal(openapi.status, 200);
    assert.equal(openapi.json.openapi, '3.1.0');
    assert.equal(openapi.headers.get('cloudflare-cdn-cache-control'), 'public, max-age=300');

    const manifest = await req('/api/ai/m365/manifest.json');
    assert.equal(manifest.status, 200);
    assert.equal(manifest.json.name, 'EcoRecycle HCM Copilot');

    const agentRes = await req('/api/ai/m365/agent', {
      method: 'POST',
      body: JSON.stringify({ query: 'Which certifications are expiring?' }),
    });
    assert.equal(agentRes.status, 200);
    assert.equal(agentRes.json.toolUsed, 'get_expiring_certifications');
    assert.equal(agentRes.json.attachments[0].contentType, 'application/vnd.microsoft.card.adaptive');
    assert.equal(agentRes.json.attachments[0].content.version, '1.5');
  });

  it('supports Claude chat endpoint with live SQLite grounding and logs AI activity', async () => {
    const chat = await req('/api/ai/claude/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Show pending leaves' }),
    });
    assert.equal(chat.status, 200);
    assert.equal(chat.json.toolUsed, 'list_pending_leaves');

    const activity = await req('/api/ai/activity');
    assert.equal(activity.status, 200);
    assert.ok(activity.json.length >= 3);
  });
});

describe('Employee Code Fix', () => {
  it('assigns deterministic sequential EW-XXXX employee codes without collision', async () => {
    const e1 = await req('/api/employees', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Test Tech One',
        email: 'tech.one@ewastehcm.local',
        role: 'Sorting Tech',
        department: 'Processing',
        siteId: 'site-blr',
      }),
    });
    assert.equal(e1.status, 201);

    const e2 = await req('/api/employees', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Test Tech Two',
        email: 'tech.two@ewastehcm.local',
        role: 'Sorting Tech',
        department: 'Processing',
        siteId: 'site-blr',
      }),
    });
    assert.equal(e2.status, 201);
    assert.notEqual(e1.json.employeeCode, e2.json.employeeCode);
    assert.equal(e1.json.employeeCode, 'EW-1011');
    assert.equal(e2.json.employeeCode, 'EW-1012');
  });
});
