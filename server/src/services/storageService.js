import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getRawIntegration, safeJsonParse } from './configStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const LOCAL_UPLOAD_DIR = process.env.LOCAL_UPLOAD_DIR
  ? path.resolve(process.env.LOCAL_UPLOAD_DIR)
  : path.join(__dirname, '..', 'data', 'uploads');

fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function sanitizeFileName(name = 'document.txt') {
  const base = path.basename(String(name)).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'document.txt';
}

export function resolveLocalPath(objectKey) {
  const safeKey = objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(LOCAL_UPLOAD_DIR, safeKey);
  if (!resolved.startsWith(path.resolve(LOCAL_UPLOAD_DIR) + path.sep)) {
    throw new Error('Invalid storage object key (path traversal rejected).');
  }
  return resolved;
}

/**
 * Generates AWS Signature Version 4 headers (works for Amazon S3 & Cloudflare R2).
 */
export function signAwsV4Request({
  method,
  url,
  region,
  service = 's3',
  accessKeyId,
  secretAccessKey,
  payload = '',
  contentType,
  amzDate,
}) {
  const parsed = new URL(url);
  const now = amzDate ? null : new Date();
  const isoDate = amzDate || now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = isoDate.slice(0, 8);
  const payloadHash = sha256Hex(payload);

  const headersToSign = {
    host: parsed.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': isoDate,
  };
  if (contentType) headersToSign['content-type'] = contentType;

  const sortedKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${String(headersToSign[k]).trim()}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalUri = parsed.pathname
    .split('/')
    .map((seg) => encodeRfc3986(decodeURIComponent(seg)))
    .join('/');

  const queryEntries = [];
  parsed.searchParams.forEach((v, k) => queryEntries.push([encodeRfc3986(k), encodeRfc3986(v)]));
  queryEntries.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  const canonicalQuery = queryEntries.map(([k, v]) => `${k}=${v}`).join('&');

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri || '/',
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    isoDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return {
    ...headersToSign,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export function getStorageProviderConfig(provider) {
  if (provider === 'aws_s3') {
    const row = getRawIntegration('aws_s3');
    const cfg = row?.config || {};
    const region = process.env.AWS_REGION || process.env.AWS_S3_REGION || cfg.region || 'ap-south-1';
    const bucket = process.env.AWS_S3_BUCKET || cfg.bucket || '';
    const prefix = process.env.AWS_S3_PREFIX || cfg.prefix || 'hcm-compliance/';
    const endpoint = process.env.AWS_S3_ENDPOINT || cfg.endpoint || '';
    const accessKeyId = process.env.AWS_ACCESS_KEY_ID || cfg.accessKeyId || '';
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || cfg.secretAccessKey || '';
    return {
      provider: 'aws_s3',
      enabled: Boolean(row?.enabled) || Boolean(bucket && accessKeyId && secretAccessKey),
      region,
      bucket,
      prefix,
      endpoint: endpoint || (bucket ? `https://${bucket}.s3.${region}.amazonaws.com` : ''),
      accessKeyId,
      secretAccessKey,
      configured: Boolean(bucket && accessKeyId && secretAccessKey),
    };
  }

  if (provider === 'cloudflare_r2') {
    const row = getRawIntegration('cloudflare_r2');
    const cfg = row?.config || {};
    const accountId = process.env.CLOUDFLARE_R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID || cfg.accountId || '';
    const bucket = process.env.CLOUDFLARE_R2_BUCKET || cfg.bucket || '';
    const prefix = process.env.CLOUDFLARE_R2_PREFIX || cfg.prefix || 'hcm-compliance/';
    const publicUrl = process.env.CLOUDFLARE_R2_PUBLIC_URL || cfg.publicUrl || '';
    const accessKeyId = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || cfg.accessKeyId || '';
    const secretAccessKey = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || cfg.secretAccessKey || '';
    const endpoint = accountId ? `https://${accountId}.r2.cloudflarestorage.com/${bucket}` : '';
    return {
      provider: 'cloudflare_r2',
      enabled: Boolean(row?.enabled) || Boolean(accountId && bucket && accessKeyId && secretAccessKey),
      region: 'auto',
      accountId,
      bucket,
      prefix,
      publicUrl,
      endpoint,
      accessKeyId,
      secretAccessKey,
      configured: Boolean(accountId && bucket && accessKeyId && secretAccessKey),
    };
  }

  if (provider === 'gcp_storage') {
    const row = getRawIntegration('gcp_storage');
    const cfg = row?.config || {};
    const projectId = process.env.GCP_STORAGE_PROJECT_ID || process.env.GCP_PROJECT_ID || cfg.projectId || '';
    const bucket = process.env.GCP_STORAGE_BUCKET || cfg.bucket || '';
    const prefix = process.env.GCP_STORAGE_PREFIX || cfg.prefix || 'hcm-compliance/';
    const accessToken = process.env.GCP_STORAGE_ACCESS_TOKEN || cfg.apiToken || '';
    const serviceAccountJson = process.env.GCP_SERVICE_ACCOUNT_JSON || cfg.serviceAccountJson || '';
    return {
      provider: 'gcp_storage',
      enabled: Boolean(row?.enabled) || Boolean(bucket && (accessToken || serviceAccountJson)),
      projectId,
      bucket,
      prefix,
      accessToken,
      serviceAccountJson,
      configured: Boolean(bucket && (accessToken || serviceAccountJson)),
    };
  }

  return {
    provider: 'local',
    enabled: true,
    bucket: 'local-vault',
    prefix: '',
    configured: true,
  };
}

function base64Url(input) {
  return Buffer.from(input).toString('base64url');
}

async function getGcsBearerToken(cfg) {
  if (cfg.accessToken) return cfg.accessToken;
  if (!cfg.serviceAccountJson) {
    throw new Error('Missing GCP service account JSON or access token.');
  }
  const sa = typeof cfg.serviceAccountJson === 'string'
    ? safeJsonParse(cfg.serviceAccountJson, null)
    : cfg.serviceAccountJson;
  if (!sa?.client_email || !sa?.private_key) {
    throw new Error('Invalid GCP service account JSON (requires client_email and private_key).');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/devstorage.read_write',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = signer.sign(sa.private_key, 'base64url');
  const assertion = `${signingInput}.${signature}`;

  const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `GCP OAuth token error (${res.status})`);
  }
  return data.access_token;
}

function buildS3ObjectUrl(cfg, objectKey) {
  const encodedKey = objectKey.split('/').map(encodeURIComponent).join('/');
  if (cfg.provider === 'cloudflare_r2') {
    return `https://${cfg.accountId}.r2.cloudflarestorage.com/${encodeURIComponent(cfg.bucket)}/${encodedKey}`;
  }
  if (cfg.endpoint && !cfg.endpoint.includes(`${cfg.bucket}.s3.`)) {
    return `${cfg.endpoint.replace(/\/$/, '')}/${encodeURIComponent(cfg.bucket)}/${encodedKey}`;
  }
  return `https://${cfg.bucket}.s3.${cfg.region}.amazonaws.com/${encodedKey}`;
}

function writeLocalObject(objectKey, buffer) {
  const filePath = resolveLocalPath(objectKey);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer);
  return {
    etag: `"local-${sha256Hex(buffer).slice(0, 16)}"`,
    filePath,
  };
}

