import { useEffect, useState, useCallback } from 'react';
import { Plus, MapPin } from 'lucide-react';
import { api } from '../api/client.js';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';

export default function Sites() {
  const [sites, setSites] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    code: '',
    name: '',
    city: '',
    state: '',
    type: 'Collection Center',
    capacityTonsPerMonth: 180,
    manager: '',
  });

  const load = useCallback(async () => {
    try {
      setSites(await api.getSites());
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.createSite(form);
      setShowModal(false);
      setForm({ code: '', name: '', city: '', state: '', type: 'Collection Center', capacityTonsPerMonth: 180, manager: '' });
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
          <h2 className="card-title">Recycling &amp; Hazardous Storage Facilities</h2>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={16} /> Add Site
          </button>
        </div>

        <div className="grid-2">
          {sites.map((site) => (
            <div className="card" style={{ marginBottom: 0, boxShadow: 'none' }} key={site.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>{site.code}</span>
                  <h3 style={{ fontSize: 16, fontWeight: 700 }}>{site.name}</h3>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                    <MapPin size={14} /> {site.city}, {site.state}
                  </div>
                </div>
                <Badge status={site.safetyStatus} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13, margin: '12px 0' }}>
                <div><strong>Type:</strong> {site.type}</div>
                <div><strong>Manager:</strong> {site.manager}</div>
                <div><strong>Staff:</strong> {site.activeCount} active / {site.staffCount} total</div>
                <div><strong>Capacity:</strong> {site.capacityTonsPerMonth} tons/mo</div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span>Throughput Utilization</span>
                  <strong>{site.currentUtilizationPct}%</strong>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${site.currentUtilizationPct}%` }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {showModal && (
        <Modal title="Register New Recycling Site" onClose={() => setShowModal(false)}>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="form-field">
                <label>Site Code</label>
                <input
                  className="input"
                  required
                  placeholder="DEL-05"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Facility Type</label>
                <select
                  className="select"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                >
                  <option value="Processing Plant">Processing Plant</option>
                  <option value="Refurbishment">Refurbishment</option>
                  <option value="HazMat Storage">HazMat Storage</option>
                  <option value="Collection Center">Collection Center</option>
                </select>
              </div>
              <div className="form-field full">
                <label>Facility Name</label>
                <input
                  className="input"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>City</label>
                <input
                  className="input"
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>State</label>
                <input
                  className="input"
                  required
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Capacity (tons/mo)</label>
                <input
                  className="input"
                  type="number"
                  value={form.capacityTonsPerMonth}
                  onChange={(e) => setForm({ ...form, capacityTonsPerMonth: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Site Manager</label>
                <input
                  className="input"
                  value={form.manager}
                  onChange={(e) => setForm({ ...form, manager: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">Add Site</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
