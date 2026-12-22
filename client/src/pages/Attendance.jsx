import { useEffect, useState, useCallback } from 'react';
import { LogIn, LogOut } from 'lucide-react';
import { api } from '../api/client.js';
import Badge from '../components/Badge.jsx';

export default function Attendance() {
  const [records, setRecords] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [selectedEmp, setSelectedEmp] = useState('');
  const [shift, setShift] = useState('Morning');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [att, emps] = await Promise.all([api.getAttendance(), api.getEmployees()]);
      setRecords(att);
      setEmployees(emps);
      if (!selectedEmp && emps.length > 0) setSelectedEmp(emps[0].id);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [selectedEmp]);

  useEffect(() => {
    load();
  }, [load]);

  const handleClockIn = async () => {
    if (!selectedEmp) return;
    try {
      await api.clockIn(selectedEmp, shift);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleClockOut = async (id) => {
    try {
      await api.clockOut(id);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Quick Shift Clock-In (2026-12-22)</h2>
          <div className="toolbar">
            <select
              className="select"
              value={selectedEmp}
              onChange={(e) => setSelectedEmp(e.target.value)}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name} ({e.siteCode})</option>
              ))}
            </select>
            <select className="select" value={shift} onChange={(e) => setShift(e.target.value)}>
              <option value="Morning">Morning</option>
              <option value="Afternoon">Afternoon</option>
              <option value="Night">Night</option>
              <option value="General">General</option>
            </select>
            <button className="btn btn-primary" onClick={handleClockIn}>
              <LogIn size={16} /> Clock In
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Site</th>
                <th>Shift</th>
                <th>Clock In</th>
                <th>Clock Out</th>
                <th>Overtime</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{rec.employeeName}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{rec.employeeRole}</div>
                  </td>
                  <td>{rec.siteCode}</td>
                  <td>{rec.shift}</td>
                  <td>{rec.clockIn || '—'}</td>
                  <td>{rec.clockOut || '—'}</td>
                  <td>{rec.overtimeHours ? `${rec.overtimeHours}h` : '—'}</td>
                  <td><Badge status={rec.status} /></td>
                  <td>
                    {rec.clockIn && !rec.clockOut && (
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleClockOut(rec.id)}
                      >
                        <LogOut size={14} /> Clock Out
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
