import { useEffect, useState, useCallback } from 'react';
import { Plus, Check, X } from 'lucide-react';
import { api } from '../api/client.js';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';

export default function Leaves() {
  const [leaves, setLeaves] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    employeeId: '',
    type: 'Annual Leave',
    startDate: '2026-12-28',
    endDate: '2026-12-29',
    reason: '',
  });

  const load = useCallback(async () => {
    try {
      const [lv, emps] = await Promise.all([api.getLeaves(), api.getEmployees()]);
      setLeaves(lv);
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

  const handleAction = async (id, status) => {
    try {
      await api.updateLeaveStatus(id, status);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.createLeave(form);
      setShowModal(false);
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
          <h2 className="card-title">Leave Requests Queue</h2>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={16} /> Submit Request
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Type</th>
                <th>Dates</th>
                <th>Days</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {leaves.map((lv) => (
                <tr key={lv.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{lv.employeeName}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{lv.department}</div>
                  </td>
                  <td>{lv.type}</td>
                  <td>{lv.startDate} to {lv.endDate}</td>
                  <td>{lv.days}d</td>
                  <td>{lv.reason || '—'}</td>
                  <td><Badge status={lv.status} /></td>
                  <td>
                    {lv.status === 'Pending' ? (
                      <div className="toolbar">
                        <button className="btn btn-primary btn-sm" onClick={() => handleAction(lv.id, 'Approved')}>
                          <Check size={14} /> Approve
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleAction(lv.id, 'Rejected')}>
                          <X size={14} /> Reject
                        </button>
                      </div>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Processed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <Modal title="Submit Leave Request" onClose={() => setShowModal(false)}>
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
                    <option key={e.id} value={e.id}>{e.name} (Balance: {e.leaveBalanceDays}d)</option>
                  ))}
                </select>
              </div>
              <div className="form-field full">
                <label>Leave Type</label>
                <select
                  className="select"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                >
                  <option value="Annual Leave">Annual Leave</option>
                  <option value="Sick Leave">Sick Leave</option>
                  <option value="Casual Leave">Casual Leave</option>
                  <option value="Safety Rest">Safety Rest (Post-HazMat)</option>
                </select>
              </div>
              <div className="form-field">
                <label>Start Date</label>
                <input
                  className="input"
                  type="date"
                  required
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>End Date</label>
                <input
                  className="input"
                  type="date"
                  required
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <label>Reason</label>
                <input
                  className="input"
                  placeholder="Optional note"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">Submit Leave</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