export async function uploadObject({ provider = 'local', fileName, buffer, mimeType = 'application/octet-stream' }) {
  const cfg = getStorageProviderConfig(provider);
  const safeName = sanitizeFileName(fileName);
  const prefix = (cfg.prefix || '').replace(/^\/+/, '');
  const objectKey = `${prefix}${Date.now()}-${safeName}`;

  if (provider === 'local' || !cfg.configured) {
    const local = writeLocalObject(objectKey, buffer);
    return {
      provider: provider === 'local' ? 'local' : provider,
      effectiveProvider: 'local',
      bucket: cfg.bucket || 'local-vault',
      objectKey,
      etag: local.etag,
      url: null,
      storageStatus: provider === 'local' ? 'Stored (Local)' : 'Local Fallback',
      fallback: provider !== 'local',
    };
  }

  if (provider === 'aws_s3' || provider === 'cloudflare_r2') {
    const targetUrl = buildS3ObjectUrl(cfg, objectKey);
    const headers = signAwsV4Request({
      method: 'PUT',
      url: targetUrl,
      region: cfg.region,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      payload: buffer,
      contentType: mimeType,
    });
    const res = await fetch(targetUrl, { method: 'PUT', headers, body: buffer });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`${provider} upload failed (${res.status}): ${errText.slice(0, 180)}`);
    }
    const publicUrl =
      provider === 'cloudflare_r2' && cfg.publicUrl
        ? `${cfg.publicUrl.replace(/\/$/, '')}/${objectKey}`
        : targetUrl;
    return {
      provider,
      effectiveProvider: provider,
      bucket: cfg.bucket,
      objectKey,
      etag: res.headers.get('etag') || `"${sha256Hex(buffer).slice(0, 16)}"`,
      url: publicUrl,
      storageStatus: provider === 'aws_s3' ? 'Stored (S3)' : 'Stored (R2)',
      fallback: false,
    };
  }

  if (provider === 'gcp_storage') {
    const token = await getGcsBearerToken(cfg);
    const uploadUrl = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(
      cfg.bucket
    )}/o?uploadType=media&name=${encodeURIComponent(objectKey)}`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': mimeType,
      },
      body: buffer,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`GCS upload failed (${res.status}): ${data.error?.message || 'Unknown error'}`);
    }
    return {
      provider: 'gcp_storage',
      effectiveProvider: 'gcp_storage',
      bucket: cfg.bucket,
      objectKey: data.name || objectKey,
      etag: data.etag || `gcs-${data.generation || ''}`,
      url: `https://storage.googleapis.com/${encodeURIComponent(cfg.bucket)}/${encodeURIComponent(data.name || objectKey)}`,
      storageStatus: 'Stored (GCS)',
      fallback: false,
    };
  }

  throw new Error(`Unsupported storage provider: ${provider}`);
}

