import { useEffect, useState, useCallback } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { api } from '../api/client.js';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';

export default function Certifications() {
  const [certs, setCerts] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    employeeId: '',
    name: '',
    issuer: 'SERI',
    certificateNumber: '',
    expiryDate: '2028-06-30',
  });

  const load = useCallback(async () => {
    try {
      const [c, emps] = await Promise.all([api.getCertifications(), api.getEmployees()]);
      setCerts(c);
      setEmployees(emps);
      setForm((f) => (f.employeeId ? f : { ...f, employeeId: emps[0]?.id || '' }));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRenew = async (id) => {
    const nextExpiry = '2028-12-31';
    try {
      await api.renewCertification(id, nextExpiry);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.createCertification(form);
      setShowModal(false);
      setForm((f) => ({ ...f, name: '', certificateNumber: '' }));
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">EHS, R2v3 &amp; HazMat Certification Registry</h2>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={16} /> Add Certification
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Certification</th>
                <th>Employee</th>
                <th>Issuer</th>
                <th>Certificate #</th>
                <th>Expiry Date</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {certs.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong></td>
                  <td>
                    <div>{c.employeeName}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.employeeRole}</div>
                  </td>
                  <td>{c.issuer}</td>
                  <td><code>{c.certificateNumber}</code></td>
                  <td>{c.expiryDate}</td>
                  <td><Badge status={c.status} /></td>
                  <td>
                    {c.status !== 'Valid' && (
                      <button className="btn btn-secondary btn-sm" onClick={() => handleRenew(c.id)}>
                        <RefreshCw size={14} /> Renew (+2y)
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <Modal title="Record Safety Certification" onClose={() => setShowModal(false)}>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="form-field full">
                <label>Employee</label>
                <select
                  className="select"
                  value={form.employeeId}
                  onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-field full">
                <label>Certification Name</label>
                <input
                  className="input"
                  required
                  placeholder="e.g. R2v3 Battery Handling"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Issuer</label>
                <input
                  className="input"
                  required
                  value={form.issuer}
                  onChange={(e) => setForm({ ...form, issuer: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Certificate Number</label>
                <input
                  className="input"
                  placeholder="Auto-generated if blank"
                  value={form.certificateNumber}
                  onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <label>Expiry Date</label>
                <input
                  className="input"
                  type="date"
                  required
                  value={form.expiryDate}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">Save Certification</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
