import { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client.js';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';

const DEPARTMENTS = ['Operations', 'EHS & Safety', 'Processing', 'Refurbishment', 'Logistics', 'Human Resources'];

const EMPTY_FORM = {
  name: '',
  email: '',
  phone: '',
  role: '',
  department: 'Processing',
  siteId: 'site-blr',
  shift: 'Morning',
  baseSalary: 48000,
  hazardPayAllowance: 5000,
};

export default function Employees() {
  const [employees, setEmployees] = useState([]);
  const [sites, setSites] = useState([]);
  const [filters, setFilters] = useState({ search: '', department: '', siteId: '' });
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [emps, siteList] = await Promise.all([
        api.getEmployees(filters),
        api.getSites(),
      ]);
      setEmployees(emps);
      setSites(siteList);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.createEmployee(form);
      setShowModal(false);
      setForm(EMPTY_FORM);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Remove ${name} from the directory?`)) return;
    try {
      await api.deleteEmployee(id);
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
          <div className="toolbar">
            <input
              className="input"
              placeholder="Search name, code, role..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            />
            <select
              className="select"
              value={filters.department}
              onChange={(e) => setFilters({ ...filters, department: e.target.value })}
            >
              <option value="">All Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              className="select"
              value={filters.siteId}
              onChange={(e) => setFilters({ ...filters, siteId: e.target.value })}
            >
              <option value="">All Sites</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>{s.code} — {s.city}</option>
              ))}
            </select>
          </div>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={16} /> Add Employee
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Employee</th>
                <th>Role &amp; Department</th>
                <th>Site</th>
                <th>Shift</th>
                <th>Leave Bal.</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {employees.length === 0 ? (
                <tr>
                  <td colSpan="8" className="empty-state">No employees match the current filters.</td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp.id}>
                    <td><strong>{emp.employeeCode}</strong></td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{emp.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{emp.email}</div>
                    </td>
                    <td>
                      <div>{emp.role}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{emp.department}</div>
                    </td>
                    <td>{emp.siteCode}</td>
                    <td>{emp.shift}</td>
                    <td>{emp.leaveBalanceDays}d</td>
                    <td><Badge status={emp.status} /></td>
                    <td>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(emp.id, emp.name)}
                        title="Remove employee"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <Modal title="Add New Employee" onClose={() => setShowModal(false)}>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="form-field">
                <label>Full Name</label>
                <input
                  className="input"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Email</label>
                <input
                  className="input"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Role</label>
                <input
                  className="input"
                  required
                  placeholder="e.g. HazMat Technician"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Department</label>
                <select
                  className="select"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Recycling Site</label>
                <select
                  className="select"
                  value={form.siteId}
                  onChange={(e) => setForm({ ...form, siteId: e.target.value })}
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.city}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Shift</label>
                <select
                  className="select"
                  value={form.shift}
                  onChange={(e) => setForm({ ...form, shift: e.target.value })}
                >
                  <option value="Morning">Morning</option>
                  <option value="Afternoon">Afternoon</option>
                  <option value="Night">Night</option>
                  <option value="General">General</option>
                </select>
              </div>
              <div className="form-field">
                <label>Base Salary (INR/mo)</label>
                <input
                  className="input"
                  type="number"
                  value={form.baseSalary}
                  onChange={(e) => setForm({ ...form, baseSalary: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Hazard Pay (INR/mo)</label>
                <input
                  className="input"
                  type="number"
                  value={form.hazardPayAllowance}
                  onChange={(e) => setForm({ ...form, hazardPayAllowance: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">Create Employee</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