export async function downloadObject(doc) {
  // Always serve from local vault if file exists locally (covers local + fallback docs)
  try {
    const localPath = resolveLocalPath(doc.objectKey);
    if (fs.existsSync(localPath)) {
      return {
        buffer: fs.readFileSync(localPath),
        mimeType: doc.mimeType,
        source: 'local',
      };
    }
  } catch {
    // Fall through to remote check
  }

  const cfg = getStorageProviderConfig(doc.provider);
  if ((doc.provider === 'aws_s3' || doc.provider === 'cloudflare_r2') && cfg.configured) {
    const targetUrl = buildS3ObjectUrl(cfg, doc.objectKey);
    const headers = signAwsV4Request({
      method: 'GET',
      url: targetUrl,
      region: cfg.region,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    });
    const res = await fetch(targetUrl, { method: 'GET', headers });
    if (!res.ok) throw new Error(`${doc.provider} download failed (${res.status})`);
    return {
      buffer: Buffer.from(await res.arrayBuffer()),
      mimeType: res.headers.get('content-type') || doc.mimeType,
      source: doc.provider,
    };
  }

  if (doc.provider === 'gcp_storage' && cfg.configured) {
    const token = await getGcsBearerToken(cfg);
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(
      cfg.bucket
    )}/o/${encodeURIComponent(doc.objectKey)}?alt=media`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`GCS download failed (${res.status})`);
    return {
      buffer: Buffer.from(await res.arrayBuffer()),
      mimeType: res.headers.get('content-type') || doc.mimeType,
      source: 'gcp_storage',
    };
  }

  // Seeded metadata-only record (no binary attached)
  const placeholder = JSON.stringify(
    {
      documentId: doc.id,
      title: doc.title,
      fileName: doc.fileName,
      provider: doc.provider,
      bucket: doc.bucket,
      objectKey: doc.objectKey,
      note: 'Metadata-only sample record. Upload a file or configure live cloud credentials to store binary content.',
    },
    null,
    2
  );
  return {
    buffer: Buffer.from(placeholder, 'utf8'),
    mimeType: 'application/json',
    source: 'metadata_placeholder',
  };
}

export async function deleteObject(doc) {
  try {
    const localPath = resolveLocalPath(doc.objectKey);
    if (fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
      return { deleted: true, source: 'local' };
    }
  } catch {
    // ignore
  }

  const cfg = getStorageProviderConfig(doc.provider);
  if ((doc.provider === 'aws_s3' || doc.provider === 'cloudflare_r2') && cfg.configured) {
    const targetUrl = buildS3ObjectUrl(cfg, doc.objectKey);
    const headers = signAwsV4Request({
      method: 'DELETE',
      url: targetUrl,
      region: cfg.region,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    });
    await fetch(targetUrl, { method: 'DELETE', headers });
    return { deleted: true, source: doc.provider };
  }

  if (doc.provider === 'gcp_storage' && cfg.configured) {
    const token = await getGcsBearerToken(cfg);
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(
      cfg.bucket
    )}/o/${encodeURIComponent(doc.objectKey)}`;
    await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    return { deleted: true, source: 'gcp_storage' };
  }

  return { deleted: true, source: 'metadata_only' };
}

export async function testStorageConnection(provider) {
  if (provider === 'local') {
    fs.accessSync(LOCAL_UPLOAD_DIR, fs.constants.R_OK | fs.constants.W_OK);
    return {
      ok: true,
      provider: 'local',
      source: 'local',
      message: `Local upload vault is writable (${LOCAL_UPLOAD_DIR}).`,
    };
  }

  const cfg = getStorageProviderConfig(provider);
  if (!cfg.configured) {
    return {
      ok: true,
      simulated: true,
      provider,
      source: 'dry_run',
      message: `${provider} credentials are not configured yet; uploads will safely use Local Fallback until configured.`,
    };
  }

  try {
    if (provider === 'aws_s3' || provider === 'cloudflare_r2') {
      const url = provider === 'cloudflare_r2'
        ? `https://${cfg.accountId}.r2.cloudflarestorage.com/${encodeURIComponent(cfg.bucket)}?list-type=2&max-keys=1`
        : `${buildS3ObjectUrl(cfg, '')}?list-type=2&max-keys=1`;
      const headers = signAwsV4Request({
        method: 'GET',
        url,
        region: cfg.region,
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      });
      const res = await fetch(url, { method: 'GET', headers });
      return {
        ok: res.ok,
        provider,
        source: 'live',
        status: res.status,
        message: res.ok ? `Connected to ${provider} bucket "${cfg.bucket}".` : `${provider} returned HTTP ${res.status}.`,
      };
    }

    if (provider === 'gcp_storage') {
      const token = await getGcsBearerToken(cfg);
      const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(cfg.bucket)}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      return {
        ok: res.ok,
        provider,
        source: 'live',
        status: res.status,
        message: res.ok ? `Connected to GCS bucket "${cfg.bucket}".` : `GCS returned HTTP ${res.status}.`,
      };
    }
  } catch (err) {
    return { ok: false, provider, source: 'live', message: err.message };
  }

  return { ok: false, provider, message: `Unsupported provider: ${provider}` };
}
