import { useEffect, useState, useCallback } from 'react';
import { Cloud, Upload, Trash2, Download, Settings, PlugZap } from 'lucide-react';
import { api } from '../api/client.js';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';

const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const PROVIDER_LABELS = {
  aws_s3: 'Amazon S3',
  gcp_storage: 'Google Cloud Storage',
  cloudflare_r2: 'Cloudflare R2',
  local: 'Local Vault',
};

export default function Storage() {
  const [providers, setProviders] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [sites, setSites] = useState([]);
  const [filterProvider, setFilterProvider] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    title: '',
    fileName: 'manifest-note.txt',
    category: 'Compliance',
    provider: 'aws_s3',
    employeeId: '',
    siteId: '',
    mimeType: 'text/plain',
    content: 'EcoRecycle HCM compliance record.',
  });

  const load = useCallback(async () => {
    try {
      const [provs, docs, emps, st] = await Promise.all([
        api.getStorageProviders(),
        api.getDocuments(filterProvider ? { provider: filterProvider } : {}),
        api.getEmployees(),
        api.getSites(),
      ]);
      setProviders(provs);
      setDocuments(docs);
      setEmployees(emps);
      setSites(st);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [filterProvider]);

  useEffect(() => {
    load();
  }, [load]);

  const handleTest = async (providerId) => {
    try {
      const res = await api.testStorageProvider(providerId);
      setNotice(res.message);
      if (!res.ok) setError(res.message);
    } catch (e) {
      setError(e.message);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    try {
      const res = await api.uploadDocument(form);
      setNotice(
        res.fallback
          ? `Uploaded "${res.title}" using Local Fallback (configure ${res.provider} credentials for live cloud upload).`
          : `Uploaded "${res.title}" to ${PROVIDER_LABELS[res.provider] || res.provider}.`
      );
      setShowUpload(false);
      setForm((f) => ({ ...f, title: '', content: '' }));
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.deleteDocument(id);
      setNotice('Document deleted.');
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    try {
      await api.updateStorageProvider(editing.id, {
        enabled: editing.enabled,
        config: editing.config,
      });
      setNotice(`Saved configuration for ${editing.name}.`);
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}
      {notice && <div className="success-banner">{notice}</div>}

      <div className="grid-3">
        {providers.map((p) => (
          <div className="provider-card" key={p.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Cloud size={18} style={{ color: 'var(--primary)' }} />
                <div>
                  <div style={{ fontWeight: 700 }}>{p.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {p.bucket || 'Bucket not set'}
                  </div>
                </div>
              </div>
              <Badge status={p.configured ? 'Configured' : 'Standby'} />
            </div>

            <div className="provider-meta">
              <div>Region / Project: <strong>{p.region || '—'}</strong></div>
              <div>Objects: <strong>{p.objectCount}</strong> · {formatBytes(p.totalBytes)}</div>
            </div>

            <div className="toolbar" style={{ marginTop: 'auto' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => handleTest(p.id)}>
                <PlugZap size={13} /> Test
              </button>
              {p.id !== 'local' && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditing({ ...p, config: { ...p.config } })}
                >
                  <Settings size={13} /> Configure
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Compliance Documents Vault</h2>
          <div className="toolbar">
            <select
              className="select"
              value={filterProvider}
              onChange={(e) => setFilterProvider(e.target.value)}
            >
              <option value="">All Storage Providers</option>
              <option value="aws_s3">Amazon S3</option>
              <option value="gcp_storage">Google Cloud Storage (GCS)</option>
              <option value="cloudflare_r2">Cloudflare R2</option>
              <option value="local">Local Vault</option>
            </select>
            <button className="btn btn-primary" onClick={() => setShowUpload(true)}>
              <Upload size={16} /> Upload Document
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Category</th>
                <th>Provider</th>
                <th>Bucket / Key</th>
                <th>Size</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {documents.length === 0 ? (
                <tr>
                  <td colSpan="7" className="empty-state">No documents stored for this filter.</td>
                </tr>
              ) : (
                documents.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <strong>{doc.title}</strong>
                      <div className="mono" style={{ color: 'var(--text-muted)' }}>{doc.fileName}</div>
                    </td>
                    <td>{doc.category}</td>
                    <td>{PROVIDER_LABELS[doc.provider] || doc.provider}</td>
                    <td className="mono">
                      <div>{doc.bucket}</div>
                      <div style={{ color: 'var(--text-muted)' }}>{doc.objectKey}</div>
                    </td>
                    <td>{formatBytes(doc.sizeBytes)}</td>
                    <td><Badge status={doc.storageStatus} /></td>
                    <td>
                      <div className="toolbar">
                        <a
                          className="btn btn-secondary btn-sm"
                          href={`/api/documents/${doc.id}/download`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Download size={13} />
                        </a>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDelete(doc.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showUpload && (
        <Modal title="Upload Compliance Document" onClose={() => setShowUpload(false)}>
          <form onSubmit={handleUpload}>
            <div className="form-grid">
              <div className="form-field full">
                <label>Document Title</label>
                <input
                  className="input"
                  required
                  placeholder="e.g. Q4 R2v3 Audit Certificate"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>File Name</label>
                <input
                  className="input"
                  required
                  value={form.fileName}
                  onChange={(e) => setForm({ ...form, fileName: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Target Provider</label>
                <select
                  className="select"
                  value={form.provider}
                  onChange={(e) => setForm({ ...form, provider: e.target.value })}
                >
                  <option value="aws_s3">Amazon S3</option>
                  <option value="gcp_storage">Google Cloud Storage (GCS)</option>
                  <option value="cloudflare_r2">Cloudflare R2</option>
                  <option value="local">Local Vault</option>
                </select>
              </div>
              <div className="form-field">
                <label>Category</label>
                <select
                  className="select"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  <option value="Compliance">Compliance</option>
                  <option value="Audit Report">Audit Report</option>
                  <option value="HazMat Manifest">HazMat Manifest</option>
                  <option value="Certificate">Certificate</option>
                  <option value="Payroll Export">Payroll Export</option>
                </select>
              </div>
              <div className="form-field">
                <label>Site (Optional)</label>
                <select
                  className="select"
                  value={form.siteId}
                  onChange={(e) => setForm({ ...form, siteId: e.target.value })}
                >
                  <option value="">None</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-field full">
                <label>Employee (Optional)</label>
                <select
                  className="select"
                  value={form.employeeId}
                  onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                >
                  <option value="">None</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>{emp.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-field full">
                <label>Document Content (UTF-8 text / JSON / CSV)</label>
                <textarea
                  className="input"
                  rows={4}
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setShowUpload(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">Upload</button>
            </div>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal title={`Configure ${editing.name}`} onClose={() => setEditing(null)}>
          <form onSubmit={handleSaveConfig}>
            <div className="form-grid">
              {Object.entries(editing.config)
                .filter(([k]) => !k.endsWith('Configured'))
                .map(([key, val]) => (
                  <div className="form-field full" key={key}>
                    <label>{key}</label>
                    <input
                      className="input"
                      value={val ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          config: { ...editing.config, [key]: e.target.value },
                        })
                      }
                    />
                  </div>
                ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">Save Storage Config</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
