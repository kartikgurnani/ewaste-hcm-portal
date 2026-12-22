import { useEffect, useState } from 'react';
import { Wallet, ShieldAlert, TrendingUp } from 'lucide-react';
import { api } from '../api/client.js';
import StatCard from '../components/StatCard.jsx';
import Badge from '../components/Badge.jsx';

const formatINR = (val) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);

export default function Payroll() {
  const [payroll, setPayroll] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getPayroll().then(setPayroll).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="error-banner">{error}</div>;
  if (!payroll) return <div className="empty-state">Calculating payroll run...</div>;

  const { period, totals, rows } = payroll;

  return (
    <div>
      <div className="stats-grid">
        <StatCard label="Gross Payroll" value={formatINR(totals.grossPay)} subtitle={period} icon={Wallet} />
        <StatCard label="Hazard Allowances" value={formatINR(totals.hazardPayAllowance)} subtitle="EHS & battery handling" icon={ShieldAlert} />
        <StatCard label="Net Disbursement" value={formatINR(totals.netPay)} subtitle={`Deductions: ${formatINR(totals.deductions)}`} icon={TrendingUp} />
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Payroll Breakdown — {period}</h2>
          <span className="badge badge-info">{rows.length} employees</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Site</th>
                <th>Base Pay</th>
                <th>Hazard Pay</th>
                <th>Overtime</th>
                <th>Gross</th>
                <th>Deductions</th>
                <th>Net Pay</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.employeeId}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.employeeCode} · {r.department}</div>
                  </td>
                  <td>{r.siteCode}</td>
                  <td>{formatINR(r.baseSalary)}</td>
                  <td>{formatINR(r.hazardPayAllowance)}</td>
                  <td>{formatINR(r.overtimePay)}</td>
                  <td><strong>{formatINR(r.grossPay)}</strong></td>
                  <td>{formatINR(r.deductions)}</td>
                  <td><strong>{formatINR(r.netPay)}</strong></td>
                  <td><Badge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
