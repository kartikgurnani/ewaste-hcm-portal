import { Router } from 'express';
import { db, createId } from '../data/db.js';
import { getAllIntegrations, updateIntegration, safeJsonParse } from '../services/configStore.js';
import {
  getStorageProviderConfig,
  uploadObject,
  downloadObject,
  deleteObject,
  testStorageConnection,
  sanitizeFileName,
} from '../services/storageService.js';

const router = Router();
const VALID_PROVIDERS = new Set(['aws_s3', 'gcp_storage', 'cloudflare_r2', 'local']);

router.get('/providers', (_req, res) => {
  const counts = db.prepare(`
    SELECT provider, COUNT(*) AS objectCount, COALESCE(SUM(sizeBytes), 0) AS totalBytes
    FROM documents
    GROUP BY provider
  `).all();
  const countMap = Object.fromEntries(counts.map((r) => [r.provider, r]));

  const remoteProviders = getAllIntegrations()
    .filter((i) => i.category === 'storage')
    .map((item) => {
      const runtime = getStorageProviderConfig(item.id);
      const usage = countMap[item.id] || { objectCount: 0, totalBytes: 0 };
      return {
        ...item,
        configured: runtime.configured,
        bucket: runtime.bucket || item.config?.bucket || '',
        region: runtime.region || runtime.projectId || '',
        objectCount: usage.objectCount,
        totalBytes: usage.totalBytes,
      };
    });

  const localUsage = countMap.local || { objectCount: 0, totalBytes: 0 };
  const localProvider = {
    id: 'local',
    category: 'storage',
    name: 'Local Fallback Vault',
    enabled: true,
    mode: 'enabled',
    configured: true,
    bucket: 'local-vault',
    region: 'on-host',
    config: { path: 'server/src/data/uploads' },
    objectCount: localUsage.objectCount,
    totalBytes: localUsage.totalBytes,
    updatedAt: null,
  };

  res.json([...remoteProviders, localProvider]);
});

router.put('/providers/:id', (req, res) => {
  const { id } = req.params;
  if (!['aws_s3', 'gcp_storage', 'cloudflare_r2'].includes(id)) {
    return res.status(404).json({ error: 'Configurable storage provider not found.' });
  }
  const updated = updateIntegration(id, req.body || {});
  const runtime = getStorageProviderConfig(id);
  res.json({ ...updated, configured: runtime.configured });
});

router.post('/test', async (req, res) => {
  const { provider = 'local' } = req.body || {};
  if (!VALID_PROVIDERS.has(provider)) {
    return res.status(400).json({ error: 'Invalid storage provider.' });
  }
  const result = await testStorageConnection(provider);
  res.json(result);
});

router.get('/', (req, res) => {
  const { provider = '', category = '', employeeId = '', siteId = '' } = req.query;
  const conditions = [];
  const params = [];

  if (provider) {
    conditions.push('d.provider = ?');
    params.push(provider);
  }
  if (category) {
    conditions.push('d.category = ?');
    params.push(category);
  }
  if (employeeId) {
    conditions.push('d.employeeId = ?');
    params.push(employeeId);
  }
  if (siteId) {
    conditions.push('d.siteId = ?');
    params.push(siteId);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT d.*, e.name AS employeeName, s.code AS siteCode, s.name AS siteName
    FROM documents d
    LEFT JOIN employees e ON e.id = d.employeeId
    LEFT JOIN sites s ON s.id = d.siteId
    ${where}
    ORDER BY d.uploadedAt DESC
  `).all(...params).map((row) => ({
    ...row,
    metadata: safeJsonParse(row.metadataJson, {}),
  }));

  res.json(rows);
});

router.post('/', async (req, res) => {
  const {
    title,
    fileName,
    content = '',
    encoding = 'utf8',
    mimeType = 'text/plain',
    category = 'Compliance',
    provider = 'local',
    employeeId = null,
    siteId = null,
    uploadedBy = 'HCM Portal',
    metadata = {},
  } = req.body || {};

  if (!title || !fileName) {
    return res.status(400).json({ error: 'title and fileName are required.' });
  }
  if (!VALID_PROVIDERS.has(provider)) {
    return res.status(400).json({ error: 'provider must be aws_s3, gcp_storage, cloudflare_r2, or local.' });
  }

  const buffer = encoding === 'base64'
    ? Buffer.from(String(content), 'base64')
    : Buffer.from(String(content), 'utf8');

  if (buffer.length > 5 * 1024 * 1024) {
    return res.status(413).json({ error: 'Document exceeds 5 MB upload limit.' });
  }

  try {
    const uploadResult = await uploadObject({
      provider,
      fileName,
      buffer,
      mimeType,
    });

    const doc = {
      id: createId('doc'),
      title: String(title).trim(),
      fileName: sanitizeFileName(fileName),
      mimeType,
      sizeBytes: buffer.length,
      category,
      provider: uploadResult.provider,
      bucket: uploadResult.bucket,
      objectKey: uploadResult.objectKey,
      etag: uploadResult.etag,
      url: uploadResult.url,
      employeeId: employeeId || null,
      siteId: siteId || null,
      uploadedBy: String(uploadedBy || 'HCM Portal').trim(),
      uploadedAt: new Date().toISOString(),
      storageStatus: uploadResult.storageStatus,
      metadataJson: JSON.stringify(metadata || {}),
    };

    db.prepare(`
      INSERT INTO documents (
        id, title, fileName, mimeType, sizeBytes, category, provider, bucket, objectKey,
        etag, url, employeeId, siteId, uploadedBy, uploadedAt, storageStatus, metadataJson
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      doc.id, doc.title, doc.fileName, doc.mimeType, doc.sizeBytes, doc.category,
      doc.provider, doc.bucket, doc.objectKey, doc.etag, doc.url,
      doc.employeeId, doc.siteId, doc.uploadedBy, doc.uploadedAt, doc.storageStatus,
      doc.metadataJson
    );

    res.status(201).json({
      ...doc,
      metadata: metadata || {},
      fallback: uploadResult.fallback,
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.get('/:id/download', async (req, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  try {
    const file = await downloadObject(doc);
    res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFileName(doc.fileName)}"`);
    res.setHeader('X-Storage-Source', file.source);
    res.send(file.buffer);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  try {
    await deleteObject(doc);
  } catch {
    // Still remove DB reference if remote cleanup had a transient issue
  }
  db.prepare('DELETE FROM documents WHERE id = ?').run(doc.id);
  res.json({ deleted: doc.id });
});

export default router;
